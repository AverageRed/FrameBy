import { exportRenderReceiptBundle } from "@/lib/storyboard/render-runner";

export async function GET(
  request: Request,
  context: { params: Promise<{ runId: string }> },
) {
  try {
    const { runId } = await context.params;
    const includeAssets = new URL(request.url).searchParams.get("includeAssets") === "1";
    const bundle = await exportRenderReceiptBundle(runId, includeAssets);
    return Response.json(bundle, {
      status: 200,
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="frameby-receipt-${runId}.json"`,
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not export receipt.";
    return Response.json({ ok: false, error: message }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
}
