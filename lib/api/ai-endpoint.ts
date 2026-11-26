import { ensureStudioSchema } from "@/lib/db";

const defaultBase = "https://openrouter.ai/api/v1";

export function normalizeAIBase(value: string): string {
  const url = URL.parse(value.trim());
  if (!url || !["https:", "http:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Enter an HTTP(S) API base URL with no credentials, query, or fragment.");
  }
  const path = url.pathname.replace(/\/+$/, "");
  return url.origin + (path || (url.hostname === "openrouter.ai" ? "/api/v1" : "/v1"));
}

export async function aiBase() {
  const pool = await ensureStudioSchema();
  const { rows } = await pool.query<{ ai_base_url: string | null }>("SELECT ai_base_url FROM studio_settings WHERE id = 'default'");
  return normalizeAIBase(rows[0]?.ai_base_url || process.env.AI_BASE_URL || defaultBase);
}

export function isOpenRouterBase(base: string) {
  return base === defaultBase;
}

export function aiHeaders(key?: string) {
  return { "Content-Type": "application/json", ...(key ? { Authorization: "Bearer " + key } : {}) };
}

export function compatibleAIKey(base: string, request?: Request) {
  const supplied = request?.headers.get("x-frameby-ai-key")?.trim();
  if (supplied && request?.headers.get("x-frameby-ai-base") === base) return supplied;
  return process.env.AI_BASE_URL && normalizeAIBase(process.env.AI_BASE_URL) === base ? process.env.AI_API_KEY : undefined;
}

// Keep a resolved credential bound to its upstream if settings change during a request.
const compatiblePrefix = "frameby-ai:";

export function bindAIKey(base: string, key: string | undefined) {
  return key ? compatiblePrefix + JSON.stringify([base, key]) : undefined;
}

export function keyForAIBase(base: string, credential?: string) {
  if (!credential?.startsWith(compatiblePrefix)) return isOpenRouterBase(base) ? credential : undefined;
  try {
    const [origin, key] = JSON.parse(credential.slice(compatiblePrefix.length)) as [string, string];
    return origin === base && typeof key === "string" ? key : undefined;
  } catch { return undefined; }
}
