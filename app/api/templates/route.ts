import { randomUUID } from "node:crypto";
import { readBoundedJson, validMutationOrigin } from "@/lib/api/request";
import { ensureStudioSchema } from "@/lib/db";
import { ensureProjectGroups, groupMembers, projectGroups } from "@/lib/storyboard/keyframe-groups";
import { normalizeProject } from "@/lib/storyboard/project-normalization";
import type { StoryNode, StoryProject } from "@/lib/storyboard/types";

const headers = { "Cache-Control": "no-store" };

function stripForTemplate(
  rawProject: StoryProject,
  options: {
    groupId?: string | null;
    keepReferences?: boolean;
    keepPlot?: boolean;
    clearShotRenders?: boolean;
  },
): { project: StoryProject; cover: string | null } {
  const project = structuredClone(rawProject);
  ensureProjectGroups(project);
  const keepReferences = options.keepReferences !== false;
  const keepPlot = options.keepPlot !== false;
  const clearShotRenders = options.clearShotRenders !== false;

  if (!keepPlot) {
    project.plot = { background: "", theme: "", motifs: "" };
  }

  let nodes: StoryNode[] = project.nodes;
  if (options.groupId) {
    const members = groupMembers(project, options.groupId);
    const memberIds = new Set(members.map((n) => n.id));
    const refIds = keepReferences
      ? new Set(
          project.edges
            .filter((e) => memberIds.has(e.to))
            .map((e) => e.from)
            .filter((id) => project.nodes.some((n) => n.id === id && n.kind === "reference")),
        )
      : new Set<string>();
    nodes = project.nodes.filter((n) => memberIds.has(n.id) || refIds.has(n.id) || (keepReferences && n.kind === "reference" && n.starred === true));
    const allowedIds = new Set(nodes.map((n) => n.id));
    project.sequence = project.sequence.filter((id) => allowedIds.has(id));
    project.edges = project.edges.filter((e) => allowedIds.has(e.from) && allowedIds.has(e.to));
    project.groups = projectGroups(project).filter((g) => g.id === options.groupId);
    project.timelineGroupId = "";
  } else if (!keepReferences) {
    nodes = project.nodes.filter((n) => n.kind !== "reference");
    const allowedIds = new Set(nodes.map((n) => n.id));
    project.sequence = project.sequence.filter((id) => allowedIds.has(id));
    project.edges = project.edges.filter((e) => allowedIds.has(e.from) && allowedIds.has(e.to));
  }

  let cover: string | null = null;
  for (const n of nodes) {
    if (!cover) {
      const candidate = n.approvedMedia || n.compositionMedia || n.media;
      if (candidate && (n.format === "image" || n.format === "sketch")) cover = candidate;
    }
    n.job = null;
    n.jobSeconds = null;
    n.lastRunId = undefined;
    n.provenance = null;
    if (clearShotRenders && n.kind !== "reference") {
      n.media = "";
      n.approvedMedia = "";
      n.approvedMediaVersion = undefined;
      n.approvedImageEdits = undefined;
      n.approvedClip = "";
      n.approvedClipVersion = undefined;
      n.compositionMedia = "";
      n.imageEdits = undefined;
      n.previousMedia = "";
      n.audioMedia = "";
      n.audioDuration = null;
      n.sourceAssetVersions = undefined;
      n.reviewFlags = [];
      n.reviewedMedia = "";
    }
  }

  project.nodes = nodes;
  return { project: normalizeProject(project), cover };
}

