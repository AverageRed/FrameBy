import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as projects from "@/app/api/projects/route";
import * as backups from "@/app/api/workspace/route";
import { handleOpenRouter } from "@/lib/api/openrouter";
import { readStudio, writeStudio } from "@/lib/api/studio";
import { getAuthDatabase } from "@/lib/auth";
import { ensureStudioSchema } from "@/lib/db";
import { editGroupInput, editKeyframeGroup, getGroupRenderScope } from "./mcp-groups";
import { editAgentReference, maxMediaBytes, referenceEdits, writeTarget } from "./mcp-generation";
import {
  attachExternalTake,
  cancelRenderRun,
  exportRenderReceiptBundle,
  getRenderRun,
  listRenderRuns,
  planProjectRender,
  pollRenderRun,
  prepareRenderPrompt,
  rerunOrForkRenderRun,
  resolveServerOpenRouterKey,
  submitRenderRun,
} from "./render-runner";
import { templates } from "./templates";
import type { RenderMode } from "./types";

const id = z.string().min(1).max(200);
const jsonObject = z.record(z.string(), z.json());
const backupSnapshot = z.object({
  projects: z.array(jsonObject),
  assets: z.array(jsonObject),
  active: z.string(),
  models: z.record(z.string(), z.string()).optional(),
  modelOverrides: z.record(z.string(), z.boolean()).optional(),
  timelineCollapsed: z.boolean().optional(),
});
const readOnly = { readOnlyHint: true, openWorldHint: false };
const write = { destructiveHint: true, openWorldHint: false };

function result(data: Record<string, unknown>, isError = false) {
  return {
    isError,
    structuredContent: data,
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
  };
}

async function jsonResponse(response: Response) {
  return result({ status: response.status, data: await response.json() }, !response.ok);
}

