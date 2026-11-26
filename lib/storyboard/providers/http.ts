import { canServeStoredMedia } from "../media-store";

export class UnconfirmedProviderSubmission extends Error {}

export async function providerRequest(url: string, options?: RequestInit, submitting = false): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, { ...options, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(90_000) });
  } catch (error) {
    if (submitting) throw new UnconfirmedProviderSubmission("The provider did not confirm submission. Check its job history before retrying.");
    throw error;
  }
  if (!response.ok) {
    if (submitting && response.status >= 500) {
      throw new UnconfirmedProviderSubmission("The provider returned HTTP " + response.status + " during submission. Check its job history before retrying.");
    }
    throw new Error("Provider request failed (HTTP " + response.status + ").");
  }
  return response;
}

export function providerJson(method: string, body: unknown, headers?: Record<string, string>): RequestInit {
  return { method, headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export async function providerMedia(response: Response, kind: "image" | "video" | "audio", fallback?: string): Promise<string> {
  const header = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  const mime = !header || header === "application/octet-stream" ? fallback : header;
  if (!mime?.startsWith(kind + "/") || mime === "image/svg+xml" || !canServeStoredMedia(mime) || !response.body) {
    throw new Error("The provider did not return a supported " + kind + " file.");
  }
  const limit = (kind === "video" ? 65 : kind === "audio" ? 32 : 20) * 1024 * 1024;
  const reader = response.body.getReader();
  let size = 0;
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error("Provider output exceeds the asset size limit.");
    }
    chunks.push(value);
  }
  if (!size) throw new Error("The provider returned empty media.");
  return "data:" + mime + ";base64," + Buffer.concat(chunks, size).toString("base64");
}

export function jobIdFrom(value: unknown): string {
  if (typeof value !== "string" || !/^[\w-]{1,160}$/.test(value)) {
    throw new UnconfirmedProviderSubmission("The provider did not return a valid job ID. Check its job history before retrying.");
  }
  return value;
}
