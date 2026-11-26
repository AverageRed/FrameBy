import { linkStarredReferences } from "./starred-references";
import { imageEditsForStill } from "./image-edits";
import { z } from "zod";
import type { PoolClient } from "pg";
import { ensureStudioSchema } from "@/lib/db";
import { edgeRoles, ratios, referenceRoles, videoModes } from "./guidance";
import { computeMediaVersion, resolveNodeStill } from "./render-planner";
import { estimateWavDurationSeconds, parseDataUrl, persistMediaAsset } from "./media-store";
import { publishProjectEvent } from "./realtime-bus";
import { makeNode } from "./sample";
import type { StoryNode, StoryProject } from "./types";

export const nodeTarget = {
  projectId: z.string().min(1).max(200),
  nodeId: z.string().min(1).max(200),
};

export const writeTarget = {
  ...nodeTarget,
  revision: z.string().min(1).max(100).describe("Project revision returned by get_storyboard."),
};

const httpsUrl = z.url({ protocol: /^https$/ }).max(8192).refine((value) => {
  const url = URL.parse(value);
  return url !== null && !url.username && !url.password;
}, "Use a direct HTTPS URL without credentials.");

export const mediaKinds = ["image", "video", "speech"] as const;
export type MediaKind = (typeof mediaKinds)[number];
type Output = { kind: MediaKind; source: string } | { kind: "html"; html: string; mode: "motion" | "static" };

export const editShotInput = z.object({
  ...writeTarget,
  variant: z.boolean().optional().describe("Create an alternate under the target shot. Leave false to update the target."),
  title: z.string().trim().min(1).max(90).optional(),
  prompt: z.string().max(32000).optional(),
  camera: z.string().max(200).optional(),
  ratio: z.enum(ratios).optional(),
  seconds: z.number().positive().max(600).optional(),
  speechText: z.string().max(32000).optional(),
  speechVoice: z.string().trim().min(1).max(80).optional(),
  videoMode: z.enum(videoModes).optional(),
  referenceRole: z.enum(referenceRoles).optional(),
  skills: z.array(z.string().min(1).max(60)).max(32).optional(),
  output: z.discriminatedUnion("kind", [
    z.object({ kind: z.enum(mediaKinds), url: httpsUrl }),
    z.object({ kind: z.literal("html"), html: z.string().min(1).max(250000), mode: z.enum(["motion", "static"]) }),
  ]).optional(),
});

export const uploadTarget = z.object({ ...writeTarget, kind: z.enum(mediaKinds) });

export const mimeTypes: Record<MediaKind, Set<string>> = {
  image: new Set(["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"]),
  video: new Set(["video/mp4", "video/webm", "video/ogg", "video/quicktime", "video/x-m4v"]),
  speech: new Set(["audio/wav", "audio/mpeg", "audio/mp3", "audio/ogg", "audio/webm", "audio/mp4", "audio/aac", "audio/x-wav"]),
};

export const maxMediaBytes = 16 * 1024 * 1024;

export async function readMediaUpload(request: Request, kind: MediaKind) {
  const mime = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() ?? "";
  if (!mimeTypes[kind].has(mime)) return { error: "Unsupported media Content-Type.", status: 415 } as const;
  if (Number(request.headers.get("content-length")) > maxMediaBytes) {
    return { error: "Upload exceeds 16 MiB. Use a direct HTTPS URL for larger media.", status: 413 } as const;
  }
  const reader = request.body?.getReader();
  if (!reader) return { error: "Missing media upload.", status: 400 } as const;
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > maxMediaBytes) {
      await reader.cancel();
      return { error: "Upload exceeds 16 MiB. Use a direct HTTPS URL for larger media.", status: 413 } as const;
    }
    chunks.push(value);
  }
  if (!bytes) return { error: "Missing media upload.", status: 400 } as const;
  return { source: `data:${mime};base64,${Buffer.concat(chunks, bytes).toString("base64")}` };
}

