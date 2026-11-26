import { validMutationOrigin, readBoundedJson } from "@/lib/api/request";
import { planProjectRender, resolveServerOpenRouterKey } from "@/lib/storyboard/render-runner";
import type { RenderMode, StoryProject, StudioModels } from "@/lib/storyboard/types";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) return Response.json({ ok: false, error: "Invalid render request origin." }, { status: 403, headers });
  try {
    const body = (await readBoundedJson(request, 96 * 1024 * 1024)) as {
      projectId?: string;
      nodeId?: string;
      mode?: RenderMode;
      models?: Partial<StudioModels>;
      projectOverride?: StoryProject;
      seed?: number | null;
      mockMode?: boolean;
    };
    if (!body.projectId || !body.nodeId) {
      return Response.json({ ok: false, error: "projectId and nodeId are required." }, { status: 400, headers });
    }
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const { plan, projectRevision, catalog } = await planProjectRender({
      projectId: body.projectId,
      nodeId: body.nodeId,
      mode: body.mode,
      models: body.models,
      projectOverride: body.projectOverride,
      seed: body.seed,
      openRouterKey,
      mockMode: body.mockMode,
    });
    return Response.json({ ok: true, plan, projectRevision, catalogSource: catalog.source }, { status: 200, headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to build render plan.";
    return Response.json({ ok: false, error: message }, { status: error instanceof RangeError ? 413 : 400, headers });
  }
}
