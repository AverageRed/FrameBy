import { linkStarredReferences } from "./starred-references";
import { ensureStudioSchema } from "@/lib/db";
import { publishProjectEvent } from "./realtime-bus";
import { computeShotContentRevision } from "./render-planner";
import { makeNode } from "./sample";
import type { RenderMode, StoryNode, StoryProject, StudioModels, TakeProvenance } from "./types";

export type LandedPatch = {
  previousProjectRevision: string;
  projectRevision: string;
  previousNode?: StoryNode;
  node: StoryNode;
  newEdges: StoryProject["edges"];
};

/**
 * Safely lands a finished render output onto the project without clobbering edited shots or pinned approvals.
 */
export async function landRenderOutputSafely(params: {
  projectId: string;
  nodeId: string;
  runId: string;
  mode: RenderMode;
  submittedShotRevision: string;
  models: Partial<StudioModels>;
  assetVersions: Record<string, string>;
  mediaUrl?: string;
  html?: string;
  audioDuration?: number | null;
  refinedPrompt?: string;
  strokes?: StoryNode["strokes"];
  effectiveSeconds?: number | null;
  provenance?: TakeProvenance | null;
  forceCandidate?: boolean;
}): Promise<{
  targetNodeId: string;
  landedAsCandidate: boolean;
  projectRevision: string;
  mcpRevision?: string;
  landedNode?: StoryNode;
  landedPatch?: LandedPatch;
}> {
  const pool = await ensureStudioSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT revision FROM studio_mcp_state WHERE id = 1 FOR UPDATE");
    const { rows } = await client.query<StoryProject & { revision: string; timeline_group_id?: string }>(
      "SELECT id, name, plot, nodes, sequence, edges, groups, timeline_group_id, updated_at::text AS revision FROM studio_projects WHERE id = $1 FOR UPDATE",
      [params.projectId],
    );
    const project = rows[0];
    if (!project) {
      await client.query("ROLLBACK");
      return { targetNodeId: params.nodeId, landedAsCandidate: false, projectRevision: "" };
    }
    const target = project.nodes.find((n) => n.id === params.nodeId);
    if (!target || target.removed) {
      await client.query("ROLLBACK");
      return { targetNodeId: params.nodeId, landedAsCandidate: false, projectRevision: project.revision };
    }

    const currentRev = computeShotContentRevision(project, target);
    const shotChangedWhileRunning = Boolean(params.submittedShotRevision) && currentRev !== params.submittedShotRevision;
    // Keep the editable source and its treatment together when generation returns a new visual.
    const keepsInputStill = (params.mode === "video" && target.format === "video")
      || ((params.mode === "html" || params.mode === "html-motion") && target.format === "html");
    const preserveEditedStill = Boolean(target.imageEdits && (params.mediaUrl || params.html) && params.mode !== "speech" && !keepsInputStill);
    const shouldLandAsCandidate = Boolean(params.forceCandidate || shotChangedWhileRunning || preserveEditedStill);

    const previousNode = structuredClone(target);
    const newEdges: StoryProject["edges"] = [];
    let dest: StoryNode = target;
    if (shouldLandAsCandidate) {
      const x = target.x + 16;
      let y = target.y + 245;
      while (project.nodes.some((n) => Math.abs(n.x - x) < 220 && Math.abs(n.y - y) < 205)) y += 215;
      const suffix = shotChangedWhileRunning ? " · Render take (prior rev)" : " · Candidate take";
      dest = makeNode({
        kind: "variant",
        parent: target.id,
        groupId: target.groupId,
        title: (target.title + suffix).slice(0, 90),
        format: params.mode === "video" ? "video" : params.mode === "html" || params.mode === "html-motion" ? "html" : target.format,
        htmlMode: params.mode === "html-motion" ? "motion" : target.htmlMode,
        prompt: target.prompt,
        camera: target.camera,
        ratio: target.ratio,
        seconds: params.effectiveSeconds || target.seconds,
        speechText: target.speechText,
        speechVoice: target.speechVoice,
        skills: target.skills,
        x,
        y,
      });
      const refs = project.edges.filter((e) => e.to === target.id && e.role !== "Parent frame" && !e.autoKeyframe);
      newEdges.push(
        { from: target.id, to: dest.id, role: "Parent frame", policy: "preferred" },
        ...refs.map((edge) => ({ ...edge, to: dest.id })),
      );
      project.edges.push(...newEdges);
      project.nodes.push(dest);
      newEdges.push(...linkStarredReferences(project, [dest.id]));
    }

    if (params.mode === "speech" && params.mediaUrl) {
      dest.audioMedia = params.mediaUrl;
      if (params.audioDuration !== undefined) dest.audioDuration = params.audioDuration;
    } else if ((params.mode === "html" || params.mode === "html-motion") && params.html) {
      dest.format = "html";
      dest.html = params.html;
      dest.htmlMode = params.mode === "html-motion" ? "motion" : dest.htmlMode;
      dest.htmlView = "source";
    } else if (params.mode === "refine" && params.refinedPrompt) {
      dest.prompt = params.refinedPrompt;
    } else if (params.mediaUrl) {
      if (params.mode === "sketch") {
        dest.format = "sketch";
        dest.strokes = params.strokes ?? null;
        dest.sketchBase = "";
        dest.inputMedia = params.mediaUrl;
      } else if (params.mode === "logo" || params.mode === "image") dest.format = "image";
      else if (params.mode === "video") dest.format = "video";
      // Keep existing approvals pinned.
      if (dest.media && dest.media !== params.mediaUrl) dest.previousMedia = dest.media;
      dest.media = params.mediaUrl;
      if (!keepsInputStill || !dest.imageEdits) {
        dest.compositionMedia = "";
        dest.imageEdits = undefined;
      }
      dest.reviewedMedia = "";
      dest.reviewFlags = [];
      dest.job = null;
      dest.jobSeconds = null;
      if (params.mode === "video" && params.effectiveSeconds && !dest.approvedClip) {
        dest.seconds = params.effectiveSeconds;
      }
    }

    dest.sourceAssetVersions = { ...(dest.sourceAssetVersions || {}), ...params.assetVersions };
    dest.lastRunId = params.runId;
    if (params.provenance) dest.provenance = params.provenance;

    const { rows: [saved] } = await client.query<{ revision: string }>(
      `UPDATE studio_projects
       SET nodes = $2::jsonb, edges = $3::jsonb, updated_at = clock_timestamp()
       WHERE id = $1
       RETURNING updated_at::text AS revision`,
      [params.projectId, JSON.stringify(project.nodes), JSON.stringify(project.edges)],
    );
    const { rows: [mcpRow] } = await client.query<{ revision: string }>(
      "UPDATE studio_mcp_state SET revision = revision + 1 WHERE id = 1 RETURNING revision::text AS revision",
    );
    await client.query("COMMIT");
    publishProjectEvent({
      type: params.provenance?.kind === "agent_supplied" ? "agent_take" : "project_updated",
      projectId: params.projectId,
      source: params.provenance?.kind === "agent_supplied" ? "mcp" : "render",
      revision: saved.revision,
      mcpRevision: mcpRow?.revision,
      nodeIds: [dest.id],
      newTakes: shouldLandAsCandidate ? 1 : 0,
      actor: params.provenance?.actor,
    });
    return {
      targetNodeId: dest.id,
      landedAsCandidate: shouldLandAsCandidate,
      projectRevision: saved.revision,
      mcpRevision: mcpRow?.revision,
      landedNode: dest,
      landedPatch: {
        previousProjectRevision: project.revision,
        projectRevision: saved.revision,
        previousNode: shouldLandAsCandidate ? undefined : previousNode,
        node: dest,
        newEdges,
      },
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

