import { randomBytes } from "node:crypto";
import { validMutationOrigin } from "@/lib/api/request";
import { ensureStudioSchema } from "@/lib/db";
import { publishProjectEvent } from "@/lib/storyboard/realtime-bus";
import type { ReviewComment, ReviewShare } from "@/lib/storyboard/types";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId")?.trim();
    if (!projectId) {
      return Response.json({ ok: false, error: "projectId is required." }, { status: 400, headers });
    }
    const pool = await ensureStudioSchema();
    const [sharesRes, commentsRes] = await Promise.all([
      pool.query<{
        token: string;
        project_id: string;
        group_id: string | null;
        label: string;
        created_at: Date | string;
        revoked_at: Date | string | null;
      }>("SELECT token, project_id, group_id, label, created_at, revoked_at FROM studio_review_shares WHERE project_id = $1 ORDER BY created_at DESC", [projectId]),
      pool.query<{
        id: string;
        share_token: string;
        project_id: string;
        node_id: string;
        author_name: string;
        body: string;
        pin_x: number | null;
        pin_y: number | null;
        status: ReviewComment["status"];
        resolved: boolean;
        created_at: Date | string;
      }>("SELECT id, share_token, project_id, node_id, author_name, body, pin_x, pin_y, status, resolved, created_at FROM studio_review_comments WHERE project_id = $1 ORDER BY created_at ASC", [projectId]),
    ]);

    const comments: ReviewComment[] = commentsRes.rows.map((r) => ({
      id: r.id,
      shareToken: r.share_token,
      projectId: r.project_id,
      nodeId: r.node_id,
      authorName: r.author_name,
      body: r.body,
      pinX: r.pin_x,
      pinY: r.pin_y,
      status: r.status,
      resolved: Boolean(r.resolved),
      createdAt: typeof r.created_at === "string" ? r.created_at : r.created_at.toISOString(),
    }));

    const shares: ReviewShare[] = sharesRes.rows.map((s) => ({
      token: s.token,
      projectId: s.project_id,
      groupId: s.group_id,
      label: s.label,
      createdAt: typeof s.created_at === "string" ? s.created_at : s.created_at.toISOString(),
      revokedAt: s.revoked_at ? (typeof s.revoked_at === "string" ? s.revoked_at : s.revoked_at.toISOString()) : null,
      unresolvedCount: comments.filter((c) => c.shareToken === s.token && !c.resolved).length,
    }));

    return Response.json({ ok: true, shares, comments }, { headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to load review shares." },
      { status: 500, headers },
    );
  }
}

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid review request origin." }, { status: 403, headers });
  }
  try {
    const body = (await request.json().catch(() => null)) as {
      projectId?: string;
      groupId?: string | null;
      label?: string;
    } | null;
    const projectId = body?.projectId?.trim();
    if (!projectId) {
      return Response.json({ ok: false, error: "projectId is required." }, { status: 400, headers });
    }
    const pool = await ensureStudioSchema();
    const exists = await pool.query("SELECT 1 FROM studio_projects WHERE id = $1", [projectId]);
    if (!exists.rowCount) {
      return Response.json({ ok: false, error: "Project not found." }, { status: 404, headers });
    }
    const token = `rev_${randomBytes(12).toString("hex")}`;
    const label = (body?.label || "Client review").trim().slice(0, 80) || "Client review";
    const groupId = body?.groupId?.trim() || null;

    const { rows: [saved] } = await pool.query<{ created_at: Date | string }>(
      `INSERT INTO studio_review_shares (token, project_id, group_id, label)
       VALUES ($1, $2, $3, $4)
       RETURNING created_at`,
      [token, projectId, groupId, label],
    );

    const share: ReviewShare = {
      token,
      projectId,
      groupId,
      label,
      createdAt: typeof saved.created_at === "string" ? saved.created_at : saved.created_at.toISOString(),
      revokedAt: null,
      unresolvedCount: 0,
    };
    return Response.json({ ok: true, share, url: `/review/${token}` }, { status: 201, headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to create review link." },
      { status: 500, headers },
    );
  }
}

export async function PATCH(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid review request origin." }, { status: 403, headers });
  }
  try {
    const body = (await request.json().catch(() => null)) as {
      action?: "revoke" | "resolve_comment" | "unresolve_comment";
      token?: string;
      commentId?: string;
    } | null;
    const pool = await ensureStudioSchema();
    if (body?.action === "revoke" && body.token) {
      const res = await pool.query(
        "UPDATE studio_review_shares SET revoked_at = NOW() WHERE token = $1 AND revoked_at IS NULL RETURNING project_id",
        [body.token],
      );
      if (!res.rowCount) return Response.json({ ok: false, error: "Share link not found or already revoked." }, { status: 404, headers });
      return Response.json({ ok: true, token: body.token, revoked: true }, { headers });
    }
    if ((body?.action === "resolve_comment" || body?.action === "unresolve_comment") && body.commentId) {
      const resolved = body.action === "resolve_comment";
      const res = await pool.query<{ project_id: string; node_id: string }>(
        "UPDATE studio_review_comments SET resolved = $2 WHERE id = $1 RETURNING project_id, node_id",
        [body.commentId, resolved],
      );
      if (!res.rowCount) return Response.json({ ok: false, error: "Comment not found." }, { status: 404, headers });
      publishProjectEvent({
        type: "review_comment",
        projectId: res.rows[0].project_id,
        source: "review",
        nodeIds: [res.rows[0].node_id],
      });
      return Response.json({ ok: true, commentId: body.commentId, resolved }, { headers });
    }
    return Response.json({ ok: false, error: "Unsupported review action." }, { status: 400, headers });
  } catch (error) {
    return Response.json(
      { ok: false, error: error instanceof Error ? error.message : "Failed to update review state." },
      { status: 500, headers },
    );
  }
}
