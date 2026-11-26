import { getAuthDatabase } from "@/lib/auth";

import { aiBase, aiHeaders, compatibleAIKey, isOpenRouterBase } from "./ai-endpoint";
const readPaths = new Set(["/api/v1/key", "/api/v1/models", "/api/v1/images/models", "/api/v1/videos/models"]);
const writePaths = new Set(["/api/v1/chat/completions", "/api/v1/images", "/api/v1/videos", "/api/v1/audio/speech"]);

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function accountKey(request: Request) {
  const key = process.env.OPENROUTER_API_KEY;
  const owner = process.env.OPENROUTER_OWNER_ID;
  if (!key || !owner) return undefined;
  const configured = await getAuthDatabase();
  const session = await configured?.auth.api.getSession({ headers: request.headers });
  return session?.user.id === owner ? key : undefined;
}

export async function handleOpenRouter(request: Request, explicitKey?: string) {
  const base = await aiBase();
  const compatible = !isOpenRouterBase(base);
  const requested = new URL(request.url).searchParams.get("path");
  if (!requested && request.method === "GET") {
    return json({
      baseUrl: base,
      compatible,
      models: {
        image: process.env.OPENROUTER_IMAGE_MODEL,
        text: process.env.AI_TEXT_MODEL || process.env.OPENROUTER_TEXT_MODEL,
        video: process.env.OPENROUTER_VIDEO_MODEL,
        speech: process.env.AI_SPEECH_MODEL || process.env.OPENROUTER_SPEECH_MODEL,
        decider: process.env.AI_DECIDER_MODEL || process.env.OPENROUTER_DECIDER_MODEL || process.env.AI_TEXT_MODEL || process.env.OPENROUTER_TEXT_MODEL,
      },
      available: compatible || Boolean(explicitKey || await accountKey(request)),
      mockAvailable: process.env.FRAMEBY_MOCK_PROVIDER === "1" || process.env.FRAMEBY_MOCK_PROVIDER === "true",
    });
  }

  const content = /^\/api\/v1\/videos\/[\w%-]+\/content\?index=0$/.test(requested ?? "");
  const allowed = Boolean(requested && (request.method === "POST"
    ? writePaths.has(requested)
    : readPaths.has(requested) || /^\/api\/v1\/videos\/[\w%-]+$/.test(requested) || content));
  if (!requested || !allowed) return json({ error: "Unsupported AI endpoint." }, 400);
  if (request.method === "POST" && request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL ?? request.url).origin) {
    return json({ error: "Invalid OpenRouter request origin." }, 403);
  }
  const key = compatible ? compatibleAIKey(base, request) : explicitKey || await accountKey(request);
  if (compatible && !["/api/v1/key", "/api/v1/models", "/api/v1/chat/completions", "/api/v1/audio/speech"].includes(requested)) {
    return json({ error: "This route requires OpenRouter. Use an image or video adapter." }, 400);
  }
  if (!key && !compatible) return json({ error: "The OpenRouter server key is unavailable for this account." }, 403);

  try {
    const body = request.method === "POST" ? await request.text() : undefined;
    const response = await fetch(base + (compatible && requested === "/api/v1/key" ? "/models" : requested.slice("/api/v1".length)), {
      method: request.method,
      headers: aiHeaders(key),
      body,
      cache: "no-store",
      redirect: content ? "follow" : "error",
      signal: AbortSignal.timeout(content ? 175_000 : 145_000),
    });
    return new Response(response.body, {
      status: response.status,
      headers: { "Content-Type": response.headers.get("content-type") ?? "application/json", "Cache-Control": "no-store" },
    });
  } catch {
    return json({ error: "The server could not complete the AI request." }, 502);
  }
}
