const routerOrigin = "https://openrouter.ai";
export const defaultTextModel = "nvidia/nemotron-3.5-super-vl:free";

const canonicalBase = routerOrigin + "/api/v1";
let tabCredential = { base: canonicalBase, key: "" };
export function getTabOpenRouterKey(base = canonicalBase) {
  return tabCredential.base === (base || canonicalBase) ? tabCredential.key : "";
}
export function setTabOpenRouterKey(key: string, base = canonicalBase): void {
  tabCredential = { base: base || canonicalBase, key };
}

export type OpenRouterRequestOptions = {
  key: string | symbol;
  raw?: boolean;
  server?: boolean;
  baseUrl?: string;
};

type OpenRouterErrorPayload = {
  error?: { message?: string } | string;
};

export async function requestOpenRouter(
  path: string,
  body: unknown,
  options: OpenRouterRequestOptions & { raw: true },
): Promise<Response>;
export async function requestOpenRouter<T = Record<string, unknown>>(
  path: string,
  body: unknown,
  options: OpenRouterRequestOptions,
): Promise<T>;
export async function requestOpenRouter(
  path: string,
  body: unknown,
  { key, raw = false, server = false, baseUrl }: OpenRouterRequestOptions,
): Promise<unknown> {
  const url = new URL(path, routerOrigin);
  if (url.origin !== routerOrigin || (!url.pathname.startsWith("/api/v1/"))) {
    throw new Error("Invalid OpenRouter endpoint.");
  }
  let response: Response;
  try {
    const endpoint = server
      ? "/api/openrouter?" + new URLSearchParams({ path: url.pathname + url.search })
      : url;
    const headers: Record<string, string> = {
      ...(typeof key !== "string" || !key ? {} : server ? { "X-Frameby-AI-Key": key, ...(baseUrl ? { "X-Frameby-AI-Base": baseUrl } : {}) } : { Authorization: "Bearer " + key }),
      ...(body ? { "Content-Type": "application/json" } : {}),
    };
    response = await fetch(endpoint, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(raw ? 180000 : 150000),
      redirect: raw ? "follow" : "error",
    });
  } catch (error: unknown) {
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new Error("The AI endpoint timed out. Try again or check the existing video job.");
    }
    throw new Error("Could not reach the AI endpoint. Check the connection and your browser’s network settings.");
  }
  if (raw && response.ok) return response;
  const payload = (await response.json().catch(() => null)) as OpenRouterErrorPayload | null;
  if (!response.ok || payload?.error) {
    const message = typeof payload?.error === "string"
      ? payload.error
      : payload?.error?.message || "";
    throw new Error("AI endpoint " + response.status + (message ? " · " + message.slice(0, 500) : ""));
  }
  if (!payload) throw new Error("The AI endpoint returned an unreadable response.");
  return payload;
}