export function registerAppTools(server: McpServer, request: Request, canWrite: boolean) {
  const origin = new URL(process.env.BETTER_AUTH_URL || request.url).origin;
  const cookie = request.headers.get("cookie");
  function apiRequest(path: string, method = "GET", body?: unknown, revision?: string) {
    const headers = new Headers({ Origin: origin });
    if (cookie) headers.set("Cookie", cookie);
    for (const name of ["X-Frameby-AI-Key", "X-Frameby-AI-Base"]) {
      const value = request.headers.get(name);
      if (value) headers.set(name, value);
    }
    if (body !== undefined) headers.set("Content-Type", "application/json");
    if (revision !== undefined) headers.set("X-Frameby-Mcp-Revision", revision);
    return new Request(new URL(path, origin), {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  server.registerTool("list_folders", {
    description: "List dashboard folders and their parent IDs.",
    annotations: readOnly,
  }, async () => {
    const pool = await ensureStudioSchema();
    const { rows } = await pool.query('SELECT id, name, emoji, parent_id AS "parentId" FROM studio_folders ORDER BY name, id');
    return result({ folders: rows });
  });

  server.registerTool("list_library_assets", {
    description: "Search the shared reference library by title or reference role.",
    inputSchema: {
      search: z.string().trim().max(100).default(""),
      role: z.string().trim().max(100).default(""),
      limit: z.number().int().min(1).max(100).default(25),
      offset: z.number().int().min(0).max(100000).default(0),
    },
    annotations: readOnly,
  }, async ({ search, role, limit, offset }) => {
    const pool = await ensureStudioSchema();
    const { rows } = await pool.query(`
      SELECT id, payload->>'title' AS title, payload->>'referenceRole' AS role, payload->>'prompt' AS prompt,
        payload->>'ratio' AS ratio, payload->>'camera' AS camera,
        CASE WHEN payload->>'media' NOT LIKE 'data:%' THEN payload->>'media' END AS "mediaUrl",
        ARRAY(SELECT entry->>'label' FROM jsonb_array_elements(CASE WHEN jsonb_typeof(payload->'views') = 'array' THEN payload->'views' ELSE '[]'::jsonb END) AS entries(entry)) AS views
      FROM studio_assets
      WHERE ($1 = '' OR STRPOS(LOWER(payload->>'title'), LOWER($1)) > 0)
        AND ($2 = '' OR payload->>'referenceRole' = $2)
      ORDER BY updated_at DESC, id LIMIT $3 OFFSET $4
    `, [search, role, limit + 1, offset]);
    return result({ assets: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null });
  });

  server.registerTool("get_workspace", {
    description: "Read studio settings and the MCP revision. Set includeContent to export full projects and asset library including embedded media.",
    inputSchema: { includeContent: z.boolean().default(false) },
    annotations: readOnly,
  }, async ({ includeContent }) => {
    if (includeContent) return jsonResponse(await readStudio());
    const pool = await ensureStudioSchema();
    const { rows } = await pool.query(`
      SELECT m.revision AS "mcpRevision", m.snapshot_revision AS "snapshotRevision", COALESCE(s.models, '{}'::jsonb) AS models,
        COALESCE(s.model_overrides, '{}'::jsonb) AS "modelOverrides",
        COALESCE(s.active_project_id, '') AS active, COALESCE(s.timeline_collapsed, false) AS "timelineCollapsed"
      FROM studio_mcp_state m LEFT JOIN studio_settings s ON s.id = 'default' WHERE m.id = 1
    `);
    return result(rows[0]);
  });

  server.registerTool("get_account", {
    description: "Read the Frameby account associated with the HTTP client's Better Auth session cookie.",
    annotations: readOnly,
  }, async () => {
    const configured = await getAuthDatabase();
    const session = await configured?.auth.api.getSession({ headers: apiRequest("/api/auth/get-session").headers });
    return result({ available: Boolean(configured), user: session?.user ?? null });
  });

  server.registerTool("get_account_backup", {
    description: "Read the signed-in account's backup revision, or its snapshot when includeSnapshot is true. Requires a Better Auth session cookie.",
    inputSchema: { includeSnapshot: z.boolean().default(false) },
    annotations: readOnly,
  }, async ({ includeSnapshot }) => jsonResponse(await backups.GET(apiRequest(
    includeSnapshot ? "/api/workspace?restore=1" : "/api/workspace",
  ))));

  const routerKey = request.headers.get("x-frameby-openrouter-key")?.trim() || undefined;
  server.registerTool("get_openrouter_config", {
    description: "Read Frameby's default model IDs and whether this connection can make provider requests.",
    annotations: readOnly,
  }, async () => jsonResponse(await handleOpenRouter(apiRequest("/api/openrouter"), routerKey)));

  server.registerTool("read_openrouter", {
    description: "Read key information, image/video model lists, or video job state and output via Frameby's AI endpoint proxy. Uses your provider key or authorized owner session.",
    inputSchema: {
      operation: z.enum(["key", "image_models", "video_models", "video_status", "video_content"]),
      jobId: z.string().regex(/^[\w%-]+$/).max(500).optional(),
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }, async ({ operation, jobId }) => {
    if ((operation === "video_status" || operation === "video_content") && !jobId) {
      return result({ error: "A video job ID is required." }, true);
    }
    const paths = {
      key: "/api/v1/key",
      image_models: "/api/v1/images/models",
      video_models: "/api/v1/videos/models",
      video_status: `/api/v1/videos/${jobId}`,
      video_content: `/api/v1/videos/${jobId}/content?index=0`,
    };
    return routerResponse(await handleOpenRouter(apiRequest(routerPath(paths[operation])), routerKey));
  });

  server.registerTool("get_group_render_scope", {
    description: "Get the ordered shots, total duration, and revision for a single group before planning or submitting renders. Pass its groupId to plan_render or submit_render to restrict the target.",
    inputSchema: { projectId: id, groupId: id },
    annotations: readOnly,
  }, async ({ projectId, groupId }) => {
    try { return result(await getGroupRenderScope(projectId, groupId)); }
    catch (error) { return result({ error: error instanceof Error ? error.message : "Failed to read group." }, true); }
  });

  server.registerTool("plan_render", {
    description:
      "Dry-run render planner (zero generation calls). Shows text-model inputs, renderer attachments vs text-only/omitted/blocked links, output adjustments, cost estimate, and policy conflicts.",
    inputSchema: {
      projectId: id,
      groupId: id.optional(),
      nodeId: id,
      mode: z.enum(["image", "sketch", "video", "speech", "html", "html-motion", "logo", "refine"]).optional(),
      models: z.record(z.string(), z.string()).optional(),
      seed: z.number().int().nullable().optional(),
      mockMode: z.boolean().optional(),
    },
    annotations: readOnly,
  }, async ({ projectId, groupId, nodeId, mode, models, seed, mockMode }) => {
    try {
      const openRouterKey = await resolveServerOpenRouterKey(request, routerKey);
      const { plan, projectRevision, catalog } = await planProjectRender({
        projectId,
        groupId,
        nodeId,
        mode: mode as RenderMode | undefined,
        models,
        seed,
        openRouterKey,
        mockMode,
      });
      return result({ plan, projectRevision, catalogSource: catalog.source });
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Failed to plan render." }, true);
    }
  });

  server.registerTool("get_render_run", {
    description:
      "Inspect a persisted render run and its full receipt (sent vs provider-confirmed). Set poll=true to check/recover an in-flight provider video job without resubmitting.",
    inputSchema: {
      runId: id,
      poll: z.boolean().default(false),
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  }, async ({ runId, poll }) => {
    try {
      if (poll) {
        const openRouterKey = await resolveServerOpenRouterKey(request, routerKey);
        const polled = await pollRenderRun(runId, openRouterKey);
        return result({ run: polled.run, projectRevision: polled.projectRevision ?? null });
      }
      const run = await getRenderRun(runId);
      if (!run) return result({ error: "Render run not found." }, true);
      return result({ run });
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Failed to inspect render run." }, true);
    }
  });

  server.registerTool("list_render_runs", {
    description: "List persisted render runs and spending totals for a project (or a specific shot).",
    inputSchema: {
      projectId: id,
      nodeId: id.optional(),
      limit: z.number().int().min(1).max(100).default(25),
    },
    annotations: readOnly,
  }, async ({ projectId, nodeId, limit }) => {
    try {
      const data = await listRenderRuns({ projectId, nodeId, limit });
      return result(data);
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Failed to list render runs." }, true);
    }
  });

  server.registerTool("export_render_receipt", {
    description: "Export a portable JSON receipt bundle for a render run. Set includeAssets=true to embed pinned reference and output media.",
    inputSchema: {
      runId: id,
      includeAssets: z.boolean().default(false),
    },
    annotations: readOnly,
  }, async ({ runId, includeAssets }) => {
    try {
      const bundle = await exportRenderReceiptBundle(runId, includeAssets);
      return result(bundle as unknown as Record<string, unknown>);
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Failed to export render receipt." }, true);
    }
  });

  if (!canWrite) return;

  server.registerTool("edit_keyframe_group", {
    description: "Create, rename, recolor or remove a keyframe group, or move/reorder a timeline shot with its descendants. Requires the revision from get_storyboard. Removing a group transfers its shots to the specified destination.",
    inputSchema: editGroupInput,
    annotations: write,
  }, async (input) => {
    try { return result(await editKeyframeGroup(input)); }
    catch (error) { return result({ error: error instanceof Error ? error.message : "Failed to edit group." }, true); }
  });

  server.registerTool("prepare_render_prompt", {
    description: "Run only the text/vision prompt preparation step and cache the exact prepared prompt for subsequent submission.",
    inputSchema: {
      projectId: id,
      nodeId: id,
      mode: z.enum(["image", "sketch", "video", "speech", "html", "html-motion", "logo", "refine"]).optional(),
      models: z.record(z.string(), z.string()).optional(),
      provider: z.string().optional(),
      mockMode: z.boolean().optional(),
    },
    annotations: { ...write, destructiveHint: false, openWorldHint: true },
  }, async ({ projectId, nodeId, mode, models, provider, mockMode }) => {
    try {
      const openRouterKey = await resolveServerOpenRouterKey(request, routerKey);
      const prepared = await prepareRenderPrompt({
        projectId,
        nodeId,
        mode: mode as RenderMode | undefined,
        models,
        openRouterKey,
        provider,
        mockMode,
      });
      return result(prepared);
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Prompt preparation failed." }, true);
    }
  });

  server.registerTool("submit_render", {
    description:
      "Submit a render through Frameby's shared harness with policy enforcement, idempotency key deduplication, persisted run tracking, and render receipts.",
    inputSchema: {
      projectId: id,
      groupId: id.optional(),
      nodeId: id,
      mode: z.enum(["image", "sketch", "video", "speech", "html", "html-motion", "logo", "refine"]).optional(),
      models: z.record(z.string(), z.string()).optional(),
      idempotencyKey: z.string().min(1).max(200).optional(),
      preparedPrompt: z.string().max(32000).optional(),
      seed: z.number().int().nullable().optional(),
      batchBudgetUsd: z.number().nonnegative().nullable().optional(),
      provider: z.string().optional(),
      mockMode: z.boolean().optional(),
      forceCandidate: z.boolean().optional(),
    },
    annotations: { ...write, openWorldHint: true },
  }, async ({ projectId, groupId, nodeId, mode, models, idempotencyKey, preparedPrompt, seed, batchBudgetUsd, provider, mockMode, forceCandidate }) => {
    try {
      const openRouterKey = await resolveServerOpenRouterKey(request, routerKey);
      const submitted = await submitRenderRun({
        projectId,
        groupId,
        nodeId,
        mode: mode as RenderMode | undefined,
        models,
        idempotencyKey,
        preparedPrompt,
        seed,
        batchBudgetUsd,
        openRouterKey,
        provider,
        mockMode,
        forceCandidate,
      });
      return result(
        {
          run: submitted.run,
          deduplicated: submitted.deduplicated,
          projectRevision: submitted.projectRevision ?? null,
        },
        submitted.run.status === "blocked" || submitted.run.status === "failed",
      );
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Render submission failed." }, true);
    }
  });

  server.registerTool("cancel_render_run", {
    description: "Cancel a queued render run locally or record a provider cancellation request for a running video job.",
    inputSchema: { runId: id },
    annotations: write,
  }, async ({ runId }) => {
    try {
      const run = await cancelRenderRun(runId);
      return result({ run });
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Failed to cancel render run." }, true);
    }
  });

  server.registerTool("rerun_or_fork_render", {
    description: "Rerun a previous run using its exact frozen inputs/pinned assets, or fork it with a single-field edit and diff.",
    inputSchema: {
      parentRunId: id,
      idempotencyKey: z.string().min(1).max(200).optional(),
      edits: z.object({
        prompt: z.string().max(32000).optional(),
        model: z.string().max(200).optional(),
        seed: z.number().int().nullable().optional(),
        ratio: z.string().max(20).optional(),
        camera: z.string().max(100).optional(),
        videoMode: z.string().max(60).optional(),
        seconds: z.number().positive().max(30).optional(),
      }).optional(),
      mockMode: z.boolean().optional(),
    },
    annotations: { ...write, openWorldHint: true },
  }, async ({ parentRunId, idempotencyKey, edits, mockMode }) => {
    try {
      const openRouterKey = await resolveServerOpenRouterKey(request, routerKey);
      const res = await rerunOrForkRenderRun({ parentRunId, idempotencyKey, edits, openRouterKey, mockMode });
      return result(
        { run: res.run, deduplicated: res.deduplicated, projectRevision: res.projectRevision ?? null },
        res.run.status === "blocked" || res.run.status === "failed",
      );
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Failed to rerun or fork render." }, true);
    }
  });

  server.registerTool("attach_external_take", {
    description:
      "Attach externally generated image, video, speech, or HTML media to a shot with declared agent-supplied provenance. Lands safely as a candidate without clobbering pinned approvals.",
    inputSchema: {
      projectId: id,
      nodeId: id,
      revision: z.string().min(1).max(100).optional(),
      kind: z.enum(["image", "video", "speech", "html"]),
      mediaUrl: z.string().max(8192).optional(),
      dataUrl: z.string().max(24 * 1024 * 1024).optional(),
      html: z.string().max(250000).optional(),
      asCandidate: z.boolean().default(true),
      provenance: z.object({
        actor: z.string().max(120).optional(),
        tool: z.string().max(120).optional(),
        model: z.string().max(200).optional(),
        prompt: z.string().max(32000).optional(),
        notes: z.string().max(2000).optional(),
      }).default({}),
    },
    annotations: write,
  }, async (input) => {
    try {
      const attached = await attachExternalTake(input);
      return result({
        run: attached.run,
        targetNodeId: attached.targetNodeId,
        landedAsCandidate: attached.landedAsCandidate,
        projectRevision: attached.projectRevision,
      });
    } catch (error) {
      return result({ error: error instanceof Error ? error.message : "Failed to attach external take." }, true);
    }
  });

  server.registerTool("create_project", {
    description: "Create a blank project or fork a starter or custom template, optionally in a folder.",
    inputSchema: {
      name: z.string().trim().min(1).max(90),
      template: z.enum(templates.map((template) => template.id)).optional(),
      customTemplateId: id.optional(),
      folderId: id.nullable().optional(),
    },
    annotations: { ...write, destructiveHint: false },
  }, async (input) => jsonResponse(await projects.POST(apiRequest("/api/projects", "POST", input))));

  server.registerTool("create_folder", {
    description: "Create a dashboard folder. Use folderId to nest it.",
    inputSchema: { name: z.string().trim().min(1).max(90), emoji: z.string().max(12).optional(), folderId: id.nullable().optional() },
    annotations: { ...write, destructiveHint: false },
  }, async (input) => jsonResponse(await projects.POST(apiRequest("/api/projects", "POST", { ...input, kind: "folder" }))));

  server.registerTool("move_project", {
    description: "Move a project into a folder. Use null for the dashboard root.",
    inputSchema: { projectId: id, folderId: id.nullable() },
    annotations: write,
  }, async ({ projectId, folderId }) => jsonResponse(await projects.PATCH(apiRequest("/api/projects", "PATCH", { id: projectId, folderId }))));

  server.registerTool("update_workspace_settings", {
    description: "Set active project, timeline visibility, model IDs, or model overrides without resending project data. Model maps merge by key.",
    inputSchema: {
      active: id.optional(),
      timelineCollapsed: z.boolean().optional(),
      models: z.record(z.string(), z.string()).optional(),
      modelOverrides: z.record(z.string(), z.boolean()).optional(),
    },
    annotations: write,
  }, async ({ active, timelineCollapsed, models, modelOverrides }) => {
    const pool = await ensureStudioSchema();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT revision FROM studio_mcp_state WHERE id = 1 FOR UPDATE");
      if (active && !(await client.query("SELECT 1 FROM studio_projects WHERE id = $1", [active])).rowCount) {
        await client.query("ROLLBACK");
        return result({ error: "Active project not found." }, true);
      }
      await client.query(
        `INSERT INTO studio_settings (id, active_project_id, timeline_collapsed, models, model_overrides)
         VALUES ('default', COALESCE($1, ''), COALESCE($2, false), $3::jsonb, $4::jsonb)
         ON CONFLICT (id) DO UPDATE SET active_project_id = COALESCE($1, studio_settings.active_project_id),
           timeline_collapsed = COALESCE($2, studio_settings.timeline_collapsed),
           models = studio_settings.models || EXCLUDED.models,
           model_overrides = studio_settings.model_overrides || EXCLUDED.model_overrides, updated_at = NOW()`,
        [active ?? null, timelineCollapsed ?? null, JSON.stringify(models ?? {}), JSON.stringify(modelOverrides ?? {})],
      );
      const { rows: [saved] } = await client.query(
        'UPDATE studio_mcp_state SET revision = revision + 1 WHERE id = 1 RETURNING revision AS "mcpRevision"',
      );
      await client.query("COMMIT");
      return result(saved);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  });

  server.registerTool("sign_out_account", {
    description: "Revoke the Better Auth session cookie supplied by this connection.",
    annotations: write,
  }, async () => {
    const configured = await getAuthDatabase();
    if (!configured || !cookie) return result({ error: "An account session cookie is required." }, true);
    const response = await configured.auth.handler(apiRequest("/api/auth/sign-out", "POST"));
    return jsonResponse(response);
  });

  server.registerTool("edit_reference", {
    description: "Create, update, or disconnect a reference link, choose its policy/view, or pin a still. Use the revision from get_storyboard.",
    inputSchema: { ...writeTarget, edit: referenceEdits },
    annotations: write,
  }, async ({ edit, ...target }) => {
    const updated = await editAgentReference(target, edit);
    return result(updated, "error" in updated);
  });

  server.registerTool("save_workspace", {
    description: "Import or update a complete studio snapshot including projects, graph nodes, timeline, library assets, and model settings. Include all library assets. To delete omitted projects explicitly set replaceProjects.",
    inputSchema: {
      mcpRevision: z.string().regex(/^\d+$/).max(20),
      snapshotRevision: z.string().regex(/^\d+$/).max(20),
      snapshot: backupSnapshot,
      replaceProjects: z.boolean().default(false),
    },
    annotations: write,
  }, async ({ mcpRevision, snapshotRevision, snapshot, replaceProjects }) => {
    const req = apiRequest("/api/studio", "PUT", snapshot, mcpRevision);
    if (replaceProjects) req.headers.set("X-Frameby-Replace-Projects", "true");
    return jsonResponse(await writeStudio(req, snapshotRevision, { agent: true }));
  });

  server.registerTool("save_account_backup", {
    description: "Back up the current shared workspace to the signed-in Frameby account, including folders and media. Use the revision from get_account_backup.",
    inputSchema: { revision: z.number().int().nonnegative() },
    annotations: write,
  }, async (input) => jsonResponse(await backups.PUT(apiRequest("/api/workspace", "PUT", input))));

  server.registerTool("generate_openrouter", {
    description: "Submit text/HTML, image, video, speech, or model routing to the configured OpenAI-compatible endpoint. May incur provider charges. Pass the provider request JSON in body. Uses your provider key or authorized owner session.",
    inputSchema: {
      operation: z.enum(["text", "image", "video", "speech", "decide"]),
      body: jsonObject,
    },
    annotations: { ...write, openWorldHint: true },
  }, async ({ operation, body }) => {
    if (body.stream === true) return result({ error: "Use stream: false for MCP provider requests." }, true);
    const paths = {
      text: "/api/v1/chat/completions",
      image: "/api/v1/images",
      video: "/api/v1/videos",
      speech: "/api/v1/audio/speech",
      decide: "/api/v1/chat/completions",
    };
    return routerResponse(await handleOpenRouter(apiRequest(routerPath(paths[operation]), "POST", body), routerKey));
  });
}

function routerPath(path: string) {
  return "/api/openrouter?" + new URLSearchParams({ path });
}

async function routerResponse(response: Response) {
  const mimeType = (response.headers.get("content-type") ?? "").split(";")[0];
  if (mimeType === "application/json" || mimeType.endsWith("+json")) return jsonResponse(response);
  if (!response.ok || !response.body) return result({ status: response.status, error: "Provider request failed." }, true);
  if (!/^(audio|video|image)\//.test(mimeType)) {
    await response.body.cancel();
    return result({ error: "Use a non-streaming provider request with a JSON or media response." }, true);
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > maxMediaBytes) {
      await reader.cancel();
      return result({ error: "Provider output exceeds the 16 MiB inline media limit. Use a hosted media URL." }, true);
    }
    chunks.push(value);
  }

  return {
    content: [{
      type: "resource" as const,
      resource: {
        uri: "frameby://openrouter/output",
        mimeType,
        blob: Buffer.concat(chunks, length).toString("base64"),
      },
    }],
  };
}
