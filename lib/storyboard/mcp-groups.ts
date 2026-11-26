import { z } from "zod";
import { ensureStudioSchema } from "@/lib/db";
import { addKeyframeGroup, ensureProjectGroups, groupFrames, placeKeyframe, projectGroups, removeKeyframeGroup } from "./keyframe-groups";
import type { StoryProject } from "./types";

const id = z.string().min(1).max(200);
const groupName = z.string().trim().min(1).max(60);
const accent = z.string().regex(/^#[0-9a-f]{6}$/i);
const projectColumns = 'id, name, plot, nodes, sequence, edges, groups, timeline_group_id AS "timelineGroupId", updated_at::text AS revision';

export const editGroupInput = z.object({
  projectId: id,
  revision: z.string().min(1).max(100),
  edit: z.discriminatedUnion("operation", [
    z.object({ operation: z.literal("create"), name: groupName, accent: accent.optional() }),
    z.object({ operation: z.literal("update"), groupId: id, name: groupName.optional(), accent: accent.optional() }),
    z.object({
      operation: z.literal("place_shot"), nodeId: id, groupId: id,
      position: z.number().int().nonnegative().optional().describe("Zero-based position in the destination group. Omit to append."),
    }),
    z.object({ operation: z.literal("remove"), groupId: id, destinationGroupId: id }),
  ]),
});

type GroupProject = StoryProject & { revision: string };

export async function getGroupRenderScope(projectId: string, groupId: string) {
  const pool = await ensureStudioSchema();
  const { rows: [project] } = await pool.query<GroupProject>(
    `SELECT ${projectColumns} FROM studio_projects WHERE id = $1`, [projectId],
  );
  if (!project) throw new Error("Project not found.");
  ensureProjectGroups(project);
  const group = projectGroups(project).find((item) => item.id === groupId);
  if (!group) throw new Error("Keyframe group not found.");
  const shots = groupFrames(project, groupId);
  return {
    groupId,
    name: group.name,
    revision: project.revision,
    shotCount: shots.length,
    seconds: Number(shots.reduce((sum, shot) => sum + shot.seconds, 0).toFixed(2)),
    shots: shots.map(({ id, title, format, seconds }) => ({ id, title, format, seconds })),
  };
}

export async function editKeyframeGroup({ projectId, revision, edit }: z.infer<typeof editGroupInput>) {
  const pool = await ensureStudioSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT revision FROM studio_mcp_state WHERE id = 1 FOR UPDATE");
    const { rows: [project] } = await client.query<GroupProject>(
      `SELECT ${projectColumns} FROM studio_projects WHERE id = $1 FOR UPDATE`, [projectId],
    );
    if (!project) throw new Error("Project not found.");
    if (project.revision !== revision) throw new Error("The project changed. Read get_storyboard again before saving.");
    ensureProjectGroups(project);
    let groupId = edit.operation === "create" ? "" : edit.groupId;
    switch (edit.operation) {
      case "create":
        groupId = addKeyframeGroup(project, edit.name, edit.accent).id;
        break;
      case "update": {
        const group = projectGroups(project).find((item) => item.id === edit.groupId);
        if (!group) throw new Error("Keyframe group not found.");
        group.name = edit.name ?? group.name;
        group.accent = edit.accent ?? group.accent;
        break;
      }
      case "place_shot":
        placeKeyframe(project, edit.nodeId, edit.groupId, edit.position);
        break;
      case "remove":
        removeKeyframeGroup(project, edit.groupId, edit.destinationGroupId);
        break;
    }

    const { rows: [saved] } = await client.query<{ revision: string }>(
      `UPDATE studio_projects
       SET nodes = $2::jsonb, sequence = $3::jsonb, groups = $4::jsonb, timeline_group_id = $5, updated_at = clock_timestamp()
       WHERE id = $1 RETURNING updated_at::text AS revision`,
      [projectId, JSON.stringify(project.nodes), JSON.stringify(project.sequence), JSON.stringify(project.groups), project.timelineGroupId ?? ""],
    );
    await client.query("UPDATE studio_mcp_state SET revision = revision + 1 WHERE id = 1");
    await client.query("COMMIT");
    return { projectId, groupId, revision: saved.revision };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
