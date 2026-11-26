export function validMutationOrigin(request: Request): boolean {
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const trusted = process.env.BETTER_AUTH_URL || request.url;
  return origin === URL.parse(trusted)?.origin;
}

export async function readBoundedJson(request: Request, maxBytes: number): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) throw new Error("Missing JSON request body.");
  const decoder = new TextDecoder();
  let length = 0;
  let payload = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxBytes) {
      await reader.cancel();
      throw new RangeError("Request exceeds the allowed size.");
    }
    payload += decoder.decode(value, { stream: true });
  }
  return JSON.parse(payload + decoder.decode());
}
