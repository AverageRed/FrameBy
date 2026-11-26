import { workspaceLocked } from "@/lib/workspace-lock";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { ensureStudioSchema } from "@/lib/db";

const reviewToken = /^rev_[a-f0-9]{24}$/;
const assetUrl = /\/api\/media\/(asset_[a-f0-9]{16,64})\b/gi;
const runtime = globalThis as typeof globalThis & { framebyReviewMediaKey?: Buffer };

function signature(token: string, assetId: string) {
  const key = runtime.framebyReviewMediaKey ??= randomBytes(32);
  return createHmac("sha256", key).update(token + "/" + assetId).digest();
}

export function reviewMediaUrls(source: string, token: string): string {
  if (!workspaceLocked()) return source;
  return source.replace(assetUrl, (url, id: string) =>
    url + "?review=" + token + "&sig=" + signature(token, id).toString("hex"));
}

export async function acceptsReviewMedia(search: URLSearchParams, assetId: string): Promise<boolean> {
  const token = search.get("review");
  const signed = search.get("sig");
  const locked = workspaceLocked();
  if (!locked || !token || !reviewToken.test(token) || !signed || !/^[a-f0-9]{64}$/.test(signed)) return false;
  if (!timingSafeEqual(Buffer.from(signed, "hex"), signature(token, assetId))) return false;
  const pool = await ensureStudioSchema();
  const result = await pool.query("SELECT 1 FROM studio_review_shares WHERE token = $1 AND revoked_at IS NULL", [token]);
  return result.rowCount === 1;
}
