import { validMutationOrigin } from "@/lib/api/request";
import { cancelRenderRun } from "@/lib/storyboard/render-runner";

const headers = { "Cache-Control": "no-store" };

export async function POST(
  request: Request,
  context: { params: Promise<{ runId: string }> },
) {
  if (!validMutationOrigin(request)) return Response.json({ ok: false, error: "Invalid render request origin." }, { status: 403, headers });
  try {
    const { runId } = await context.params;
    const run = await cancelRenderRun(runId);
    return Response.json({ ok: true, run }, { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to cancel render run.";
    return Response.json({ ok: false, error: message }, { status: 400, headers });
  }
}
