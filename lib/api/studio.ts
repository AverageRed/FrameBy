import { ensureStudioSchema } from "@/lib/db";
import type { PoolClient } from "pg";
import { persistMediaAsset } from "@/lib/storyboard/media-store";
import { publishProjectEvent } from "@/lib/storyboard/realtime-bus";
import type { WorkspaceSnapshot } from "@/lib/workspace-backup";

const STUDIO_SETTINGS_ID = "default";
const MAX_STUDIO_BYTES = 96 * 1024 * 1024;

type ProjectRow = {
  id: string;
  name: string;
  plot: Record<string, unknown>;
  nodes: unknown[];
  sequence: string[];
  edges: unknown[];
  groups: unknown[];
  timeline_group_id: string;
  music_track: Record<string, unknown> | null;
  beat_markers: number[];
  custom_skills: unknown[];
  folder_id: string | null;
  revision: string;
};

type AssetRow = {
  id: string;
  payload: Record<string, unknown>;
  revision: string;
};

type SettingsRow = {
  revision: string;
  models: Record<string, string>;
  model_overrides: Record<string, boolean>;
  active_project_id: string;
  timeline_collapsed: boolean;
  batch_budget_usd: number | null;
  batch_concurrency: number | null;
  custom_skills: unknown[];
  provider_adapters: unknown[];
};

function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export async function readStudioSnapshot(client: PoolClient) {
  const { rows: [{ mcpRevision, snapshotRevision }] } = await client.query<{ mcpRevision: string; snapshotRevision: string }>(
    'SELECT revision AS "mcpRevision", snapshot_revision AS "snapshotRevision" FROM studio_mcp_state WHERE id = 1',
  );
  const settingsRes = await client.query<SettingsRow>(
    "SELECT models, model_overrides, active_project_id, timeline_collapsed, batch_budget_usd, batch_concurrency, custom_skills, provider_adapters, updated_at::text AS revision FROM studio_settings WHERE id = $1",
    [STUDIO_SETTINGS_ID],
  );
  const projectsRes = await client.query<ProjectRow>(
    "SELECT id, name, plot, nodes, sequence, edges, groups, timeline_group_id, music_track, beat_markers, custom_skills, folder_id, updated_at::text AS revision FROM studio_projects ORDER BY sort_order ASC, id",
  );
  const assetsRes = await client.query<AssetRow>("SELECT id, payload, updated_at::text AS revision FROM studio_assets ORDER BY updated_at ASC, id");
  const foldersRes = await client.query<NonNullable<WorkspaceSnapshot["folders"]>[number]>(
    'SELECT id, name, parent_id AS "parentId", emoji FROM studio_folders ORDER BY name, id',
  );
  const settings = settingsRes.rows[0];
  const projects = projectsRes.rows.map((row) => ({
    id: row.id, name: row.name, plot: row.plot, nodes: row.nodes, sequence: row.sequence, edges: row.edges,
    groups: row.groups, timelineGroupId: row.timeline_group_id || "", folderId: row.folder_id,
    ...(row.music_track ? { musicTrack: row.music_track } : {}),
    ...(Array.isArray(row.beat_markers) && row.beat_markers.length ? { beatMarkers: row.beat_markers } : {}),
    ...(Array.isArray(row.custom_skills) && row.custom_skills.length ? { customSkills: row.custom_skills } : {}),
  }));
  return {
    mcpRevision, snapshotRevision,
    settingsVersion: settings?.revision ?? null,
    projectVersions: Object.fromEntries(projectsRes.rows.map((item) => [item.id, item.revision])),
    assetVersions: Object.fromEntries(assetsRes.rows.map((item) => [item.id, item.revision])),
    data: {
      projects,
      folders: foldersRes.rows,
      assets: assetsRes.rows.map((row) => row.payload),
      active: settings?.active_project_id || projects[0]?.id || "",
      models: settings?.models ?? {},
      modelOverrides: settings?.model_overrides ?? {},
      timelineCollapsed: Boolean(settings?.timeline_collapsed),
      batchBudgetUsd: settings?.batch_budget_usd ?? null,
      batchConcurrency: settings?.batch_concurrency ?? 2,
      customSkills: Array.isArray(settings?.custom_skills) ? settings.custom_skills : [],
      providerAdapters: Array.isArray(settings?.provider_adapters) ? settings.provider_adapters : [],
    },
  };
}

export async function readStudio() {
  try {
    const pool = await ensureStudioSchema();
    const client = await pool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const { data, ...versions } = await readStudioSnapshot(client);
      await client.query("COMMIT");
      return reply({ ok: true, database: "postgresql", ...versions, data: data.projects.length ? data : null });
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  } catch {
    return reply({ ok: false, error: "Could not read PostgreSQL studio database." }, 503);
  }
}

