import { safeAudio } from "./audio";
import { groupFrames, orderedFrames } from "./keyframe-groups";
import { buildRenderPlan, computeMediaVersion, getStaleReferenceSources, resolveNodeStill } from "./render-planner";
import type { ModelCatalogSnapshot, PreparedPromptInfo, RenderMode, RenderPlan, StoryNode, StoryProject, StudioModels } from "./types";

export const batchIntents = ["missing-renders", "missing-voiceovers", "stale"] as const;
export type BatchIntent = (typeof batchIntents)[number];
export type BatchScope = { groupId?: string; sourceId?: string };
export type BatchTarget = { node: StoryNode; mode: RenderMode; dependencies: string[] };

export type BatchPlanItem = {
  nodeId: string;
  title: string;
  mode: RenderMode;
  dependencies: string[];
  shotRevision: string;
  estimatedUsd: number | null;
  blockedReason?: string;
  warnings: string[];
};

export type BatchPlan = {
  items: BatchPlanItem[];
  budgetUsd: number | null;
  concurrency: number;
};

export const batchMoney = (amount: number) => "$" + amount.toFixed(4);
export const overBatchBudget = (amount: number, budget: number | null) => budget !== null && amount > budget + 1e-9;

export function batchRenderMode(node: StoryNode): RenderMode {
  return node.format === "html" && node.htmlMode !== "static" ? "html-motion" : node.format;
}

function hasOutput(node: StoryNode): boolean {
  if (node.format === "html") return Boolean(node.html?.trim());
  if (node.format === "video") return Boolean(node.approvedClip || (node.media && !node.media.startsWith("data:image/")));
  return Boolean(node.approvedMedia || node.compositionMedia || node.media);
}

function changingStill(node: StoryNode): boolean {
  return (node.format === "image" || node.format === "sketch") && !node.approvedMedia;
}

export function batchTargets(project: StoryProject, intent: BatchIntent, scope: BatchScope): BatchTarget[] {
  const frames = (scope.groupId ? groupFrames(project, scope.groupId) : orderedFrames(project)).filter((node) => !node.removed);
  if (intent === "missing-voiceovers") {
    return frames.filter((node) => node.speechText?.trim() && !safeAudio(node.audioMedia))
      .map((node) => ({ node, mode: "speech", dependencies: [] }));
  }
  if (intent === "missing-renders") {
    return frames.filter((node) => !hasOutput(node))
      .map((node) => ({ node, mode: batchRenderMode(node), dependencies: [] }));
  }

  const candidates = new Map(frames.map((node) => [node.id, node]));
  const stale = frames.filter((node) => node.id !== scope.sourceId
    && getStaleReferenceSources(project, node).some((reference) => !scope.sourceId || reference.sourceNodeId === scope.sourceId));
  const selected = new Set(stale.map((node) => node.id));
  const downstream = new Map<string, Set<string>>();
  const prerequisites = new Map<string, Set<string>>();
  for (const edge of project.edges) {
    if (edge.autoKeyframe && edge.policy === "context") continue;
    const source = candidates.get(edge.from), target = candidates.get(edge.to);
    if (!source || !target || target.id === scope.sourceId || !changingStill(source)
      || !target.sourceAssetVersions?.[source.id] || resolveNodeStill(source, true, edge.selectedView).selectedView) continue;
    const links = downstream.get(source.id) ?? new Set<string>();
    links.add(target.id);
    downstream.set(source.id, links);
    const inputs = prerequisites.get(target.id) ?? new Set<string>();
    inputs.add(source.id);
    prerequisites.set(target.id, inputs);
  }
  for (const id of selected) {
    for (const dependent of downstream.get(id) ?? []) selected.add(dependent);
  }
  return frames.filter((node) => selected.has(node.id)).map((node) => ({
    node, mode: batchRenderMode(node), dependencies: [...(prerequisites.get(node.id) ?? [])].filter((id) => selected.has(id)),
  }));
}

export function batchPlanItem(project: StoryProject, target: BatchTarget, models: StudioModels,
  catalog: ModelCatalogSnapshot, mockMode: boolean, preparedPrompt?: PreparedPromptInfo | null): BatchPlanItem {
  const plan = buildRenderPlan({ project, node: target.node, mode: target.mode, models, catalog, mockMode, preparedPrompt });
  const { blockedReason, warnings } = batchPlanMessages(plan);
  const node = target.node;
  const hasInputs = target.mode === "speech" || Boolean(node.prompt?.trim() || node.html?.trim() || node.media
    || node.inputMedia || node.blockoutMedia || project.edges.some((edge) => edge.to === node.id));
  return {
    nodeId: node.id, title: node.title, mode: target.mode, dependencies: target.dependencies,
    shotRevision: batchShotRevision(plan, node), estimatedUsd: plan.cost.totalUsd, warnings,
    blockedReason: blockedReason || (!hasInputs ? "Add a shot prompt, an input, or a reference." : undefined),
  };
}

export function batchShotRevision(plan: RenderPlan, node: StoryNode): string {
  // Include outputs that affect eligibility without being part of the reusable prompt cache key.
  return plan.shotRevision + ":" + computeMediaVersion(JSON.stringify([
    node.html, node.htmlFrameIds, node.format === "video" ? node.media : undefined,
    node.approvedClip, node.approvedMedia, node.audioMedia, node.groupId,
    computeMediaVersion(node.depthMedia), computeMediaVersion(node.normalMedia),
  ]));
}
export function batchPlanMessages(plan: RenderPlan) {
  return {
    blockedReason: plan.conflicts.find((conflict) => conflict.severity === "error")?.message,
    warnings: plan.conflicts.filter((conflict) => conflict.severity === "warning").map((conflict) => conflict.message),
  };
}

export function markBatchDependencies(items: BatchPlanItem[], budgetUsd: number | null): void {
  const possible = new Set<string>();
  for (const item of items) {
    if (!item.blockedReason && budgetUsd !== null && item.estimatedUsd === null) {
      item.blockedReason = "Price is unknown under the configured budget.";
    }
  }
  // A shot can run once every planned upstream render can run. Cycles and blocked branches stay out of the estimate.
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of items) {
      if (!item.blockedReason && !possible.has(item.nodeId) && item.dependencies.every((id) => possible.has(id))) {
        possible.add(item.nodeId);
        changed = true;
      }
    }
  }
  for (const item of items) {
    if (!item.blockedReason && !possible.has(item.nodeId)) item.blockedReason = "An upstream render is blocked or has a circular dependency.";
  }
}
