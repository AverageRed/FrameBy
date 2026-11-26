import { validMutationOrigin, readBoundedJson } from "@/lib/api/request";
import { rerunOrForkRenderRun, resolveServerOpenRouterKey } from "@/lib/storyboard/render-runner";

const headers = { "Cache-Control": "no-store" };

export async function POST(
  request: Request,
  context: { params: Promise<{ runId: string }> },
) {
  if (!validMutationOrigin(request)) return Response.json({ ok: false, error: "Invalid render request origin." }, { status: 403, headers });
  try {
    const { runId } = await context.params;
    const body = (await (request.body ? readBoundedJson(request, 96 * 1024 * 1024) : {})) as {
      idempotencyKey?: string;
      edits?: {
        prompt?: string;
        model?: string;
        seed?: number | null;
        ratio?: string;
        camera?: string;
        videoMode?: string;
        seconds?: number;
      };
      mockMode?: boolean;
    };
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const result = await rerunOrForkRenderRun({
      parentRunId: runId,
      idempotencyKey: body.idempotencyKey,
      edits: body.edits,
      openRouterKey,
      mockMode: body.mockMode,
    });
    const status = result.run.status === "blocked" ? 422 : 200;
    return Response.json({ ok: result.run.status !== "blocked", ...result }, { status, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to rerun or fork render.";
    return Response.json({ ok: false, error: message }, { status: error instanceof RangeError ? 413 : 400, headers });
  }
}
