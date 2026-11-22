import { getAuthDatabase } from "@/lib/auth";

const upstream = "https://openrouter.ai";
const readPaths = new Set(["/api/v1/key", "/api/v1/images/models", "/api/v1/videos/models"]);
const writePaths = new Set(["/api/v1/chat/completions", "/api/v1/images", "/api/v1/videos", "/api/v1/audio/speech", "/api/alpha/decisions"]);

function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

async function accountKey(request: Request) {
  const key = process.env.OPENROUTER_API_KEY;
  const owner = process.env.OPENROUTER_OWNER_ID;
  if (!key || !owner) return undefined;
  const configured = await getAuthDatabase();
  const session = await configured?.auth.api.getSession({ headers: request.headers });
  return session?.user.id === owner ? key : undefined;
}

async function handle(request: Request) {
  const requested = new URL(request.url).searchParams.get("path");
  if (!requested && request.method === "GET") {
    return json({
      models: {
        image: process.env.OPENROUTER_IMAGE_MODEL,
        text: process.env.OPENROUTER_TEXT_MODEL,
        video: process.env.OPENROUTER_VIDEO_MODEL,
        speech: process.env.OPENROUTER_SPEECH_MODEL,
        decider: process.env.OPENROUTER_DECIDER_MODEL,
      },
      available: Boolean(await accountKey(request)),
    });
  }

  const content = /^\/api\/v1\/videos\/[\w%-]+\/content\?index=0$/.test(requested ?? "");
  const allowed = Boolean(requested && (request.method === "POST"
    ? writePaths.has(requested)
    : readPaths.has(requested) || /^\/api\/v1\/videos\/[\w%-]+$/.test(requested) || content));
  if (!requested || !allowed) return json({ error: "Unsupported OpenRouter endpoint." }, 400);
  if (request.method === "POST" && request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL ?? request.url).origin) {
    return json({ error: "Invalid OpenRouter request origin." }, 403);
  }
  const key = await accountKey(request);
  if (!key) return json({ error: "The OpenRouter server key is unavailable for this account." }, 403);

  try {
    const body = request.method === "POST" ? await request.text() : undefined;
    const response = await fetch(upstream + requested, {
      method: request.method,
      headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/json" } : {}) },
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
    return json({ error: "The server could not complete the OpenRouter request." }, 502);
  }
}

export { handle as GET, handle as POST };
