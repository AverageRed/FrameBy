import { randomUUID } from "node:crypto";
import { readBoundedJson, validMutationOrigin } from "@/lib/api/request";
import { reviewMediaUrls } from "@/lib/api/review-media";
import { ensureStudioSchema } from "@/lib/db";
import { ensureProjectGroups, groupFrames, orderedFrames, projectGroups } from "@/lib/storyboard/keyframe-groups";
import { publishProjectEvent } from "@/lib/storyboard/realtime-bus";
import { resolveNodeStill } from "@/lib/storyboard/render-planner";
import type { ReviewComment, ReviewCommentStatus, StoryProject } from "@/lib/storyboard/types";

const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

async function loadActiveShare(token: string) {
  if (!/^rev_[a-f0-9]{24}$/.test(token)) return null;
  const pool = await ensureStudioSchema();
  const res = await pool.query<{
    token: string;
    project_id: string;
    group_id: string | null;
    label: string;
    created_at: Date | string;
    revoked_at: Date | string | null;
  }>("SELECT token, project_id, group_id, label, created_at, revoked_at FROM studio_review_shares WHERE token = $1", [token]);
  const share = res.rows[0];
  if (!share || share.revoked_at) return null;
  return share;
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> },
) {
  try {
    const { token } = await context.params;
    const share = await loadActiveShare(token);
    if (!share) {
      return Response.json({ ok: false, error: "Review link not found or has been revoked." }, { status: 404, headers });
    }
    const pool = await ensureStudioSchema();
    const [projRes, commentsRes] = await Promise.all([
      pool.query<StoryProject & { music_track?: StoryProject["musicTrack"] }>(
        "SELECT id, name, plot, nodes, sequence, edges, groups, music_track FROM studio_projects WHERE id = $1",
        [share.project_id],
      ),
      pool.query<{
        id: string;
        share_token: string;
        project_id: string;
        node_id: string;
        author_name: string;
        body: string;
        pin_x: number | null;
        pin_y: number | null;
        status: ReviewCommentStatus;
        resolved: boolean;
        created_at: Date | string;
      }>("SELECT id, share_token, project_id, node_id, author_name, body, pin_x, pin_y, status, resolved, created_at FROM studio_review_comments WHERE share_token = $1 ORDER BY created_at ASC", [token]),
    ]);
    const row = projRes.rows[0];
    if (!row) {
      return Response.json({ ok: false, error: "Project not found." }, { status: 404, headers });
    }
    const project: StoryProject = {
      id: row.id,
      name: row.name,
      plot: row.plot,
      nodes: row.nodes ?? [],
      sequence: row.sequence ?? [],
      edges: row.edges ?? [],
      groups: row.groups ?? [],
      ...(row.music_track ? { musicTrack: row.music_track } : {}),
    };
    ensureProjectGroups(project);
    const group = share.group_id ? projectGroups(project).find((g) => g.id === share.group_id) : undefined;
    const frames = share.group_id ? groupFrames(project, share.group_id) : orderedFrames(project);
    const allowedNodeIds = new Set(frames.map((f) => f.id));

    const shots = frames.map((frame, index) => {
      const still = resolveNodeStill(frame).url;
      const isVideo = frame.format === "video" && frame.media && !frame.media.startsWith("data:image/");
      return {
        id: frame.id,
        number: String(index + 1).padStart(2, "0"),
        title: frame.title,
        camera: frame.camera,
        cameraMove: frame.cameraMove || "Static",
        transition: frame.transition || { kind: "cut", duration: 0 },
        ratio: frame.ratio,
        seconds: frame.seconds,
        prompt: frame.prompt,
        speechText: frame.speechText,
        image: reviewMediaUrls(still, token),
        video: isVideo ? reviewMediaUrls(frame.approvedClip || frame.media, token) : "",
        html: frame.format === "html" ? reviewMediaUrls(frame.html, token) : "",
        audio: reviewMediaUrls(frame.audioMedia || "", token),
      };
    });

    const comments: ReviewComment[] = commentsRes.rows
      .filter((c) => allowedNodeIds.has(c.node_id))
      .map((c) => ({
        id: c.id,
        shareToken: c.share_token,
        projectId: c.project_id,
        nodeId: c.node_id,
        authorName: c.author_name,
        body: c.body,
        pinX: c.pin_x,
        pinY: c.pin_y,
        status: c.status,
        resolved: Boolean(c.resolved),
        createdAt: typeof c.created_at === "string" ? c.created_at : c.created_at.toISOString(),
      }));

    const musicTrack = group?.musicTrack ?? project.musicTrack;
    return Response.json(
      {
        ok: true,
        share: {
          token: share.token,
          label: share.label,
          groupId: share.group_id,
          groupName: group?.name ?? null,
          projectId: project.id,
          projectName: project.name,
          theme: project.plot?.theme || "",
          musicTrack: musicTrack ? { ...musicTrack, media: reviewMediaUrls(musicTrack.media, token) } : null,
        },
        shots,
        comments,
      },
      { headers },
    );
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load client review." },
      { status: 500, headers },
    );
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
) {
  if (!validMutationOrigin(request)) return Response.json({ ok: false, error: "Invalid comment origin." }, { status: 403, headers });
  try {
    const { token } = await context.params;
    const share = await loadActiveShare(token);
    if (!share) {
      return Response.json({ ok: false, error: "Review link not found or has been revoked." }, { status: 404, headers });
    }
    const body = (await readBoundedJson(request, 8 * 1024).catch(() => null)) as {
      nodeId?: string;
      authorName?: string;
      body?: string;
      pinX?: number | null;
      pinY?: number | null;
      status?: ReviewCommentStatus;
    } | null;
    const nodeId = typeof body?.nodeId === "string" ? body.nodeId.trim() : "";
    const text = typeof body?.body === "string" ? body.body.trim().slice(0, 1500) : "";
    const status: ReviewCommentStatus =
      body?.status === "approved" || body?.status === "changes_requested" ? body.status : "comment";
    if (!nodeId || (!text && status === "comment")) {
      return Response.json({ ok: false, error: "Shot ID and comment text are required." }, { status: 400, headers });
    }
    const authorName = (typeof body?.authorName === "string" && body.authorName.trim().slice(0, 60)) || "Client reviewer";
    const finalBody = text || (status === "approved" ? "Approved this shot." : "Requested changes on this shot.");
    const pinX = typeof body?.pinX === "number" && Number.isFinite(body.pinX) ? Math.max(0, Math.min(1, body.pinX)) : null;
    const pinY = typeof body?.pinY === "number" && Number.isFinite(body.pinY) ? Math.max(0, Math.min(1, body.pinY)) : null;

    const id = `rc_${randomUUID().replace(/-/g, "").slice(0, 14)}`;
    const pool = await ensureStudioSchema();
    const client = await pool.connect();
    let savedAt: Date | string;
    try {
      await client.query("BEGIN");
      const locked = await client.query("SELECT 1 FROM studio_review_shares WHERE token = $1 AND revoked_at IS NULL FOR UPDATE", [token]);
      const { rows: [project] } = await client.query<StoryProject>(
        "SELECT id, name, plot, nodes, sequence, edges, groups FROM studio_projects WHERE id = $1", [share.project_id],
      );
      if (!locked.rowCount || !project) {
        await client.query("ROLLBACK");
        return Response.json({ ok: false, error: "Review link not found or has been revoked." }, { status: 404, headers });
      }
      ensureProjectGroups(project);
      const frames = share.group_id ? groupFrames(project, share.group_id) : orderedFrames(project);
      if (!frames.some((frame) => frame.id === nodeId)) {
        await client.query("ROLLBACK");
        return Response.json({ ok: false, error: "Shot is outside this review." }, { status: 404, headers });
      }
      const recent = await client.query("SELECT 1 FROM studio_review_comments WHERE share_token = $1 AND created_at > NOW() - INTERVAL '1 minute' LIMIT 12", [token]);
      if (recent.rowCount === 12) {
        await client.query("ROLLBACK");
        return Response.json({ ok: false, error: "Too many comments. Try again in a minute." }, { status: 429, headers: { ...headers, "Retry-After": "60" } });
      }
      const { rows: [saved] } = await client.query<{ created_at: Date | string }>(
        `INSERT INTO studio_review_comments (id, share_token, project_id, node_id, author_name, body, pin_x, pin_y, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING created_at`,
        [id, token, share.project_id, nodeId, authorName, finalBody, pinX, pinY, status],
      );
      await client.query("COMMIT");
      savedAt = saved.created_at;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }

    const comment: ReviewComment = {
      id,
      shareToken: token,
      projectId: share.project_id,
      nodeId,
      authorName,
      body: finalBody,
      pinX,
      pinY,
      status,
      resolved: false,
      createdAt: typeof savedAt === "string" ? savedAt : savedAt.toISOString(),
    };
    publishProjectEvent({
      type: "review_comment",
      projectId: share.project_id,
      source: "review",
      nodeIds: [nodeId],
      actor: authorName,
    });
    return Response.json({ ok: true, comment }, { status: 201, headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to save comment." },
      { status: 500, headers },
    );
  }
}
