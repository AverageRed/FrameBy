import { pruneUnregisteredMediaBlob } from "../lib/storyboard/media-store";
import { ensureStudioSchema } from "../lib/db";

async function main() {
  const pool = await ensureStudioSchema();
  const dryRun = !process.argv.includes("--apply");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM studio_mcp_state WHERE id = 1 FOR UPDATE");
    const { rowCount, rows } = await client.query<{ sha256: string }>(`
      WITH contents AS (
        SELECT concat_ws(' ', nodes::text, groups::text, music_track::text) AS payload FROM studio_projects
        UNION ALL SELECT project_json::text FROM studio_custom_templates
        UNION ALL SELECT payload::text FROM studio_assets
        UNION ALL SELECT concat_ws(' ', result_asset_id, result_media_url, result_html, plan_json::text,
          frozen_manifest_json::text, request_payload_json::text, receipt_json::text) FROM studio_render_runs
        UNION ALL SELECT snapshot FROM workspace_backup
      ), retained AS (
        SELECT DISTINCT (regexp_matches(payload, 'asset_[[:xdigit:]]{16,64}', 'g'))[1] AS id FROM contents
      ), orphans AS (
        SELECT id FROM studio_media_assets WHERE last_used_at < NOW() - INTERVAL '7 days'
          AND NOT EXISTS (SELECT 1 FROM retained WHERE retained.id = studio_media_assets.id)
      )
      ${dryRun ? "SELECT id FROM orphans" : "DELETE FROM studio_media_assets WHERE id IN (SELECT id FROM orphans) AND last_used_at < NOW() - INTERVAL '7 days' RETURNING sha256"}
    `);
    await client.query("COMMIT");
    for (const asset of rows) if (!dryRun) await pruneUnregisteredMediaBlob(asset.sha256);
    console.log(dryRun ? `${rowCount} unreferenced media assets eligible for pruning. Use --apply to remove them.` : `Pruned ${rowCount} unreferenced media assets.`);
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
