import { validMutationOrigin } from "@/lib/api/request";
import { pollRenderRun, resolveServerOpenRouterKey } from "@/lib/storyboard/render-runner";

const headers = { "Cache-Control": "no-store" };

export async function POST(
  request: Request,
  context: { params: Promise<{ runId: string }> },
) {
  if (!validMutationOrigin(request)) return Response.json({ ok: false, error: "Invalid render request origin." }, { status: 403, headers });
  try {
    const { runId } = await context.params;
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const result = await pollRenderRun(runId, openRouterKey);
    return Response.json({ ok: true, ...result }, { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to poll render run.";
    return Response.json({ ok: false, error: message }, { status: 400, headers });
  }
}
