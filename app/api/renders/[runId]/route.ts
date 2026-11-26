import { getRenderRun } from "@/lib/storyboard/render-runner";

const headers = { "Cache-Control": "no-store" };

export async function GET(
  _request: Request,
  context: { params: Promise<{ runId: string }> },
) {
  const { runId } = await context.params;
  const run = await getRenderRun(runId);
  if (!run) {
    return Response.json({ ok: false, error: "Render run not found." }, { status: 404, headers });
  }
  return Response.json({ ok: true, run }, { status: 200, headers });
}
