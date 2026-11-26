import { seedKeyframeLinks } from "@/lib/storyboard/keyframe-links";
import { linkStarredReferences } from "@/lib/storyboard/starred-references";
import { validMutationOrigin, readBoundedJson } from "@/lib/api/request";
import { ensureStudioSchema } from "@/lib/db";
import { normalizeProject } from "@/lib/storyboard/project-normalization";
import { newProject, templates } from "@/lib/storyboard/templates";

function reply(value: unknown, status = 200) {
  return Response.json(value, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  try {
    const pool = await ensureStudioSchema();
    const result = await pool.query(`
      SELECT p.id, p.name, p.folder_id AS "folderId", p.updated_at AS "updatedAt",
        jsonb_array_length(p.sequence) AS "shotCount",
        EXISTS (
          SELECT 1 FROM jsonb_array_elements(p.nodes) AS shot(node)
          WHERE p.sequence ? (shot.node->>'id')
            AND (jsonb_array_length(p.sequence) > 1 OR shot.node->>'title' <> 'Opening shot'
              OR COALESCE(NULLIF(shot.node->>'prompt', ''), NULLIF(shot.node->>'media', ''),
                NULLIF(shot.node->>'approvedMedia', ''), NULLIF(shot.node->>'html', ''),
                NULLIF(shot.node->>'speechText', '')) IS NOT NULL)
        ) AS "hasShots",
        (
          SELECT COALESCE(NULLIF(shot.node->>'approvedMedia', ''), NULLIF(shot.node->>'compositionMedia', ''), NULLIF(shot.node->>'media', ''))
          FROM jsonb_array_elements(p.nodes) WITH ORDINALITY AS shot(node, position)
          WHERE COALESCE(shot.node->>'format', 'image') IN ('image', 'sketch')
            AND COALESCE(NULLIF(shot.node->>'approvedMedia', ''), NULLIF(shot.node->>'compositionMedia', ''), NULLIF(shot.node->>'media', '')) IS NOT NULL
          ORDER BY (shot.node->>'kind' = 'keyframe') DESC, shot.position
          LIMIT 1
        ) AS cover
      FROM studio_projects p
      ORDER BY p.updated_at DESC, p.id
    `);
    const folders = await pool.query('SELECT id, name, emoji, parent_id AS "parentId" FROM studio_folders ORDER BY name, id');
    return reply({ projects: result.rows, folders: folders.rows });
  } catch {
    return reply({ error: "Could not load projects. Check the PostgreSQL connection and retry." }, 503);
  }
}

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) {
    return reply({ error: "Invalid project request origin." }, 403);
  }

  let input: unknown;
  try { input = await readBoundedJson(request, 48 * 1024 * 1024); }
  catch (error) { return reply({ error: "Invalid project JSON or file exceeds the size limit." }, error instanceof RangeError ? 413 : 400); }
  if (!input || typeof input !== "object") return reply({ error: "Invalid project details." }, 400);
  const { name, template, customTemplateId, kind, emoji, imported, folderId = null } = input as Record<string, unknown>;
  const preset = templates.find((item) => item.id === template);
  if (typeof name !== "string" || !name.trim() || name.trim().length > 90 || (template != null && !preset) || (customTemplateId != null && typeof customTemplateId !== "string") || (folderId !== null && typeof folderId !== "string") || (kind != null && kind !== "folder")) {
    return reply({ error: "Enter a valid project name and template." }, 400);
  }

  try {
    const pool = await ensureStudioSchema();
    if (folderId !== null && !(await pool.query("SELECT 1 FROM studio_folders WHERE id = $1", [folderId])).rowCount) {
      return reply({ error: "Folder not found." }, 404);
    }
    if (kind === "folder") {
      const id = crypto.randomUUID();
      await pool.query(`
        WITH version AS (UPDATE studio_mcp_state SET snapshot_revision = snapshot_revision + 1 WHERE id = 1 RETURNING id)
        INSERT INTO studio_folders (id, name, parent_id, emoji) SELECT $1, $2, $3, $4 FROM version
      `, [id, name.trim(), folderId, folderEmoji(emoji)]);
      return reply({ id }, 201);
    }
    let project;
    try {
      if (typeof customTemplateId === "string" && customTemplateId.trim()) {
        const tmplRes = await pool.query<{ project_json: unknown }>(
          "SELECT project_json FROM studio_custom_templates WHERE id = $1",
          [customTemplateId.trim()],
        );
        if (!tmplRes.rows[0]) return reply({ error: "Custom template not found." }, 404);
        project = normalizeProject(tmplRes.rows[0].project_json);
        linkStarredReferences(project, project.nodes.map((node) => node.id));
      } else {
        project = imported === undefined ? newProject(name.trim(), preset?.id) : normalizeProject(imported);
      }
      project.name = name.trim();
      seedKeyframeLinks(project);
    } catch (error) {
      return reply({ error: error instanceof Error ? error.message : "Choose a valid Frameby storyboard JSON file." }, 400);
    }
    await pool.query(
      `WITH version AS (
         UPDATE studio_mcp_state SET snapshot_revision = snapshot_revision + 1 WHERE id = 1 RETURNING id
       )
       INSERT INTO studio_projects (id, name, plot, nodes, sequence, edges, groups, timeline_group_id, music_track, beat_markers, custom_skills, sort_order, folder_id)
       SELECT $1, $2, $3::jsonb, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $9, $10::jsonb, $11::jsonb, $12::jsonb, COALESCE((SELECT MAX(sort_order) + 1 FROM studio_projects), 0), $8 FROM version`,
      [
        project.id,
        project.name,
        JSON.stringify(project.plot ?? {}),
        JSON.stringify(project.nodes),
        JSON.stringify(project.sequence),
        JSON.stringify(project.edges),
        JSON.stringify(project.groups ?? []),
        folderId,
        project.timelineGroupId ?? "",
        project.musicTrack ? JSON.stringify(project.musicTrack) : null,
        JSON.stringify(project.beatMarkers ?? []),
        JSON.stringify(project.customSkills ?? []),
      ],
    );
    return reply({ id: project.id }, 201);
  } catch {
    return reply({ error: "Could not save the project. Check the PostgreSQL connection and retry." }, 503);
  }
}

