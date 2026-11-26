import { validMutationOrigin } from "@/lib/api/request";
import { generateTurnaroundViews } from "@/lib/storyboard/render-turnaround";
import { resolveServerOpenRouterKey } from "@/lib/storyboard/render-planning";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid turnaround request origin." }, { status: 403, headers });
  }
  try {
    const body = (await request.json().catch(() => null)) as {
      projectId?: string;
      nodeId?: string;
      angles?: string[];
      model?: string;
      mockMode?: boolean;
    } | null;
    if (!body?.projectId || !body.nodeId) {
      return Response.json({ ok: false, error: "projectId and nodeId are required." }, { status: 400, headers });
    }
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const result = await generateTurnaroundViews({
      projectId: body.projectId,
      nodeId: body.nodeId,
      angles: body.angles,
      model: body.model,
      openRouterKey,
      mockMode: body.mockMode,
    });
    return Response.json({ ok: true, ...result }, { headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Turnaround generation failed." },
      { status: 400, headers },
    );
  }
}
