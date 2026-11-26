import { validMutationOrigin } from "@/lib/api/request";
import { ensureStudioSchema } from "@/lib/db";
import {
  getPresenceSnapshot,
  removePresence,
  subscribeProjectEvents,
  updatePresence,
  type ProjectSyncEvent,
} from "@/lib/storyboard/realtime-bus";
import type { StoryProject } from "@/lib/storyboard/types";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId")?.trim();
  if (!projectId) {
    return Response.json({ ok: false, error: "projectId is required." }, { status: 400 });
  }

  // Snapshot / sync poll mode when ?mode=sync
  if (url.searchParams.get("mode") === "sync") {
    try {
      const pool = await ensureStudioSchema();
      const [projRes, mcpRes] = await Promise.all([
        pool.query<StoryProject & { revision: string; timeline_group_id?: string; music_track?: StoryProject["musicTrack"]; beat_markers?: number[]; custom_skills?: StoryProject["customSkills"] }>(
          "SELECT id, name, plot, nodes, sequence, edges, groups, timeline_group_id, music_track, beat_markers, custom_skills, updated_at::text AS revision FROM studio_projects WHERE id = $1",
          [projectId],
        ),
        pool.query<{ mcpRevision: string; snapshotRevision: string }>(
          'SELECT revision::text AS "mcpRevision", snapshot_revision::text AS "snapshotRevision" FROM studio_mcp_state WHERE id = 1',
        ),
      ]);
      const row = projRes.rows[0];
      const presence = getPresenceSnapshot(projectId);
      const project = row
        ? {
            id: row.id,
            name: row.name,
            plot: row.plot ?? undefined,
            nodes: row.nodes ?? [],
            sequence: row.sequence ?? [],
            edges: row.edges ?? [],
            groups: row.groups ?? [],
            timelineGroupId: row.timeline_group_id ?? "",
            ...(row.music_track ? { musicTrack: row.music_track } : {}),
            ...(row.beat_markers?.length ? { beatMarkers: row.beat_markers } : {}),
            ...(row.custom_skills?.length ? { customSkills: row.custom_skills } : {}),
          }
        : null;
      return Response.json(
        {
          ok: true,
          project,
          projectRevision: row?.revision ?? "",
          mcpRevision: mcpRes.rows[0]?.mcpRevision ?? "0",
          snapshotRevision: mcpRes.rows[0]?.snapshotRevision ?? "0",
          ...presence,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    } catch (error) {
      return Response.json(
        { ok: false, error: error instanceof Error ? error.message : "Sync failed." },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  // Live SSE stream for multiplayer presence, soft locks, and instant MCP/collaborator updates
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: string, data: unknown) => {
        try {
          controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
        } catch {
          // Stream closed
        }
      };
      const snapshot = getPresenceSnapshot(projectId);
      send("presence", { type: "presence", projectId, ...snapshot, timestamp: new Date().toISOString() });

      const unsubscribe = subscribeProjectEvents(projectId, (ev: ProjectSyncEvent) => {
        send(ev.type, ev);
      });
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keepalive\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 15_000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
      };
      request.signal.addEventListener("abort", () => {
        cleanup?.();
        try { controller.close(); } catch {}
      });
    },
    cancel() {
      cleanup?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) {
    return Response.json({ ok: false, error: "Invalid collab request origin." }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as {
    projectId?: string;
    clientId?: string;
    name?: string;
    color?: string;
    x?: number;
    y?: number;
    selectedNodeId?: string;
    editingNodeId?: string;
    leave?: boolean;
  } | null;
  if (!body?.projectId || !body.clientId) {
    return Response.json({ ok: false, error: "projectId and clientId are required." }, { status: 400 });
  }
  if (body.leave) {
    removePresence(body.projectId, body.clientId);
    return Response.json({ ok: true });
  }
  const snapshot = updatePresence(body.projectId, {
    clientId: body.clientId.slice(0, 64),
    name: (body.name || "Director").slice(0, 40),
    color: /^#[0-9a-f]{6}$/i.test(body.color || "") ? body.color! : "#a78bfa",
    x: typeof body.x === "number" && Number.isFinite(body.x) ? body.x : undefined,
    y: typeof body.y === "number" && Number.isFinite(body.y) ? body.y : undefined,
    selectedNodeId: body.selectedNodeId?.slice(0, 80),
    editingNodeId: body.editingNodeId?.slice(0, 80),
  });
  return Response.json({ ok: true, ...snapshot }, { headers: { "Cache-Control": "no-store" } });
}
