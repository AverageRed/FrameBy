import { readMediaAsset } from "@/lib/storyboard/media-store";
import { getAuthDatabase } from "@/lib/auth";
import { readBoundedJson, validMutationOrigin } from "@/lib/api/request";
import { readStudioSnapshot, writeStudio } from "@/lib/api/studio";
import { isWorkspaceSnapshot, workspaceLimit, type WorkspaceSnapshot } from "@/lib/workspace-backup";

type BackupRow = { revision: number; saved_at: string; snapshot: string };

function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

async function authorize(request: Request) {
  const configured = await getAuthDatabase();
  if (!configured) return reply({ message: "Accounts are unavailable on this server." }, 503);
  const session = await configured.auth.api.getSession({ headers: request.headers });
  if (!session) return reply({ message: "Sign in to access your workspace backup." }, 401);
  return { pool: configured.pool, userId: session.user.id };
}

export async function GET(request: Request) {
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const includeSnapshot = new URL(request.url).searchParams.get("restore") === "1";
  const [saved, versions] = await Promise.all([
    access.pool.query<BackupRow>(includeSnapshot
      ? "SELECT revision, saved_at, snapshot FROM workspace_backup WHERE user_id = $1"
      : "SELECT revision, saved_at FROM workspace_backup WHERE user_id = $1", [access.userId]),
    access.pool.query('SELECT revision AS "mcpRevision", snapshot_revision AS "snapshotRevision" FROM studio_mcp_state WHERE id = 1'),
  ]);
  const row = saved.rows[0];
  return reply({
    revision: row?.revision ?? 0,
    savedAt: row?.saved_at ?? null,
    ...versions.rows[0],
    ...(includeSnapshot && row ? { snapshot: JSON.parse(row.snapshot) } : {}),
  });
}

export async function PUT(request: Request) {
  if (!validMutationOrigin(request)) return reply({ message: "Invalid workspace request origin." }, 403);
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const input = await readBoundedJson(request, 4096).catch(() => null) as { revision?: number } | null;
  const revision = input?.revision;
  if (revision === undefined || !Number.isSafeInteger(revision) || revision < 0) return reply({ message: "Invalid backup revision." }, 400);

  const client = await access.pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    const { data, mcpRevision, snapshotRevision } = await readStudioSnapshot(client);
    const snapshot: WorkspaceSnapshot = data;
    const boardJson = JSON.stringify(snapshot);
    const mediaIds = [...new Set(boardJson.match(/\/api\/media\/asset_[a-f0-9]{16,64}/gi) ?? [])]
      .map((url) => url.slice("/api/media/".length));
    const mediaSize = await client.query<{ bytes: string }>(
      "SELECT COALESCE(SUM(4 * ((byte_size + 2) / 3) + 64), 0) AS bytes FROM studio_media_assets WHERE id = ANY($1::text[])",
      [mediaIds],
    );
    if (Buffer.byteLength(boardJson) + Number(mediaSize.rows[0].bytes) > workspaceLimit) {
      await client.query("ROLLBACK");
      return reply({ message: "Workspace and media exceed the 32 MB account backup limit." }, 413);
    }
    const media: NonNullable<WorkspaceSnapshot["mediaAssets"]> = [];
    for (const id of mediaIds) {
      const asset = await readMediaAsset(id, client);
      if (!asset) {
        await client.query("ROLLBACK");
        return reply({ message: "A referenced media asset is missing from the workspace." }, 409);
      }
      media.push({ id, sha256: asset.sha256, mimeType: asset.mimeType, byteSize: asset.byteSize, dataUrl: asset.dataUrl });
    }
    const serialized = JSON.stringify({ ...snapshot, mediaAssets: media });
    if (Buffer.byteLength(serialized) > workspaceLimit) {
      await client.query("ROLLBACK");
      return reply({ message: "Workspace and media exceed the 32 MB account backup limit." }, 413);
    }
    const savedAt = new Date().toISOString();
    const result = revision === 0
      ? await client.query(
        "INSERT INTO workspace_backup (user_id, revision, saved_at, snapshot) VALUES ($1, 1, $2, $3) ON CONFLICT (user_id) DO NOTHING",
        [access.userId, savedAt, serialized],
      )
      : await client.query(
        "UPDATE workspace_backup SET revision = revision + 1, saved_at = $1, snapshot = $2 WHERE user_id = $3 AND revision = $4",
        [savedAt, serialized, access.userId, revision],
      );
    await client.query("COMMIT");
    if (!result.rowCount) return reply({ message: "The account backup changed. Review the latest backup before saving again." }, 409);
    return reply({ revision: revision + 1, savedAt, mcpRevision, snapshotRevision });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if ((error as { code?: string })?.code === "40001") return reply({ message: "The backup changed. Review it before trying again." }, 409);
    return reply({ message: "Could not back up the workspace." }, 503);
  } finally {
    client.release();
  }
}

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) return reply({ message: "Invalid workspace request origin." }, 403);
  const access = await authorize(request);
  if (access instanceof Response) return access;
  const input = await readBoundedJson(request, 4096).catch(() => null) as {
    revision?: number; mcpRevision?: string; snapshotRevision?: string;
  } | null;
  if (!input || !Number.isInteger(input.revision)
    || typeof input.mcpRevision !== "string" || !/^\d+$/.test(input.mcpRevision)
    || typeof input.snapshotRevision !== "string" || !/^\d+$/.test(input.snapshotRevision)) {
    return reply({ message: "Reload the backup status before restoring." }, 400);
  }
  const { rows: [row] } = await access.pool.query<BackupRow>(
    "SELECT revision, snapshot FROM workspace_backup WHERE user_id = $1",
    [access.userId],
  );
  if (!row || row.revision !== input.revision) return reply({ message: "The selected account backup changed." }, 409);
  const snapshot = JSON.parse(row.snapshot);
  if (!isWorkspaceSnapshot(snapshot)) return reply({ message: "The selected account backup is invalid." }, 400);
  const result = await writeStudio(new Request(request.url, {
    method: "PUT",
    headers: { "X-Frameby-Mcp-Revision": input.mcpRevision },
    body: row.snapshot,
  }), input.snapshotRevision, { restore: true });
  if (!result.ok) {
    const { error } = await result.json();
    return reply({ message: error }, result.status);
  }
  return reply({ restored: true });
}
