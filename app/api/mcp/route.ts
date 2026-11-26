import { resolveNodeStill } from "@/lib/storyboard/render-planner";
import { createHash, timingSafeEqual } from "node:crypto";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";
import { ensureStudioSchema } from "@/lib/db";
import { registerAppTools } from "@/lib/storyboard/mcp-api";
import { editShotInput, maxMediaBytes, mediaKinds, mimeTypes, nodeTarget, readMediaUpload, saveAgentShot, uploadTarget, writeTarget } from "@/lib/storyboard/mcp-generation";
import { ensureProjectGroups } from "@/lib/storyboard/keyframe-groups";
import { resolveMediaToProviderUrl } from "@/lib/storyboard/media-store";
import { templates } from "@/lib/storyboard/templates";
import type { StoryProject } from "@/lib/storyboard/types";

function jsonResult(value: Record<string, unknown>) {
  return {
    structuredContent: value,
    content: [{ type: "text" as const, text: JSON.stringify(value) }],
  };
}

function createServer(request: Request, canWrite: boolean) {
  const server = new McpServer({ name: "Frameby", version: "1.2.0" }, {
    instructions: "Read a storyboard to get its project revision, shot IDs and links. Use plan_render (zero generation calls) to inspect inputs, policies, conflicts and cost before calling submit_render or prepare_render_prompt. Use get_render_run (with poll=true for running video jobs) and list_render_runs to inspect receipts shared with the browser editor, rerun_or_fork_render to reproduce or fork takes, and attach_external_take to attach externally rendered takes with declared provenance.",
  });
  const annotations = { readOnlyHint: true, openWorldHint: false };

  server.registerTool("list_templates", {
    description: "List the storyboard templates available in Frameby.",
    annotations,
  }, async () => jsonResult({ templates }));

  server.registerTool("list_projects", {
    description: "List saved projects with folder IDs and shot counts, newest first.",
    inputSchema: {
      limit: z.number().int().min(1).max(100).default(25),
      offset: z.number().int().min(0).max(2147483647).default(0),
    },
    annotations,
  }, async ({ limit, offset }) => {
    const pool = await ensureStudioSchema();
    const { rows } = await pool.query(
      `SELECT id, name, folder_id AS "folderId", updated_at AS "updatedAt", jsonb_array_length(sequence) AS "shotCount"
       FROM studio_projects ORDER BY updated_at DESC, id LIMIT $1 OFFSET $2`,
      [limit + 1, offset],
    );
    return jsonResult({
      projects: rows.slice(0, limit),
      nextOffset: rows.length > limit ? offset + limit : null,
    });
  });

  server.registerTool("get_storyboard", {
    description: "Read a saved storyboard's plot, shot order, prompts, camera notes, voiceover, and graph connections by project ID. Media and HTML are omitted.",
    inputSchema: { projectId: z.string().min(1).max(200) },
    annotations,
  }, async ({ projectId }) => {
    const pool = await ensureStudioSchema();
    const { rows: [project] } = await pool.query<StoryProject & { revision: string }>(
      "SELECT id, name, plot, nodes, sequence, edges, groups, timeline_group_id AS \"timelineGroupId\", updated_at::text AS revision FROM studio_projects WHERE id = $1",
      [projectId],
    );
    if (!project) {
      return { isError: true, content: [{ type: "text", text: "Project not found." }] };
    }

    ensureProjectGroups(project);
    return jsonResult({
      ...project,
      nodes: project.nodes.map((node) => ({
        id: node.id,
        title: node.title,
        kind: node.kind,
        format: node.format,
        htmlMode: node.htmlMode,
        htmlFrameIds: node.htmlFrameIds,
        videoMode: node.videoMode,
        prompt: node.prompt,
        camera: node.camera,
        ratio: node.ratio,
        seconds: node.seconds,
        speechText: node.speechText,
        speechVoice: node.speechVoice,
        audioDuration: node.audioDuration ?? null,
        approvedMediaVersion: node.approvedMediaVersion ?? null,
        sourceAssetVersions: node.sourceAssetVersions ?? null,
        lastRunId: node.lastRunId ?? null,
        provenance: node.provenance ?? null,
        parent: node.parent,
        groupId: node.groupId ?? "",
        referenceRole: node.referenceRole,
        skills: node.skills,
      })),
    });
  });

  server.registerTool("get_reference_image", {
    description: "Read the preferred reference still for a node. Use get_storyboard edges to choose a linked reference, first frame, or continuity image.",
    inputSchema: nodeTarget,
    annotations,
  }, async ({ projectId, nodeId }) => {
    const pool = await ensureStudioSchema();
    const { rows: [result] } = await pool.query<{ node: StoryProject["nodes"][number] }>(
      `SELECT node FROM studio_projects CROSS JOIN LATERAL jsonb_array_elements(nodes) AS frames(node)
       WHERE id = $1 AND node->>'id' = $2 LIMIT 1`,
      [projectId, nodeId],
    );
    const node = result?.node;
    const still = node && resolveNodeStill(node).url;
    if (still && /^https:\/\//i.test(still)) return jsonResult({ nodeId, url: still });

    const { providerUrl } = still ? await resolveMediaToProviderUrl(still, { persist: false }).catch(() => ({ providerUrl: "" })) : { providerUrl: "" };
    const embedded = providerUrl.match(/^data:(image\/(?:png|jpeg|webp|gif|avif|svg\+xml));base64,([\s\S]+)$/i);
    if (embedded && embedded[2].length <= 6 * 1024 * 1024) {
      return { content: [{ type: "image", mimeType: embedded[1], data: embedded[2] }] };
    }
    if (still?.startsWith("/") && providerUrl) {
      return jsonResult({ nodeId, url: new URL(still, process.env.BETTER_AUTH_URL || request.url).href, mimeType: embedded?.[1] });
    }
    return {
      isError: true,
      content: [{ type: "text", text: still ? "The reference image is too large or has an unsupported format." : "No reference still is available on this node." }],
    };
  });

  if (canWrite) {
    server.registerTool("save_shot", {
      description: "Save shot text, HTML, or generated media by HTTPS URL. Set variant to create an alternate with the target's reference links. Use the current project revision. For local files use the authenticated PUT upload on /api/mcp.",
      inputSchema: editShotInput,
      annotations: { destructiveHint: true, openWorldHint: false },
    }, async ({ projectId, nodeId, revision, output, variant, ...edits }) => {
      const result = await saveAgentShot(
        { projectId, nodeId, revision },
        edits,
        output && ("url" in output ? { kind: output.kind, source: output.url } : output),
        variant,
      );
      if (result.error) return { isError: true, content: [{ type: "text", text: result.error }] };
      return jsonResult(result);
    });
    server.registerTool("attach_media", {
      description: "Attach base64 image, video, or speech to a shot. Use the current project revision and a matching MIME type. For larger files use a direct HTTPS URL with save_shot.",
      inputSchema: {
        ...writeTarget,
        kind: z.enum(mediaKinds),
        mimeType: z.string().max(80),
        base64: z.base64().min(4).max(Math.ceil(maxMediaBytes / 3) * 4),
      },
      annotations: { destructiveHint: true, openWorldHint: false },
    }, async ({ kind, mimeType, base64, ...target }) => {
      if (!mimeTypes[kind].has(mimeType) || Buffer.byteLength(base64, "base64") > maxMediaBytes) {
        return { isError: true, content: [{ type: "text", text: "Unsupported MIME type or media exceeds 16 MiB." }] };
      }
      const result = await saveAgentShot(target, {}, { kind, source: `data:${mimeType};base64,${base64}` });
      if (result.error) return { isError: true, content: [{ type: "text", text: result.error }] };
      return jsonResult(result);
    });
  }

  registerAppTools(server, request, canWrite);
  return server;
}

function digest(value: string) {
  return createHash("sha256").update(value).digest();
}

async function handleRequest(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  const token = process.env.FRAMEBY_MCP_TOKEN;
  const writeToken = process.env.FRAMEBY_MCP_WRITE_TOKEN;
  if (!(token && token.length >= 32) && !(writeToken && writeToken.length >= 32)) {
    return new Response(null, { status: 404, headers });
  }

  const origin = request.headers.get("origin");
  const allowedOrigin = new URL(process.env.BETTER_AUTH_URL || request.url).origin;
  if (origin !== null && origin !== allowedOrigin) {
    return new Response(null, { status: 403, headers });
  }

  const authorization = request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1] ?? "";
  const matches = (candidate: string | undefined) =>
    Boolean(candidate && candidate.length >= 32 && timingSafeEqual(digest(authorization), digest(candidate)));
  const canWrite = matches(writeToken);
  if (!canWrite && !matches(token)) {
    return new Response(null, {
      status: 401,
      headers: { ...headers, "WWW-Authenticate": 'Bearer realm="Frameby"' },
    });
  }

  if (request.method === "PUT") {
    if (!canWrite) return new Response(null, { status: 403, headers });
    const target = uploadTarget.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!target.success) {
      return Response.json({ error: "Provide projectId, nodeId, revision and kind in the upload URL." }, { status: 400, headers });
    }
    const upload = await readMediaUpload(request, target.data.kind);
    if (upload.error) return Response.json({ error: upload.error }, { status: upload.status, headers });
    const result = await saveAgentShot(target.data, {}, { kind: target.data.kind, source: upload.source });
    return Response.json(result, { status: result.status ?? 200, headers });
  }

  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { ...headers, Allow: canWrite ? "POST, PUT" : "POST" } });
  }

  const server = createServer(request, canWrite);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  try {
    await server.connect(transport);
    const response = await transport.handleRequest(request);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } finally {
    await server.close();
  }
}

export { handleRequest as POST, handleRequest as GET, handleRequest as DELETE, handleRequest as PUT };
