import { validMutationOrigin, readBoundedJson } from "@/lib/api/request";
import { attachExternalTake } from "@/lib/storyboard/render-runner";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) return Response.json({ ok: false, error: "Invalid render request origin." }, { status: 403, headers });
  try {
    const body = (await readBoundedJson(request, 96 * 1024 * 1024)) as {
      projectId?: string;
      nodeId?: string;
      revision?: string;
      kind?: "image" | "video" | "speech" | "html";
      mediaUrl?: string;
      dataUrl?: string;
      html?: string;
      asCandidate?: boolean;
      provenance?: {
        actor?: string;
        tool?: string;
        model?: string;
        prompt?: string;
        notes?: string;
      };
    };
    if (!body.projectId || !body.nodeId || !body.kind) {
      return Response.json({ ok: false, error: "projectId, nodeId, and kind are required." }, { status: 400, headers });
    }
    const result = await attachExternalTake({
      projectId: body.projectId,
      nodeId: body.nodeId,
      revision: body.revision,
      kind: body.kind,
      mediaUrl: body.mediaUrl,
      dataUrl: body.dataUrl,
      html: body.html,
      asCandidate: body.asCandidate,
      provenance: body.provenance || {},
    });
    return Response.json({ ok: true, ...result }, { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not attach external take.";
    const status = error instanceof RangeError ? 413 : /changed/i.test(message) ? 409 : 400;
    return Response.json({ ok: false, error: message }, { status, headers });
  }
}
