import { z } from "zod";
import { readBoundedJson, validMutationOrigin } from "@/lib/api/request";
import { batchIntents } from "@/lib/storyboard/batch-render";
import { planProjectBatch } from "@/lib/storyboard/render-batch";
import { resolveServerOpenRouterKey } from "@/lib/storyboard/render-planning";

const id = z.string().min(1).max(200);
const schema = z.object({
  projectId: id,
  intent: z.enum(batchIntents),
  scope: z.object({ groupId: id.optional(), sourceId: id.optional() }),
  nodeId: id.optional(),
  models: z.record(z.string().max(80), z.string().max(256)).optional(),
  mockMode: z.boolean().optional(),
});
const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) return Response.json({ error: "Invalid batch request origin." }, { status: 403, headers });
  try {
    const parsed = schema.safeParse(await readBoundedJson(request, 32 * 1024));
    if (!parsed.success) return Response.json({ error: "Invalid render queue scope or options." }, { status: 400, headers });
    const openRouterKey = await resolveServerOpenRouterKey(request);
    const plan = await planProjectBatch({ ...parsed.data, openRouterKey });
    return Response.json(plan, { headers });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Could not plan this batch." }, {
      status: error instanceof RangeError ? 413 : 400, headers,
    });
  }
}
