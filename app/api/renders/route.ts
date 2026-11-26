import { z } from "zod";
import { validMutationOrigin, readBoundedJson } from "@/lib/api/request";
import { BatchPreflightError, listRenderRuns, listShotRenderCosts, resolveServerOpenRouterKey, submitRenderRun } from "@/lib/storyboard/render-runner";
import type { MockBehavior } from "@/lib/storyboard/mock-provider";
import type { RenderMode, StoryProject, StudioModels } from "@/lib/storyboard/types";

const headers = { "Cache-Control": "no-store" };
const guardSchema = z.object({
  shotRevision: z.string().min(1).max(160),
  budgetUsd: z.number().finite().nonnegative().nullable(),
  maxEstimateUsd: z.number().finite().nonnegative().nullable(),
});

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId")?.trim() || "";
    const nodeId = url.searchParams.get("nodeId")?.trim() || undefined;
    const limit = Number(url.searchParams.get("limit") || 30);
    if (!projectId) {
      return Response.json({ error: "projectId query parameter is required." }, { status: 400, headers });
    }
    if (url.searchParams.get("summary") === "shot-costs") {
      return Response.json({ ok: true, costs: await listShotRenderCosts(projectId) }, { headers });
    }
    const data = await listRenderRuns({ projectId, nodeId, limit: Number.isFinite(limit) ? limit : 30 });
    return Response.json({ ok: true, ...data }, { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to list render runs.";
    return Response.json({ ok: false, error: message }, { status: error instanceof RangeError ? 413 : error instanceof SyntaxError ? 400 : 500, headers });
  }
}

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) return Response.json({ ok: false, error: "Invalid render request origin." }, { status: 403, headers });
  try {
    const body = (await readBoundedJson(request, 96 * 1024 * 1024)) as {
      projectId?: string;
      nodeId?: string;
      groupId?: string;
      mode?: RenderMode;
      models?: Partial<StudioModels>;
      projectOverride?: StoryProject;
      idempotencyKey?: string;
      preparedPrompt?: string;
      seed?: number | null;
      batchBudgetUsd?: number | null;
      batchGuard?: unknown;
      provider?: string;
      mockMode?: boolean;
      mockBehavior?: MockBehavior;
      forceCandidate?: boolean;
    };
    if (!body.projectId || !body.nodeId) {
      return Response.json({ ok: false, error: "projectId and nodeId are required." }, { status: 400, headers });
    }
    const guard = body.batchGuard === undefined ? undefined : guardSchema.safeParse(body.batchGuard);
    if (guard && !guard.success) return Response.json({ ok: false, submissionBlocked: true, error: "Invalid batch preflight." }, { status: 400, headers });
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const result = await submitRenderRun({
      projectId: body.projectId,
      nodeId: body.nodeId,
      mode: body.mode,
      models: body.models,
      projectOverride: guard ? undefined : body.projectOverride,
      groupId: guard ? body.groupId : undefined,
      idempotencyKey: body.idempotencyKey,
      preparedPrompt: body.preparedPrompt,
      seed: body.seed,
      batchBudgetUsd: body.batchBudgetUsd,
      batchGuard: guard?.data,
      openRouterKey,
      provider: body.provider,
      mockMode: body.mockMode,
      mockBehavior: body.mockBehavior,
      forceCandidate: body.forceCandidate,
    });
    const status = result.run.status === "blocked" ? 422 : 200;
    return Response.json({ ok: result.run.status !== "blocked", ...result }, { status, headers });
  } catch (error) {
    if (error instanceof BatchPreflightError) {
      return Response.json({ ok: false, submissionBlocked: true, error: error.message }, { status: 409, headers });
    }
    const message = error instanceof Error ? error.message : "Render submission failed.";
    return Response.json({ ok: false, error: message }, { status: error instanceof RangeError ? 413 : error instanceof SyntaxError ? 400 : 500, headers });
  }
}