type ShotEdits = Partial<Pick<StoryNode, "title" | "prompt" | "camera" | "ratio" | "seconds" | "speechText" | "speechVoice" | "videoMode" | "referenceRole" | "skills">>;
type WriteTarget = z.infer<typeof uploadTarget>;
type SavedProject = StoryProject & { revision: string };

async function mutateAgentShot(
  { projectId, nodeId, revision }: Omit<WriteTarget, "kind">,
  change: (target: StoryNode, project: SavedProject, client: PoolClient) => Promise<{ shot: StoryNode } | { error: string }>,
) {
  const pool = await ensureStudioSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Use the same lock as the editor's workspace save.
    await client.query("SELECT revision FROM studio_mcp_state WHERE id = 1 FOR UPDATE");
    const { rows: [project] } = await client.query<SavedProject>(
      "SELECT id, nodes, edges, updated_at::text AS revision FROM studio_projects WHERE id = $1 FOR UPDATE",
      [projectId],
    );
    const target = project?.nodes.find((node) => node.id === nodeId);
    if (!target || project.revision !== revision) {
      await client.query("ROLLBACK");
      return !target
        ? { error: "Project or shot not found.", status: 404 } as const
        : { error: "The project changed. Read get_storyboard again before saving.", status: 409 } as const;
    }

    const changed = await change(target, project, client);
    if ("error" in changed) {
      await client.query("ROLLBACK");
      return { error: changed.error, status: 400 } as const;
    }
    const { rows: [saved] } = await client.query<{ revision: string }>(
      `UPDATE studio_projects SET nodes = $2::jsonb, edges = $3::jsonb, updated_at = clock_timestamp()
       WHERE id = $1 RETURNING updated_at::text AS revision`,
      [projectId, JSON.stringify(project.nodes), JSON.stringify(project.edges)],
    );
    const { rows: [mcpRow] } = await client.query<{ revision: string }>(
      "UPDATE studio_mcp_state SET revision = revision + 1 WHERE id = 1 RETURNING revision::text AS revision",
    );
    await client.query("COMMIT");
    const isVariant = changed.shot.kind === "variant" && changed.shot.provenance?.kind === "agent_supplied";
    publishProjectEvent({
      type: isVariant ? "agent_take" : "project_updated",
      projectId,
      source: "mcp",
      revision: saved.revision,
      mcpRevision: mcpRow?.revision,
      nodeIds: [changed.shot.id],
      newTakes: isVariant ? 1 : 0,
      actor: changed.shot.provenance?.actor || "mcp-agent",
    });
    return { projectId, nodeId: changed.shot.id, revision: saved.revision };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}