const folderEmoji = (value: unknown) => typeof value === "string" && /^\p{Extended_Pictographic}\uFE0F?$/u.test(value) ? value : null;

async function mutate(request: Request) {
  if (!validMutationOrigin(request)) return reply({ error: "Invalid project request origin." }, 403);
  const input = await request.json().catch(() => null);
  const { id, kind, action = "move", name, emoji, folderId } = input ?? {};
  const validName = typeof name === "string" && Boolean(name.trim()) && name.trim().length <= 90;
  if (typeof id !== "string" || !["rename", "move", "duplicate", "delete"].includes(action)
    || (kind != null && kind !== "folder") || (action === "rename" && !validName)
    || (action === "move" && folderId !== null && typeof folderId !== "string")
    || (kind === "folder" && action === "duplicate")) return reply({ error: "Invalid workspace action." }, 400);

  const pool = await ensureStudioSchema().catch(() => null);
  if (!pool) return reply({ error: "Could not connect to the workspace." }, 503);
  const client = await pool.connect().catch(() => null);
  if (!client) return reply({ error: "Could not connect to the workspace." }, 503);
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM studio_mcp_state WHERE id = 1 FOR UPDATE");
    if (action === "move" && folderId !== null) {
      const destination = await client.query(`
        WITH RECURSIVE ancestors AS (
          SELECT id, parent_id FROM studio_folders WHERE id = $1
          UNION
          SELECT f.id, f.parent_id FROM studio_folders f JOIN ancestors a ON a.parent_id = f.id
        )
        SELECT 1 FROM ancestors HAVING COUNT(*) > 0 AND COUNT(*) FILTER (WHERE id = $2) = 0
      `, [folderId, kind === "folder" ? id : null]);
      if (!destination.rowCount) {
        await client.query("ROLLBACK");
        return reply({ error: "Choose an existing folder outside the folder being moved." }, 400);
      }
    }
    let changed;
    const copyId = crypto.randomUUID();
    if (kind === "folder") {
      if (action === "rename") {
        changed = await client.query("UPDATE studio_folders SET name = $2, emoji = $3 WHERE id = $1", [id, name.trim(), folderEmoji(emoji)]);
      } else if (action === "move") {
        changed = await client.query("UPDATE studio_folders SET parent_id = $2 WHERE id = $1", [id, folderId]);
      } else {
        await client.query("UPDATE studio_projects SET folder_id = (SELECT parent_id FROM studio_folders WHERE id = $1) WHERE folder_id = $1", [id]);
        await client.query("UPDATE studio_folders SET parent_id = (SELECT parent_id FROM studio_folders WHERE id = $1) WHERE parent_id = $1", [id]);
        changed = await client.query("DELETE FROM studio_folders WHERE id = $1", [id]);
      }
    } else if (action === "rename") {
      changed = await client.query("UPDATE studio_projects SET name = $2, updated_at = NOW() WHERE id = $1", [id, name.trim()]);
    } else if (action === "move") {
      changed = await client.query("UPDATE studio_projects SET folder_id = $2, updated_at = NOW() WHERE id = $1", [id, folderId]);
    } else if (action === "duplicate") {
      changed = await client.query(`
        INSERT INTO studio_projects (id, name, plot, nodes, sequence, edges, groups, timeline_group_id, sort_order, folder_id)
        SELECT $2, LEFT(name, 83) || ' (copy)', plot,
          COALESCE((SELECT jsonb_agg(node - 'job' - 'jobSeconds' - 'lastRunId' ORDER BY position)
                    FROM jsonb_array_elements(nodes) WITH ORDINALITY AS n(node, position)), '[]'::jsonb),
          sequence, edges, groups, timeline_group_id,
          (SELECT COALESCE(MAX(sort_order) + 1, 0) FROM studio_projects), folder_id
        FROM studio_projects WHERE id = $1
      `, [id, copyId]);
    } else {
      changed = await client.query("DELETE FROM studio_projects WHERE id = $1", [id]);
    }
    if (changed.rowCount) await client.query("UPDATE studio_mcp_state SET snapshot_revision = snapshot_revision + 1 WHERE id = 1");
    await client.query("COMMIT");
    return changed.rowCount ? reply({ id: action === "duplicate" ? copyId : id }) : reply({ error: "Project or folder not found." }, 404);
  } catch {
    await client.query("ROLLBACK").catch(() => {});
    return reply({ error: "Could not complete the workspace action." }, 503);
  } finally {
    client.release();
  }
}

export const PATCH = mutate;
export const DELETE = mutate;
