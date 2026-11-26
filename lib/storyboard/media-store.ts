import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PoolClient } from "pg";
import { ensureStudioSchema } from "@/lib/db";

export type StoredMediaAsset = {
  assetId: string;
  url: string;
  sha256: string;
  mimeType: string;
  byteSize: number;
};

const permittedMedia = new Set([
  "image/png", "image/jpeg", "image/webp", "image/gif", "image/avif",
  "video/mp4", "video/webm", "video/ogg", "video/quicktime", "video/x-m4v",
  "audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/webm", "audio/mp4", "audio/x-m4a", "audio/aac", "audio/flac",
]);

export function canServeStoredMedia(mime: string): boolean {
  return permittedMedia.has(mime) || mime === "image/svg+xml";
}

const DATA_URL_RE = /^data:([^;,]+);base64,([\s\S]+)$/i;

export function parseDataUrl(dataUrl: string): { mimeType: string; buffer: Buffer } | null {
  const match = dataUrl.trim().match(DATA_URL_RE);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  return { mimeType, buffer };
}

export function estimateWavDurationSeconds(buffer: Buffer): number | null {
  if (buffer.length < 44) return null;
  if (buffer.toString("ascii", 0, 4) !== "RIFF" || buffer.toString("ascii", 8, 12) !== "WAVE") {
    return null;
  }
  let offset = 12;
  let byteRate = 0;
  let dataSize = 0;
  while (offset + 8 <= buffer.length) {
    const chunkId = buffer.toString("ascii", offset, offset + 4);
    const chunkSize = buffer.readUInt32LE(offset + 4);
    if (chunkId === "fmt " && offset + 24 <= buffer.length) {
      byteRate = buffer.readUInt32LE(offset + 16);
    } else if (chunkId === "data") {
      dataSize = chunkSize;
    }
    offset += 8 + chunkSize + (chunkSize % 2);
  }
  if (byteRate > 0 && dataSize > 0) {
    return Number((dataSize / byteRate).toFixed(2));
  }
  return null;
}

export async function persistMediaAsset(dataUrl: string, { allowSvg = false, client }: { allowSvg?: boolean; client?: PoolClient } = {}): Promise<StoredMediaAsset> {
  if (typeof dataUrl !== "string" || dataUrl.length > 96 * 1024 * 1024) throw new Error("Media exceeds the maximum asset size.");
  const mime = dataUrl.match(/^data:([^;,]+);base64,/i)?.[1].toLowerCase() ?? "";
  if (!permittedMedia.has(mime) && !(allowSvg && mime === "image/svg+xml")) throw new Error("This media type cannot be stored.");
  const parsed = parseDataUrl(dataUrl);
  if (!parsed) {
    throw new Error("Only base64 data URLs can be stored in studio_media_assets.");
  }
  const maxBytes = (mime.startsWith("video/") ? 65 : mime.startsWith("audio/") ? 32 : 20) * 1024 * 1024;
  if (!parsed.buffer.length || parsed.buffer.length > maxBytes) throw new Error("Media is empty or exceeds the size limit.");
  const sha256 = createHash("sha256").update(parsed.buffer).digest("hex");
  const assetId = `asset_${sha256.slice(0, 24)}`;
  await withMediaLock(sha256, client, async (db) => {
    await writeMediaBlob(sha256, parsed.buffer);
    await db.query(
      `INSERT INTO studio_media_assets (id, sha256, mime_type, byte_size)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET data_url = NULL, last_used_at = NOW()
       WHERE studio_media_assets.sha256 = EXCLUDED.sha256`,
      [assetId, sha256, parsed.mimeType, parsed.buffer.byteLength],
    );
  });
  return {
    assetId,
    url: `/api/media/${assetId}`,
    sha256,
    mimeType: parsed.mimeType,
    byteSize: parsed.buffer.byteLength,
  };
}

export function mediaDirectory(): string {
  return path.resolve(/* turbopackIgnore: true */ process.env.FRAMEBY_MEDIA_DIR || ".frameby/media");
}

function mediaBlobPath(sha256: string): string {
  if (!/^[a-f0-9]{64}$/.test(sha256)) throw new Error("Invalid media hash.");
  return path.join(/* turbopackIgnore: true */ mediaDirectory(), sha256.slice(0, 2), sha256);
}

async function withMediaLock<T>(sha256: string, client: PoolClient | undefined, action: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = client ?? await (await ensureStudioSchema()).connect();
  try {
    if (!client) await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(hashtext('frameby-media'), hashtext($1))", [sha256]);
    const value = await action(db);
    if (!client) await db.query("COMMIT");
    return value;
  } catch (error) {
    if (!client) await db.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    if (!client) db.release();
  }
}

export async function pruneUnregisteredMediaBlob(sha256: string) {
  return withMediaLock(sha256, undefined, async (db) => {
    const exists = await db.query("SELECT 1 FROM studio_media_assets WHERE sha256 = $1 LIMIT 1", [sha256]);
    if (exists.rowCount) return false;
    const file = mediaBlobPath(sha256);
    try {
      await unlink(/* turbopackIgnore: true */ file);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
      throw error;
    }
  });
}

