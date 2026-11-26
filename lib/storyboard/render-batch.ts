import { batchPlanItem, batchRenderMode, batchTargets, markBatchDependencies, type BatchIntent, type BatchPlan, type BatchScope } from "./batch-render";
import { ensureProjectGroups, groupFrames, projectGroups } from "./keyframe-groups";
import { isMockProviderEnabled } from "./mock-provider";
import { getCachedPreparedPrompt, loadProjectAndSettings, loadServerCatalog } from "./render-planning";
import type { StudioModels } from "./types";

export async function planProjectBatch(input: {
  projectId: string; intent: BatchIntent; scope: BatchScope; nodeId?: string;
  models?: Partial<StudioModels>; openRouterKey?: string; mockMode?: boolean;
}): Promise<BatchPlan> {
  const { project, models, batchBudgetUsd, batchConcurrency, providerAdapters } = await loadProjectAndSettings(input.projectId);
  if (!project) throw new Error("Project not found.");
  ensureProjectGroups(project);
  if (input.scope.groupId && !projectGroups(project).some((group) => group.id === input.scope.groupId)) throw new Error("Keyframe group not found.");
  if (input.scope.sourceId && !project.nodes.some((node) => node.id === input.scope.sourceId)) throw new Error("Reference not found.");
  const resolvedModels = { ...models };
  for (const [key, value] of Object.entries(input.models ?? {})) {
    if (typeof value === "string") resolvedModels[key] = value;
  }
  const catalog = await loadServerCatalog(input.openRouterKey, providerAdapters);
  const targets = input.nodeId ? (() => {
    const frames = input.scope.groupId ? groupFrames(project, input.scope.groupId) : project.nodes.filter((node) => project.sequence.includes(node.id));
    const node = frames.find((frame) => frame.id === input.nodeId);
    if (!node || node.removed) throw new Error("Shot is no longer in this batch scope.");
    if (input.intent !== "stale" && !batchTargets(project, input.intent, input.scope).some((target) => target.node.id === node.id)) {
      throw new Error("This shot already has an output or no longer needs this render.");
    }
    return [{ node, mode: input.intent === "missing-voiceovers" ? "speech" as const : batchRenderMode(node), dependencies: [] }];
  })() : batchTargets(project, input.intent, input.scope);
  const items = await Promise.all(targets.map(async (target) => batchPlanItem(project, target, resolvedModels, catalog,
    input.mockMode ?? isMockProviderEnabled(resolvedModels.image), await getCachedPreparedPrompt(project.id, target.node.id, target.mode))));
  markBatchDependencies(items, batchBudgetUsd);
  return { items, budgetUsd: batchBudgetUsd, concurrency: Math.max(1, Math.min(5, Math.round(batchConcurrency))) };
}

