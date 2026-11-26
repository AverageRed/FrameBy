import { validMutationOrigin } from "@/lib/api/request";
import { runModelMatrixFork } from "@/lib/storyboard/render-matrix";
import { resolveServerOpenRouterKey } from "@/lib/storyboard/render-planning";
import type { RenderMode } from "@/lib/storyboard/types";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid matrix fork origin." }, { status: 403, headers });
  }
  try {
    const body = (await request.json().catch(() => null)) as {
      parentRunId?: string;
      projectId?: string;
      nodeId?: string;
      mode?: RenderMode;
      models?: string[];
      seed?: number | null;
      mockMode?: boolean;
    } | null;
    if (!body?.models?.length) {
      return Response.json({ ok: false, error: "Select at least 2 models to compare." }, { status: 400, headers });
    }
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const result = await runModelMatrixFork({
      parentRunId: body.parentRunId,
      projectId: body.projectId,
      nodeId: body.nodeId,
      mode: body.mode,
      models: body.models,
      seed: body.seed,
      openRouterKey,
      mockMode: body.mockMode,
    });
    return Response.json({ ok: true, ...result }, { headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Model A/B matrix fork failed." },
      { status: 400, headers },
    );
  }
}