export async function saveAgentShot(
  target: Omit<WriteTarget, "kind">,
  edits: ShotEdits,
  output?: Output,
  variant = false,
) {
  if (!variant && !output && !Object.values(edits).some((value) => value !== undefined)) {
    return { error: "Provide shot edits or a generated output.", status: 400 } as const;
  }
  const result = await mutateAgentShot(target, async (source, project, client) => {
    let shot = source;
    if (variant) {
      const x = source.x + 12;
      let y = source.y + 245;
      while (project.nodes.some((node) => Math.abs(node.x - x) < 220 && Math.abs(node.y - y) < 205)) y += 215;
      shot = makeNode({
        kind: "variant",
        parent: target.nodeId,
        groupId: source.groupId,
        title: (source.title + " · Variant").slice(0, 90),
        format: source.format,
        htmlMode: source.htmlMode,
        prompt: source.prompt,
        camera: source.camera,
        ratio: source.ratio,
        seconds: source.seconds,
        speechText: source.speechText,
        speechVoice: source.speechVoice,
        videoMode: source.videoMode,
        skills: source.skills,
        provenance: {
          kind: "agent_supplied",
          actor: "mcp-agent",
          tool: "save_shot",
          declaredAt: new Date().toISOString(),
          verified: false,
        },
        x,
        y,
      });
      const references = project.edges.filter((edge) => edge.to === target.nodeId && edge.role !== "Parent frame" && !edge.autoKeyframe);
      project.edges.push(
        { from: target.nodeId, to: shot.id, role: "Parent frame" },
        ...references.map((edge) => ({ ...edge, to: shot.id })),
      );
      project.nodes.push(shot);
      linkStarredReferences(project, [shot.id]);
    }

    Object.assign(shot, edits);
    if (output?.kind === "html") {
      Object.assign(shot, { format: "html", html: output.html, htmlMode: output.mode, htmlView: "source" });
    } else if (output?.kind === "speech") {
      const parsed = output.source.startsWith("data:") ? parseDataUrl(output.source) : null;
      shot.audioMedia = parsed ? (await persistMediaAsset(output.source, { client })).url : output.source;
      shot.audioDuration = parsed ? estimateWavDurationSeconds(parsed.buffer) : null;
    } else if (output) {
      Object.assign(shot, {
        format: output.kind,
        media: output.source.startsWith("data:") ? (await persistMediaAsset(output.source, { client })).url : output.source,
        previousMedia: shot.media,
        compositionMedia: "",
        imageEdits: undefined,
        reviewedMedia: "",
        reviewFlags: [],
        job: null,
        jobSeconds: null,
      });
    }

    return { shot };
  });
  return "error" in result ? result : { ...result, variant };
}

export const referenceEdits = z.discriminatedUnion("action", [
  z.object({ action: z.literal("link"), sourceNodeId: nodeTarget.nodeId, role: z.enum(edgeRoles).optional(),
    policy: z.enum(["required", "preferred", "context"]).optional(), selectedView: z.string().max(70).optional() }),
  z.object({ action: z.literal("unlink"), sourceNodeId: nodeTarget.nodeId }),
  z.object({ action: z.literal("approve_still"), selectedView: z.string().max(70).optional() }),
  z.object({ action: z.literal("clear_approval") }),
]);

export function editAgentReference(target: Omit<WriteTarget, "kind">, edit: z.infer<typeof referenceEdits>) {
  return mutateAgentShot(target, async (shot, project) => {
    if (edit.action === "approve_still") {
      const media = resolveNodeStill(shot, false, edit.selectedView).url;
      if (!media) return { error: "This node has no still to approve." };
      shot.approvedImageEdits = imageEditsForStill(shot, media);
      shot.approvedMedia = media;
      shot.approvedMediaVersion = computeMediaVersion(media);
    } else if (edit.action === "clear_approval") {
      shot.approvedMedia = "";
      delete shot.approvedMediaVersion;
      delete shot.approvedImageEdits;
    } else {
      const source = project.nodes.find((node) => node.id === edit.sourceNodeId);
      if (!source || source.id === shot.id) return { error: "Choose another existing node as the reference." };
      const index = project.edges.findIndex((edge) => edge.from === source.id && edge.to === shot.id);
      const current = project.edges[index];
      if (edit.action === "unlink") {
        if (!current) return { error: "Reference link not found." };
        project.edges.splice(index, 1);
        if (shot.parent === source.id) {
          shot.parent = "";
          if (shot.kind === "variant") shot.kind = "reference";
        }
      } else {
        if (edit.selectedView && !source.assetViews?.some((view) => view.label === edit.selectedView)) {
          return { error: "This reference does not have the selected view." };
        }
        const edge = {
          ...current, from: source.id, to: shot.id, role: edit.role ?? current?.role ?? source.referenceRole ?? "Reference",
          policy: edit.policy ?? current?.policy, selectedView: edit.selectedView === undefined ? current?.selectedView : edit.selectedView || undefined,
        };
        if (current) project.edges[index] = edge;
        else project.edges.push(edge);
      }
    }
    return { shot };
  });
}