export async function writeStudio(request: Request, expectedSnapshotRevision: string, {
  agent = false,
  restore = false,
  browser = false,
}: { agent?: boolean; restore?: boolean; browser?: boolean } = {}) {
  const reader = request.body?.getReader();
  if (!reader) return reply({ ok: false, error: "Missing studio payload." }, 400);

  const decoder = new TextDecoder();
  let length = 0;
  let raw = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > MAX_STUDIO_BYTES) {
      await reader.cancel();
      return reply({ ok: false, error: "Studio payload exceeds size limit." }, 413);
    }
    raw += decoder.decode(value, { stream: true });
  }

  let body: Record<string, unknown>;
  try {
    const parsed = JSON.parse(raw + decoder.decode()) as unknown;
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("Expected an object.");
    body = parsed as Record<string, unknown>;
  } catch {
    return reply({ ok: false, error: "Invalid studio JSON payload." }, 400);
  }

  const projects = Array.isArray(body.projects) ? body.projects : null;
  const assets = Array.isArray(body.assets) ? body.assets : [];
  if (!projects) {
    return reply({ ok: false, error: "Studio payload requires a projects array." }, 400);
  }

  const patch = browser && body.patch && typeof body.patch === "object" ? body.patch as {
    projectVersions: Record<string, string | null>;
    assetVersions: Record<string, string | null>;
    removedProjects: string[];
    removedAssets: string[];
    settingsChanged: boolean;
    settingsVersion: string | null;
  } : null;
  if (browser && !patch) return reply({ error: "Missing browser workspace changes." }, 400);
  if (patch && (!patch.projectVersions || !patch.assetVersions || !Array.isArray(patch.removedProjects) || !Array.isArray(patch.removedAssets))) {
    return reply({ error: "Invalid browser workspace changes." }, 400);
  }
  const pool = await ensureStudioSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: [{ revision, snapshotRevision }] } = await client.query<{ revision: string; snapshotRevision: string }>(
      'SELECT revision, snapshot_revision AS "snapshotRevision" FROM studio_mcp_state WHERE id = 1 FOR UPDATE',
    );
    if (!patch && revision !== (request.headers.get("x-frameby-mcp-revision") ?? "0")) {
      await client.query("ROLLBACK");
      return reply({
        ok: false,
        error: "An MCP agent updated the workspace. Export any unsaved work, then reload before editing.",
      }, 409);
    }

    if (!patch && expectedSnapshotRevision !== snapshotRevision) {
      await client.query("ROLLBACK");
      return reply({ ok: false, error: "The workspace changed. Export the latest snapshot before saving." }, 409);
    }

    if (patch) {
      if (patch.settingsChanged) {
        const { rows: [settings] } = await client.query<{ revision: string }>(
          "SELECT updated_at::text AS revision FROM studio_settings WHERE id = $1", [STUDIO_SETTINGS_ID],
        );
        if ((settings?.revision ?? null) !== patch.settingsVersion) {
          await client.query("ROLLBACK");
          return reply({ error: "Shared generation settings changed. Reload the workspace before updating them." }, 409);
        }
      }
      const projectIds = projects.map((item) => item?.id).concat(patch.removedProjects);
      const assetIds = assets.map((item) => item?.id).concat(patch.removedAssets);
      if (![...projectIds, ...assetIds].every((id) => typeof id === "string" && id.length <= 200)) {
        await client.query("ROLLBACK");
        return reply({ error: "Invalid project or asset IDs." }, 400);
      }
      const currentProjects = await client.query<{ id: string; revision: string }>(
        "SELECT id, updated_at::text AS revision FROM studio_projects WHERE id = ANY($1::text[])", [projectIds],
      );
      const currentAssets = await client.query<{ id: string; revision: string }>(
        "SELECT id, updated_at::text AS revision FROM studio_assets WHERE id = ANY($1::text[])", [assetIds],
      );
      const unchanged = (ids: string[], rows: { id: string; revision: string }[], known: Record<string, string | null>) => {
        const revisions = new Map(rows.map((item) => [item.id, item.revision]));
        return ids.every((id) => Object.hasOwn(known, id) && (revisions.get(id) ?? null) === known[id]);
      };
      if (!unchanged(projectIds, currentProjects.rows, patch.projectVersions) || !unchanged(assetIds, currentAssets.rows, patch.assetVersions)) {
        await client.query("ROLLBACK");
        return reply({ error: "A project or reference you edited changed on the server. Export your draft and reload." }, 409);
      }
    }

    if (restore && Array.isArray(body.mediaAssets)) {
      for (const asset of body.mediaAssets as NonNullable<WorkspaceSnapshot["mediaAssets"]>) {
        const stored = await persistMediaAsset(asset.dataUrl, { allowSvg: true, client });
        if (stored.assetId !== asset.id || stored.sha256 !== asset.sha256 || stored.mimeType !== asset.mimeType || stored.byteSize !== asset.byteSize) {
          throw new Error("The backup contains a damaged media asset.");
        }
      }
    }
    if (restore && Array.isArray(body.folders)) {
      for (const folder of body.folders as NonNullable<WorkspaceSnapshot["folders"]>) {
        await client.query(
          "INSERT INTO studio_folders (id, name, emoji) VALUES ($1, $2, $3) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, emoji = EXCLUDED.emoji",
          [folder.id, folder.name, folder.emoji],
        );
      }
      for (const folder of body.folders as NonNullable<WorkspaceSnapshot["folders"]>) {
        await client.query("UPDATE studio_folders SET parent_id = $2 WHERE id = $1", [folder.id, folder.parentId]);
      }
    }
    const projectIds: string[] = [];
    for (let i = 0; i < projects.length; i++) {
      const p = projects[i] as Record<string, unknown>;
      if (!p || typeof p.id !== "string" || typeof p.name !== "string") continue;
      projectIds.push(p.id);
      await client.query(
        `INSERT INTO studio_projects (id, name, plot, nodes, sequence, edges, groups, timeline_group_id, music_track, beat_markers, custom_skills, sort_order, updated_at, folder_id)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8, $13::jsonb, $14::jsonb, $15::jsonb, CASE WHEN $12 THEN (SELECT COALESCE(MAX(sort_order) + 1, 0) FROM studio_projects) ELSE $9 END, clock_timestamp(), $10)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           plot = EXCLUDED.plot,
           nodes = EXCLUDED.nodes,
           sequence = EXCLUDED.sequence,
           edges = EXCLUDED.edges,
           groups = EXCLUDED.groups,
           timeline_group_id = EXCLUDED.timeline_group_id,
           music_track = EXCLUDED.music_track,
           beat_markers = EXCLUDED.beat_markers,
           custom_skills = EXCLUDED.custom_skills,
           sort_order = CASE WHEN $12 THEN studio_projects.sort_order ELSE EXCLUDED.sort_order END,
           folder_id = CASE WHEN $11 THEN EXCLUDED.folder_id ELSE studio_projects.folder_id END,
           updated_at = NOW()
         WHERE (studio_projects.name, studio_projects.plot, studio_projects.nodes, studio_projects.sequence, studio_projects.edges, studio_projects.groups, studio_projects.timeline_group_id, studio_projects.music_track, studio_projects.beat_markers, studio_projects.custom_skills)
           IS DISTINCT FROM (EXCLUDED.name, EXCLUDED.plot, EXCLUDED.nodes, EXCLUDED.sequence, EXCLUDED.edges, EXCLUDED.groups, EXCLUDED.timeline_group_id, EXCLUDED.music_track, EXCLUDED.beat_markers, EXCLUDED.custom_skills)
           OR (NOT $12 AND studio_projects.sort_order <> EXCLUDED.sort_order)
           OR ($11 AND studio_projects.folder_id IS DISTINCT FROM EXCLUDED.folder_id)`,
        [
          p.id,
          p.name,
          JSON.stringify(p.plot ?? {}),
          JSON.stringify(Array.isArray(p.nodes) ? p.nodes : []),
          JSON.stringify(Array.isArray(p.sequence) ? p.sequence : []),
          JSON.stringify(Array.isArray(p.edges) ? p.edges : []),
          JSON.stringify(Array.isArray(p.groups) ? p.groups : []),
          typeof p.timelineGroupId === "string" ? p.timelineGroupId : "",
          i,
          restore && typeof p.folderId === "string" ? p.folderId : null,
          restore && Array.isArray(body.folders),
          Boolean(patch),
          p.musicTrack ? JSON.stringify(p.musicTrack) : null,
          JSON.stringify(Array.isArray(p.beatMarkers) ? p.beatMarkers : []),
          JSON.stringify(Array.isArray(p.customSkills) ? p.customSkills : []),
        ],
      );
    }

    if (patch?.removedProjects.length) {
      await client.query("DELETE FROM studio_projects WHERE id = ANY($1::text[])", [patch.removedProjects]);
    }
    if (!patch && (restore || request.headers.get("x-frameby-replace-projects") === "true")) {
      await client.query("DELETE FROM studio_projects WHERE NOT (id = ANY($1::text[]))", [projectIds]);
    }

    if (restore && Array.isArray(body.folders)) {
      const ids = (body.folders as NonNullable<WorkspaceSnapshot["folders"]>).map((folder) => folder.id);
      await client.query("UPDATE studio_folders SET parent_id = NULL WHERE NOT (id = ANY($1::text[]))", [ids]);
      await client.query("DELETE FROM studio_folders WHERE NOT (id = ANY($1::text[]))", [ids]);
    }

    const assetIds: string[] = [];
    for (const item of assets) {
      const a = item as Record<string, unknown>;
      if (!a || typeof a.id !== "string") continue;
      assetIds.push(a.id);
      await client.query(
        `INSERT INTO studio_assets (id, payload, updated_at)
         VALUES ($1, $2::jsonb, NOW())
         ON CONFLICT (id) DO UPDATE SET
           payload = EXCLUDED.payload,
           updated_at = NOW()`,
        [a.id, JSON.stringify(a)],
      );
    }

    if (patch) {
      if (patch.removedAssets.length) await client.query("DELETE FROM studio_assets WHERE id = ANY($1::text[])", [patch.removedAssets]);
    } else {
      await client.query("DELETE FROM studio_assets WHERE NOT (id = ANY($1::text[]))", [assetIds]);
    }

    if (!patch || patch.settingsChanged) await client.query(
      `INSERT INTO studio_settings (id, models, model_overrides, active_project_id, timeline_collapsed, batch_budget_usd, batch_concurrency, custom_skills, provider_adapters, updated_at)
       VALUES ($1, $2::jsonb, $3::jsonb, $4, $5, $6, $7, $8::jsonb, $9::jsonb, NOW())
       ON CONFLICT (id) DO UPDATE SET
         models = EXCLUDED.models,
         model_overrides = EXCLUDED.model_overrides,
         active_project_id = EXCLUDED.active_project_id,
         timeline_collapsed = EXCLUDED.timeline_collapsed,
         batch_budget_usd = EXCLUDED.batch_budget_usd,
         batch_concurrency = EXCLUDED.batch_concurrency,
         custom_skills = EXCLUDED.custom_skills,
         provider_adapters = EXCLUDED.provider_adapters,
         updated_at = NOW()`,
      [
        STUDIO_SETTINGS_ID,
        JSON.stringify(body.models ?? {}),
        JSON.stringify(body.modelOverrides ?? {}),
        typeof body.active === "string" ? body.active : "",
        body.timelineCollapsed === true,
        typeof body.batchBudgetUsd === "number" && Number.isFinite(body.batchBudgetUsd) ? body.batchBudgetUsd : null,
        typeof body.batchConcurrency === "number" && Number.isFinite(body.batchConcurrency)
          ? Math.max(1, Math.min(5, Math.round(body.batchConcurrency)))
          : 2,
        JSON.stringify(Array.isArray(body.customSkills) ? body.customSkills : []),
        JSON.stringify(Array.isArray(body.providerAdapters) ? body.providerAdapters : []),
      ],
    );

    const { rows: [versions] } = await client.query<{ mcpRevision: string; snapshotRevision: string }>(
      `UPDATE studio_mcp_state SET snapshot_revision = snapshot_revision + 1, revision = revision + $1
       WHERE id = 1 RETURNING revision AS "mcpRevision", snapshot_revision AS "snapshotRevision"`,
      [agent || restore ? 1 : 0],
    );
    const projectRows = patch ? await client.query<{ id: string; revision: string }>(
      "SELECT id, updated_at::text AS revision FROM studio_projects WHERE id = ANY($1::text[])", [projectIds],
    ) : undefined;
    const assetRows = patch ? await client.query<{ id: string; revision: string }>(
      "SELECT id, updated_at::text AS revision FROM studio_assets WHERE id = ANY($1::text[])", [assetIds],
    ) : undefined;
    const nextProjectVersions = Object.fromEntries((projectRows?.rows ?? []).map((item) => [item.id, item.revision]));
    const nextAssetVersions = Object.fromEntries((assetRows?.rows ?? []).map((item) => [item.id, item.revision]));
    const nextSettings = patch?.settingsChanged ? await client.query<{ revision: string }>(
      "SELECT updated_at::text AS revision FROM studio_settings WHERE id = $1", [STUDIO_SETTINGS_ID],
    ) : undefined;
    await client.query("COMMIT");
    for (const pid of projectIds) {
      publishProjectEvent({
        type: "project_updated",
        projectId: pid,
        source: agent ? "mcp" : "browser",
        revision: nextProjectVersions[pid],
        mcpRevision: versions.mcpRevision,
      });
    }
    return reply({ ok: true, database: "postgresql", savedAt: new Date().toISOString(), ...versions, projectVersions: nextProjectVersions, assetVersions: nextAssetVersions, settingsVersion: nextSettings?.rows[0]?.revision });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    const message = error instanceof Error ? error.message : "Could not save to PostgreSQL.";
    return reply({ ok: false, error: message }, 500);
  } finally {
    client.release();
  }
}
