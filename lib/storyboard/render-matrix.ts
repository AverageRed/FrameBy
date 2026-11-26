import { ensureStudioSchema } from "@/lib/db";
import { computeMediaVersion, computeShotContentRevision, stableHash } from "./render-planner";
import { getRenderRun, submitRenderRun } from "./render-runner";
import { loadProjectAndSettings } from "./render-planning";
import type { LandedPatch } from "./render-landing";
import type { RenderMode, RenderReceiptAttachment, RenderRunRecord, StoryProject, StudioModels } from "./types";

/**
 * 109.4 — Model A/B Matrix Fork: runs the exact same frozen manifest & pinned reference versions
 * across 2–4 models, tagging each landed candidate variant with its model and confirmed cost.
 */
export async function runModelMatrixFork(input: {
  parentRunId?: string;
  projectId?: string;
  nodeId?: string;
  mode?: RenderMode;
  models: string[];
  seed?: number | null;
  openRouterKey?: string;
  mockMode?: boolean;
}): Promise<{
  inputHash: string;
  runs: RenderRunRecord[];
  landedPatches: LandedPatch[];
}> {
  const uniqueModels = [...new Set(input.models.map((m) => m.trim()).filter(Boolean))].slice(0, 4);
  if (uniqueModels.length < 2) throw new Error("Choose at least 2 models to compare.");

  let projectId = input.projectId || "";
  let nodeId = input.nodeId || "";
  let mode: RenderMode = input.mode || "image";
  let parentRun: RenderRunRecord | null = null;

  if (input.parentRunId) {
    parentRun = await getRenderRun(input.parentRunId);
    if (!parentRun) throw new Error("Parent render run not found.");
    projectId = parentRun.projectId;
    nodeId = parentRun.nodeId;
    mode = parentRun.mode;
  }
  if (!projectId || !nodeId) throw new Error("Provide parentRunId or projectId + nodeId.");

  const loaded = await loadProjectAndSettings(projectId);
  if (!loaded.project) throw new Error("Project not found.");
  const baseProject: StoryProject = structuredClone(loaded.project);
  const targetNode = baseProject.nodes.find((n) => n.id === nodeId);
  if (!targetNode) throw new Error("Shot not found in project.");

  if (parentRun) {
    const frozenAttachments = (parentRun.frozenManifest.attachments as RenderReceiptAttachment[] | undefined) || parentRun.receipt.sent.attachments || [];
    for (const att of frozenAttachments) {
      if (!att.sourceNodeId || !att.mediaUrl) continue;
      const srcNode = baseProject.nodes.find((n) => n.id === att.sourceNodeId);
      if (srcNode) {
        srcNode.approvedMedia = att.mediaUrl;
        srcNode.approvedMediaVersion = att.assetVersion || computeMediaVersion(att.mediaUrl);
      }
    }
  }

  const frozenPrompt = parentRun?.receipt.sent.prompt || targetNode.prompt;
  const frozenSeed = input.seed !== undefined ? input.seed : (parentRun?.receipt.sent.seed ?? 42);
  const contentRev = computeShotContentRevision(baseProject, targetNode);
  const inputHash = `mtx_${stableHash(JSON.stringify({ projectId, nodeId, mode, contentRev, frozenPrompt, frozenSeed }))}`;

  const runs: RenderRunRecord[] = [];
  const landedPatches: LandedPatch[] = [];
  const pool = await ensureStudioSchema();

  for (const modelId of uniqueModels) {
    const nextModels: Partial<StudioModels> = {
      ...loaded.models,
      ...(mode === "video" ? { video: modelId } : mode === "speech" ? { speech: modelId } : mode === "image" ? { image: modelId } : { text: modelId }),
    };
    const res = await submitRenderRun({
      projectId,
      nodeId,
      mode,
      models: nextModels,
      projectOverride: structuredClone(baseProject),
      preparedPrompt: frozenPrompt,
      seed: frozenSeed,
      openRouterKey: input.openRouterKey,
      provider: input.mockMode || modelId.startsWith("mock/") ? "mock" : undefined,
      mockMode: input.mockMode || modelId.startsWith("mock/"),
      parentRunId: parentRun?.id ?? null,
      forkDiff: parentRun
        ? { parentRunId: parentRun.id, changes: [{ field: "model", before: parentRun.model, after: modelId }] }
        : null,
      forceCandidate: true,
    });

    // Stamp shared matrixInputHash onto frozen_manifest_json for apples-to-apples verification
    const updatedManifest = { ...res.run.frozenManifest, matrixInputHash: inputHash };
    await pool.query(
      "UPDATE studio_render_runs SET frozen_manifest_json = $2::jsonb WHERE id = $1",
      [res.run.id, JSON.stringify(updatedManifest)],
    );
    res.run.frozenManifest = updatedManifest;

    // Rename candidate variant clearly with model + cost tag for Compare Takes
    if (res.landedNode) {
      const costNum = res.run.receipt?.confirmed?.totalReportedCostUsd ?? res.run.estimatedCostUsd;
      const costTag = costNum != null ? ` · $${costNum.toFixed(3)}` : "";
      const shortModel = modelId.split("/").pop() || modelId;
      const labeledTitle = `${targetNode.title} · ${shortModel}${costTag}`.slice(0, 90);
      await pool.query(
        `UPDATE studio_projects
         SET nodes = (
           SELECT jsonb_agg(CASE WHEN elem->>'id' = $2 THEN jsonb_set(elem, '{title}', to_jsonb($3::text)) ELSE elem END)
           FROM jsonb_array_elements(nodes) AS elem
         ), updated_at = clock_timestamp()
         WHERE id = $1`,
        [projectId, res.landedNode.id, labeledTitle],
      );
      res.landedNode.title = labeledTitle;
    }

    runs.push(res.run);
    if (res.landedPatch) landedPatches.push(res.landedPatch);
  }

  return { inputHash, runs, landedPatches };
}