export async function GET() {
  try {
    const pool = await ensureStudioSchema();
    const { rows } = await pool.query<{
      id: string;
      name: string;
      description: string;
      category: string;
      cover: string | null;
      project_json: StoryProject;
      created_at: Date | string;
      updated_at: Date | string;
    }>("SELECT id, name, description, category, cover, project_json, created_at, updated_at FROM studio_custom_templates ORDER BY updated_at DESC, id");
    return Response.json(
      {
        ok: true,
        templates: rows.map((row) => ({
          id: row.id,
          name: row.name,
          description: row.description,
          category: row.category,
          cover: row.cover,
          project: row.project_json,
          createdAt: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
          updatedAt: typeof row.updated_at === "string" ? row.updated_at : row.updated_at.toISOString(),
        })),
      },
      { headers },
    );
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not load custom templates." },
      { status: 500, headers },
    );
  }
}

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid template request origin." }, { status: 403, headers });
  }
  try {
    const body = (await readBoundedJson(request, 48 * 1024 * 1024)) as {
      projectId?: string;
      project?: StoryProject;
      groupId?: string | null;
      name?: string;
      description?: string;
      category?: string;
      keepReferences?: boolean;
      keepPlot?: boolean;
      clearShotRenders?: boolean;
    };
    const pool = await ensureStudioSchema();
    let sourceProject = body.project;
    if (!sourceProject && body.projectId) {
      const res = await pool.query<StoryProject & { timeline_group_id?: string; music_track?: StoryProject["musicTrack"]; beat_markers?: number[]; custom_skills?: StoryProject["customSkills"] }>(
        "SELECT id, name, plot, nodes, sequence, edges, groups, timeline_group_id, music_track, beat_markers, custom_skills FROM studio_projects WHERE id = $1",
        [body.projectId],
      );
      const row = res.rows[0];
      if (!row) return Response.json({ ok: false, error: "Project not found." }, { status: 404, headers });
      sourceProject = {
        id: row.id,
        name: row.name,
        plot: row.plot,
        nodes: row.nodes,
        sequence: row.sequence,
        edges: row.edges,
        groups: row.groups,
        timelineGroupId: row.timeline_group_id || "",
        ...(row.music_track ? { musicTrack: row.music_track } : {}),
        ...(row.beat_markers?.length ? { beatMarkers: row.beat_markers } : {}),
        ...(row.custom_skills?.length ? { customSkills: row.custom_skills } : {}),
      };
    }
    if (!sourceProject) {
      return Response.json({ ok: false, error: "Provide a project or projectId." }, { status: 400, headers });
    }
    const name = (body.name || sourceProject.name || "Custom template").trim().slice(0, 90);
    if (!name) return Response.json({ ok: false, error: "Enter a template name." }, { status: 400, headers });

    const { project: cleaned, cover } = stripForTemplate(sourceProject, {
      groupId: body.groupId,
      keepReferences: body.keepReferences,
      keepPlot: body.keepPlot,
      clearShotRenders: body.clearShotRenders,
    });
    cleaned.name = name;

    const id = `tmpl_${randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const description = (body.description || `${cleaned.sequence.length} shots · ${cleaned.nodes.filter((n) => n.kind === "reference").length} references`).trim().slice(0, 300);
    const category = (body.category || "My Template").trim().slice(0, 40) || "My Template";

    const { rows: [saved] } = await pool.query<{ created_at: Date | string; updated_at: Date | string }>(
      `INSERT INTO studio_custom_templates (id, name, description, category, cover, project_json)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       RETURNING created_at, updated_at`,
      [id, name, description, category, cover, JSON.stringify(cleaned)],
    );

    return Response.json(
      {
        ok: true,
        template: {
          id,
          name,
          description,
          category,
          cover,
          project: cleaned,
          createdAt: typeof saved.created_at === "string" ? saved.created_at : saved.created_at.toISOString(),
          updatedAt: typeof saved.updated_at === "string" ? saved.updated_at : saved.updated_at.toISOString(),
        },
      },
      { status: 201, headers },
    );
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not save custom template." },
      { status: 400, headers },
    );
  }
}

export async function DELETE(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid template request origin." }, { status: 403, headers });
  }
  try {
    const body = (await request.json().catch(() => null)) as { id?: string } | null;
    const id = body?.id?.trim() || new URL(request.url).searchParams.get("id")?.trim();
    if (!id) return Response.json({ ok: false, error: "Template id is required." }, { status: 400, headers });
    const pool = await ensureStudioSchema();
    const res = await pool.query("DELETE FROM studio_custom_templates WHERE id = $1", [id]);
    if (!res.rowCount) return Response.json({ ok: false, error: "Template not found." }, { status: 404, headers });
    return Response.json({ ok: true, id }, { headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Could not delete custom template." },
      { status: 500, headers },
    );
  }
}