async function writeMediaBlob(sha256: string, buffer: Buffer): Promise<void> {
  const target = mediaBlobPath(sha256);
  if ((await stat(/* turbopackIgnore: true */ target).catch(() => null))?.size === buffer.length) return;
  await mkdir(path.dirname(target), { recursive: true });
  const temp = target + "." + randomUUID() + ".tmp";
  try {
    await writeFile(temp, buffer, { flag: "wx" });
    await rename(temp, target);
  } finally {
    await unlink(temp).catch(() => {});
  }
}

export async function openMediaAsset(assetId: string, client?: PoolClient) {
  if (!/^asset_[a-f0-9]{16,64}$/i.test(assetId)) return null;
  const pool = client ?? await ensureStudioSchema();
  const { rows } = await pool.query<{
    id: string; sha256: string; mime_type: string; byte_size: number; legacy: boolean;
  }>(`SELECT id, sha256, mime_type, byte_size, data_url IS NOT NULL AS legacy
      FROM studio_media_assets WHERE id = $1`, [assetId]);
  const row = rows[0];
  if (!row || !canServeStoredMedia(row.mime_type)) return null;
  const file = mediaBlobPath(row.sha256);
  if ((await stat(/* turbopackIgnore: true */ file).catch(() => null))?.size !== row.byte_size) {
    if (!row.legacy) return null;
    const legacy = await pool.query<{ data_url: string | null }>("SELECT data_url FROM studio_media_assets WHERE id = $1", [assetId]);
    const source = legacy.rows[0]?.data_url;
    const parsed = source && parseDataUrl(source);
    if (parsed) {
      if (parsed.buffer.length !== row.byte_size || createHash("sha256").update(parsed.buffer).digest("hex") !== row.sha256) {
        throw new Error("The stored asset failed its integrity check.");
      }
      await writeMediaBlob(row.sha256, parsed.buffer);
      if (!client) await pool.query("UPDATE studio_media_assets SET data_url = NULL WHERE id = $1 AND data_url IS NOT NULL", [assetId]);
    } else if ((await stat(/* turbopackIgnore: true */ file).catch(() => null))?.size !== row.byte_size) return null;
  }
  return { id: row.id, sha256: row.sha256, mimeType: row.mime_type, byteSize: row.byte_size, file };
}

export async function readMediaAsset(assetId: string, client?: PoolClient) {
  const asset = await openMediaAsset(assetId, client);
  if (!asset) return null;
  const buffer = await readFile(/* turbopackIgnore: true */ asset.file);
  return { ...asset, buffer, dataUrl: `data:${asset.mimeType};base64,${buffer.toString("base64")}` };
}

/**
 * Resolves any Frameby media reference (`/api/media/...`, `/storyboard/...`, `data:...`, or `https://...`)
 * into a provider-ready URL (data URL for local assets, or HTTPS URL as-is).
 */
export async function resolveMediaToProviderUrl(url: string, { persist = true } = {}): Promise<{
  providerUrl: string;
  assetId?: string;
  mimeType?: string;
}> {
  const trimmed = (url || "").trim();
  if (!trimmed) return { providerUrl: "" };
  if (/^data:image\/svg\+xml;/i.test(trimmed)) {
    if (trimmed.length > 2 * 1024 * 1024) throw new Error("SVG reference exceeds the size limit.");
    return { providerUrl: trimmed, mimeType: "image/svg+xml" };
  }
  if (trimmed.startsWith("data:")) {
    if (!persist) return { providerUrl: trimmed };
    const stored = await persistMediaAsset(trimmed);
    return { providerUrl: trimmed, assetId: stored.assetId, mimeType: stored.mimeType };
  }
  if (trimmed.startsWith("/api/media/")) {
    const assetId = trimmed.slice("/api/media/".length).split("?")[0];
    const asset = await readMediaAsset(assetId);
    if (!asset) throw new Error(`Stored media asset ${assetId} was not found.`);
    return { providerUrl: asset.dataUrl, assetId: asset.id, mimeType: asset.mimeType };
  }
  if (trimmed.startsWith("/storyboard/")) {
    const cleanRel = path.posix.normalize(trimmed).replace(/^\/+/, "");
    if (!cleanRel.startsWith("storyboard/") || cleanRel.includes("..")) {
      throw new Error("Invalid local storyboard asset path.");
    }
    const absPath = path.join(process.cwd(), "public", cleanRel);
    const bytes = await readFile(absPath);
    const ext = path.extname(absPath).toLowerCase();
    const mimeType =
      ext === ".webp"
        ? "image/webp"
        : ext === ".png"
          ? "image/png"
          : ext === ".jpg" || ext === ".jpeg"
            ? "image/jpeg"
            : ext === ".svg"
              ? "image/svg+xml"
              : "application/octet-stream";
    const dataUrl = `data:${mimeType};base64,${bytes.toString("base64")}`;
    if (!persist) return { providerUrl: dataUrl, mimeType };
    const stored = await persistMediaAsset(dataUrl, { allowSvg: true });
    return { providerUrl: dataUrl, assetId: stored.assetId, mimeType };
  }
  return { providerUrl: trimmed };
}
