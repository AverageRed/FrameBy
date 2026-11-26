import { addKeyframeGroup, groupBounds, groupFrames, projectGroups } from "./keyframe-groups";
import { buildRenderPlan, getStaleReferenceSources, resolveNodeStill } from "./render-planner";
import { makeID, makeNode } from "./sample";
import type {
  CutSweepEntry,
  KeyframeGroup,
  ModelCatalogSnapshot,
  StoryEdge,
  StoryNode,
  StoryProject,
  StudioModels,
} from "./types";

export type ImpactStatus = "fresh" | "stale" | "blocked";

export type ReferenceImpactSummary = {
  sourceNodeId: string;
  downstream: Record<string, ImpactStatus>;
  totalCount: number;
  freshCount: number;
  staleCount: number;
  blockedCount: number;
};

/**
 * Computes spatial blast radius for a reference (or upstream) node across the board.
 */
export function computeReferenceImpact(
  project: StoryProject,
  sourceNodeId: string,
  models?: Partial<StudioModels>,
  catalog?: ModelCatalogSnapshot,
): ReferenceImpactSummary {
  const downstream: Record<string, ImpactStatus> = {};
  const directEdges = project.edges.filter((edge) => edge.from === sourceNodeId);
  const visited = new Set<string>();
  const queue = directEdges.map((e) => e.to);

  while (queue.length > 0) {
    const id = queue.shift()!;
    if (visited.has(id) || id === sourceNodeId) continue;
    visited.add(id);
    const node = project.nodes.find((n) => n.id === id);
    if (!node) continue;

    const stale = getStaleReferenceSources(project, node).some((s) => s.sourceNodeId === sourceNodeId);
    let blocked = false;
    if (models) {
      try {
        const plan = buildRenderPlan({ project, node, models, catalog });
        blocked = plan.blocked && plan.conflicts.some((c) => c.sourceNodeId === sourceNodeId || c.severity === "error");
      } catch {
        blocked = false;
      }
    }
    downstream[id] = blocked ? "blocked" : stale ? "stale" : "fresh";

    // Propagate to variants/downstream shots referencing this node
    for (const edge of project.edges) {
      if (edge.from === id && !visited.has(edge.to)) queue.push(edge.to);
    }
  }

  let freshCount = 0;
  let staleCount = 0;
  let blockedCount = 0;
  for (const status of Object.values(downstream)) {
    if (status === "blocked") blockedCount++;
    else if (status === "stale") staleCount++;
    else freshCount++;
  }

  return {
    sourceNodeId,
    downstream,
    totalCount: freshCount + staleCount + blockedCount,
    freshCount,
    staleCount,
    blockedCount,
  };
}

/**
 * Runs a deterministic board-wide continuity audit sweep across every adjacent cut (01->02, 02->03, ...) in a group.
 */
export function runGroupCutSweep(project: StoryProject, groupId?: string): CutSweepEntry[] {
  const frames = groupId
    ? groupFrames(project, groupId)
    : project.sequence
        .map((id) => project.nodes.find((n) => n.id === id))
        .filter((n): n is StoryNode => Boolean(n));

  const now = new Date().toISOString();
  const results: CutSweepEntry[] = [];

  for (let i = 0; i < frames.length - 1; i++) {
    const a = frames[i];
    const b = frames[i + 1];
    if (a.groupId !== b.groupId) continue;

    const issues: string[] = [];
    const warnings: string[] = [];
    const hasContinuityEdge = project.edges.some(
      (edge) =>
        edge.from === a.id &&
        edge.to === b.id &&
        ["Continuity", "Previous shot", "First frame"].includes(edge.role),
    );

    const aStill = resolveNodeStill(a).url;
    const bStill = resolveNodeStill(b).url;
    if (!aStill || !bStill) {
      warnings.push(!aStill && !bStill ? "Both shots are missing stills" : !aStill ? `${a.title} has no still` : `${b.title} has no still`);
    }
    if (a.ratio !== b.ratio) {
      issues.push(`Aspect ratio shifts from ${a.ratio} to ${b.ratio}`);
    }

    // Check shared reference continuity (Identity/Product/Outfit/Style)
    const aRefs = new Map(project.edges.filter((e) => e.to === a.id).map((e) => [e.from, e.role]));
    const bRefs = new Map(project.edges.filter((e) => e.to === b.id).map((e) => [e.from, e.role]));
    const sharedRefs = [...aRefs.keys()].filter((id) => bRefs.has(id));
    const aStale = getStaleReferenceSources(project, a);
    const bStale = getStaleReferenceSources(project, b);
    if (bStale.length > 0) {
      issues.push(`${b.title} has ${bStale.length} stale reference${bStale.length === 1 ? "" : "s"}`);
    } else if (aStale.length > 0) {
      warnings.push(`${a.title} has ${aStale.length} stale reference${aStale.length === 1 ? "" : "s"}`);
    }

    if (!hasContinuityEdge && sharedRefs.length === 0) {
      warnings.push("No continuity wire or shared reference between adjacent shots");
    }

    if (a.audioDuration && a.audioDuration - a.seconds > 0.05) {
      warnings.push(`${a.title} voiceover overruns cut by ${(a.audioDuration - a.seconds).toFixed(1)}s`);
    }

    const status: CutSweepEntry["status"] = issues.length > 0 ? "issue" : warnings.length > 0 ? "warn" : "pass";
    const summary =
      issues[0] ||
      warnings[0] ||
      (hasContinuityEdge
        ? `Clean cut · Continuity linked (${a.ratio})`
        : `Clean cut · ${sharedRefs.length} shared reference${sharedRefs.length === 1 ? "" : "s"} (${a.ratio})`);

    results.push({
      fromId: a.id,
      toId: b.id,
      status,
      summary,
      hasContinuityEdge,
      checkedAt: now,
    });
  }

  return results;
}

