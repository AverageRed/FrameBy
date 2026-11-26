import { aiBase, normalizeAIBase } from "@/lib/api/ai-endpoint";
import { readBoundedJson, validMutationOrigin } from "@/lib/api/request";
import { getAuthDatabase } from "@/lib/auth";

export async function PUT(request: Request) {
  if (!validMutationOrigin(request)) return Response.json({ error: "Invalid settings origin." }, { status: 403 });
  const setup = await getAuthDatabase();
  const session = await setup?.auth.api.getSession({ headers: request.headers });
  const owner = process.env.FRAMEBY_AI_OWNER_ID || process.env.OPENROUTER_OWNER_ID;
  if (!setup || !owner || session?.user.id !== owner) {
    return Response.json({ error: "Sign in as the workspace owner to change the API base URL, or set AI_BASE_URL on the server." }, { status: 403 });
  }
  try {
    const body = await readBoundedJson(request, 4096) as { baseUrl?: unknown };
    if (typeof body?.baseUrl !== "string") throw new Error("Enter an API base URL.");
    const baseUrl = body.baseUrl.trim() ? normalizeAIBase(body.baseUrl) : null;
    await setup.pool.query(`INSERT INTO studio_settings(id, ai_base_url) VALUES ('default', $1)
      ON CONFLICT (id) DO UPDATE SET ai_base_url = EXCLUDED.ai_base_url`, [baseUrl]);
    return Response.json({ baseUrl: await aiBase() });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Invalid API base URL." }, { status: 400 });
  }
}
