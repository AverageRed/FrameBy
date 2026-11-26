import { workspaceLocked } from "@/lib/workspace-lock";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { acceptsReviewMedia } from "@/lib/api/review-media";
import { openMediaAsset } from "@/lib/storyboard/media-store";

type MediaRoute = { params: Promise<{ assetId: string }> };

function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) return null;
  const first = Number(match[1]);
  const last = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last)) return null;
  const start = match[1] ? first : Math.max(0, size - last);
  const end = match[1] ? Math.min(last, size - 1) : size - 1;
  return start < size && start <= end ? { start, end } : null;
}

async function serve(request: Request, context: MediaRoute, head: boolean) {
  const { assetId } = await context.params;
  const search = new URL(request.url).searchParams;
  const review = search.has("review");
  if (review && !await acceptsReviewMedia(search, assetId)) {
    return Response.json({ error: "Media asset not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  const asset = await openMediaAsset(assetId);
  if (!asset) return Response.json({ error: "Media asset not found." }, { status: 404, headers: { "Cache-Control": "no-store" } });
  const etag = '"' + asset.sha256 + '"';
  const headers = new Headers({
    "Content-Type": asset.mimeType,
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    "Cross-Origin-Resource-Policy": "same-origin",
    "Cache-Control": review || workspaceLocked() ? "private, no-store" : "public, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
    ETag: etag,
  });
  const tags = request.headers.get("if-none-match")?.split(",").map((tag) => tag.trim().replace(/^W\//, ""));
  if (tags?.includes(etag) || tags?.includes("*")) return new Response(null, { status: 304, headers });
  let status = 200;
  let range: { start: number; end: number } | undefined;
  const requestRange = request.headers.get("range");
  const ifRange = request.headers.get("if-range");
  if (!head && requestRange && (!ifRange || ifRange === etag)) {
    const parsed = byteRange(requestRange, asset.byteSize);
    if (!parsed) {
      headers.set("Content-Range", "bytes */" + asset.byteSize);
      return new Response(null, { status: 416, headers });
    }
    range = parsed;
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${asset.byteSize}`);
    status = 206;
  }
  headers.set("Content-Length", String(range ? range.end - range.start + 1 : asset.byteSize));
  const stream = head ? null : Readable.toWeb(createReadStream(asset.file, range)) as ReadableStream<Uint8Array>;
  return new Response(stream, { status, headers });
}

export async function GET(request: Request, context: MediaRoute) {
  return serve(request, context, false);
}

export async function HEAD(request: Request, context: MediaRoute) {
  return serve(request, context, true);
}