export type ForkGroupOptions = {
  name?: string;
  accent?: string;
  targetRatio?: string;
  enableCopySpace?: boolean;
  swapStyleRefId?: string;
  clearRenders?: boolean;
};

/**
 * Forks an entire keyframe group into an alternate cut (e.g., 16:9 -> 9:16 Reels Cut),
 * cloning all group keyframes & internal continuity wires while preserving incoming links
 * to shared off-timeline Reference nodes.
 */
export function forkGroupAsAlternateCut(
  project: StoryProject,
  sourceGroupId: string,
  options: ForkGroupOptions = {},
): { group: KeyframeGroup; clonedIds: string[] } {
  const sourceGroup = projectGroups(project).find((g) => g.id === sourceGroupId);
  if (!sourceGroup) throw new Error("Source keyframe group not found.");
  const sourceFrames = groupFrames(project, sourceGroupId);
  if (!sourceFrames.length) throw new Error("Source group has no shots to fork.");

  const suffix = options.targetRatio ? `${options.targetRatio} Cut` : "Alternate Cut";
  const newGroup = addKeyframeGroup(
    project,
    options.name?.trim() || `${sourceGroup.name} · ${suffix}`.slice(0, 60),
    options.accent,
  );
  // Position below the source group for clean visual A/B comparison
  const srcBounds = groupBounds(project, sourceGroup);
  newGroup.x = srcBounds.x;
  newGroup.y = srcBounds.y + srcBounds.h + 100;
  if (sourceGroup.musicTrack) newGroup.musicTrack = structuredClone(sourceGroup.musicTrack);
  if (sourceGroup.beatMarkers?.length) newGroup.beatMarkers = [...sourceGroup.beatMarkers];
  if (sourceGroup.sharedScene3D) newGroup.sharedScene3D = structuredClone(sourceGroup.sharedScene3D);

  const idMap = new Map<string, string>();
  const clonedNodes: StoryNode[] = [];
  const dy = newGroup.y - srcBounds.y;

  for (const frame of sourceFrames) {
    const nextId = makeID();
    idMap.set(frame.id, nextId);
    const nextSkills = [...new Set([...(frame.skills || []), ...(options.enableCopySpace ? ["copySpace"] : [])])];
    const cloned = makeNode({
      ...structuredClone(frame),
      id: nextId,
      groupId: newGroup.id,
      parent: "",
      y: frame.y + dy,
      ratio: options.targetRatio || frame.ratio,
      skills: nextSkills,
      job: null,
      jobSeconds: null,
      lastRunId: undefined,
      ...(options.clearRenders
        ? {
            media: "",
            approvedMedia: "",
            approvedMediaVersion: undefined,
            approvedImageEdits: undefined,
            approvedClip: "",
            approvedClipVersion: undefined,
            compositionMedia: "",
            imageEdits: undefined,
            previousMedia: "",
            sourceAssetVersions: undefined,
          }
        : {}),
    });
    clonedNodes.push(cloned);
  }

  project.nodes.push(...clonedNodes);
  project.sequence.push(...clonedNodes.map((n) => n.id));

  const existingEdgeKeys = new Set(project.edges.map((e) => `${e.from}:${e.to}`));
  const pushEdge = (edge: StoryEdge) => {
    const key = `${edge.from}:${edge.to}`;
    if (edge.from === edge.to || existingEdgeKeys.has(key)) return;
    existingEdgeKeys.add(key);
    project.edges.push(edge);
  };

  for (const frame of sourceFrames) {
    const targetId = idMap.get(frame.id)!;
    const incoming = project.edges.filter((e) => e.to === frame.id);
    let styleSwapped = false;
    for (const edge of incoming) {
      // Internal edge between two shots in the forked group -> remap both ends
      if (idMap.has(edge.from)) {
        pushEdge({ ...edge, from: idMap.get(edge.from)!, to: targetId });
        continue;
      }
      // Off-timeline reference edge -> preserve shared link (or swap Style ref if requested)
      if (options.swapStyleRefId && edge.role === "Style") {
        styleSwapped = true;
        pushEdge({ ...edge, from: options.swapStyleRefId, to: targetId });
      } else {
        pushEdge({ ...edge, to: targetId });
      }
    }
    if (options.swapStyleRefId && !styleSwapped) {
      pushEdge({ from: options.swapStyleRefId, to: targetId, role: "Style", policy: "preferred" });
    }
  }

  return { group: newGroup, clonedIds: clonedNodes.map((n) => n.id) };
}
