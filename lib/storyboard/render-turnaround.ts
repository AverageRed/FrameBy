import { aiBase, isOpenRouterBase, keyForAIBase } from "@/lib/api/ai-endpoint";
import { ensureStudioSchema } from "@/lib/db";
import { persistMediaAsset, resolveMediaToProviderUrl } from "./media-store";
import { isMockProviderEnabled, mockSubmitSync } from "./mock-provider";
import { resolveAdapterForModel } from "./provider-adapters";
import { publishProjectEvent } from "./realtime-bus";
import { buildRenderPlan, MOCK_IMAGE_REF_MODEL, resolveNodeStill, suggestReferenceCapableImageModel } from "./render-planner";
import { loadProjectAndSettings, loadServerCatalog } from "./render-planning";
import { buildTurnaroundViewPrompt, DEFAULT_TURNAROUND_IDS, TURNAROUND_ANGLES } from "./turnaround";
import type { AssetView, StoryNode } from "./types";

const OPENROUTER_BASE = "https://openrouter.ai";

/**
 * 109.1 — One-click Turnaround Sheet generator that populates node.assetViews against the pinned base still.
 */
export async function generateTurnaroundViews(input: {
  projectId: string;
  nodeId: string;
  angles?: string[];
  model?: string;
  openRouterKey?: string;
  mockMode?: boolean;
}): Promise<{
  views: AssetView[];
  projectRevision: string;
  mcpRevision: string;
}> {
  const loaded = await loadProjectAndSettings(input.projectId);
  if (!loaded.project) throw new Error("Project not found.");
  const node = loaded.project.nodes.find((n) => n.id === input.nodeId);
  if (!node) throw new Error("Reference node not found.");
  const baseStill = resolveNodeStill(node, true);
  if (!baseStill.url) throw new Error("Approve or attach a still on this reference before generating turnaround views.");

  const requestedIds = input.angles?.length ? input.angles : DEFAULT_TURNAROUND_IDS.slice(0, 4);
  const chosenAngles = requestedIds
    .map((id) => TURNAROUND_ANGLES.find((a) => a.id === id || a.label.toLowerCase() === id.toLowerCase()))
    .filter((a): a is (typeof TURNAROUND_ANGLES)[number] => Boolean(a));
  if (!chosenAngles.length) throw new Error("Choose at least one turnaround angle.");

  const useMock = input.mockMode ?? isMockProviderEnabled(input.model || loaded.models.image);
  const catalog = await loadServerCatalog(input.openRouterKey, loaded.providerAdapters);
  const modelId = input.model?.trim() || (useMock ? MOCK_IMAGE_REF_MODEL : suggestReferenceCapableImageModel(loaded.models.image, catalog, false));

  const backend = useMock ? null : resolveAdapterForModel(modelId, "image", loaded.providerAdapters);
  if (backend && backend.adapter.capabilities(modelId, backend.config).inputReferencesMax < 1) {
    throw new Error("Choose an image model that can accept the pinned reference.");
  }
  if (!useMock && !backend && (!isOpenRouterBase(await aiBase()) || !input.openRouterKey)) {
    throw new Error("Select a reference-capable adapter or configure OpenRouter for turnaround generation.");
  }
  const source = await resolveMediaToProviderUrl(baseStill.url);
  const generatedViews: AssetView[] = [];
  for (const angle of chosenAngles) {
    const prompt = buildTurnaroundViewPrompt(node, angle);
    let mediaUrl = "";

    if (useMock) {
      const virtualNode: StoryNode = { ...node, title: `${node.title} · ${angle.label}`, prompt };
      const virtualPlan = buildRenderPlan({
        project: loaded.project,
        node: virtualNode,
        models: { ...loaded.models, image: MOCK_IMAGE_REF_MODEL },
        mode: "image",
        catalog,
        mockMode: true,
      });
      const mocked = mockSubmitSync(virtualPlan, prompt, "normal");
      if (mocked.mediaDataUrl) {
        const stored = await persistMediaAsset(mocked.mediaDataUrl, { allowSvg: true });
        mediaUrl = stored.url;
      }
    } else if (backend) {
      const { adapter, config } = backend;
      const plan = buildRenderPlan({
        project: loaded.project,
        node: { ...node, prompt },
        models: { ...loaded.models, image: modelId },
        mode: "image",
        catalog,
      });
      const submitted = await adapter.submit({
        plan, config, finalPrompt: prompt,
        referenceUrls: [source.providerUrl],
        referenceTitles: [node.title],
        payload: { prompt, input_references: [{ type: "image_url", image_url: { url: source.providerUrl } }] },
      });
      let result: { status: string; mediaUrl?: string; error?: string } = submitted;
      if (submitted.status === "running") {
        if (!submitted.providerJobId || !adapter.poll) throw new Error("The turnaround adapter did not return a trackable job.");
        const deadline = Date.now() + 120_000;
        do {
          result = await adapter.poll(submitted.providerJobId, config, modelId, "image");
          if (result.status !== "running") break;
          await new Promise((resolve) => setTimeout(resolve, 1500));
        } while (Date.now() < deadline);
      }
      if (result.status !== "succeeded" || !result.mediaUrl) {
        throw new Error(result.error || (result.status === "running"
          ? "Turnaround is still running at the provider. Job ID " + submitted.providerJobId
          : "The adapter returned no turnaround image."));
      }
      mediaUrl = result.mediaUrl.startsWith("data:") ? (await persistMediaAsset(result.mediaUrl)).url : result.mediaUrl;
    } else {
      if (!input.openRouterKey) throw new Error("OpenRouter API key is required for turnaround generation (or enable mock mode).");
      const res = await fetch(`${OPENROUTER_BASE}/api/v1/images`, {
        method: "POST",
        headers: { Authorization: `Bearer ${keyForAIBase(OPENROUTER_BASE + "/api/v1", input.openRouterKey) ?? ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: modelId,
          prompt,
          aspect_ratio: node.ratio || "1:1",
          input_references: [{ type: "image_url", image_url: { url: source.providerUrl } }],
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(120_000),
      });
      const json = (await res.json()) as { data?: { b64_json?: string; media_type?: string; url?: string }[]; error?: { message?: string } };
      if (!res.ok) throw new Error(json.error?.message || `Turnaround view "${angle.label}" failed (${res.status}).`);
      const first = json.data?.[0];
      const rawUrl = first?.b64_json ? `data:${first.media_type || "image/png"};base64,${first.b64_json}` : first?.url;
      if (!rawUrl) throw new Error(`Turnaround view "${angle.label}" returned no image.`);
      mediaUrl = rawUrl.startsWith("data:") ? (await persistMediaAsset(rawUrl)).url : rawUrl;
    }

    if (mediaUrl) generatedViews.push({ label: angle.label, media: mediaUrl });
  }

  // Merge into node.assetViews inside PostgreSQL transaction
  const pool = await ensureStudioSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT revision FROM studio_mcp_state WHERE id = 1 FOR UPDATE");
    const { rows } = await client.query<{ nodes: StoryNode[] }>(
      "SELECT nodes FROM studio_projects WHERE id = $1 FOR UPDATE",
      [input.projectId],
    );
    const nodes = rows[0]?.nodes || [];
    const target = nodes.find((n) => n.id === input.nodeId);
    if (!target) throw new Error("Reference node not found.");
    if (resolveNodeStill(target, true).version !== baseStill.version) throw new Error("The pinned reference changed during turnaround generation.");
    const existing = Array.isArray(target.assetViews) ? target.assetViews : [];
    const byLabel = new Map<string, AssetView>(existing.map((v) => [v.label, v]));
    for (const v of generatedViews) byLabel.set(v.label, v);
    const merged = [...byLabel.values()].slice(0, 24);
    target.assetViews = merged;
    const { rows: [saved] } = await client.query<{ revision: string }>(
      "UPDATE studio_projects SET nodes = $2::jsonb, updated_at = clock_timestamp() WHERE id = $1 RETURNING updated_at::text AS revision",
      [input.projectId, JSON.stringify(nodes)],
    );
    const { rows: [mcpRow] } = await client.query<{ revision: string }>(
      "UPDATE studio_mcp_state SET revision = revision + 1 WHERE id = 1 RETURNING revision::text AS revision",
    );
    await client.query("COMMIT");
    publishProjectEvent({
      type: "project_updated",
      projectId: input.projectId,
      source: "render",
      revision: saved.revision,
      mcpRevision: mcpRow.revision,
      nodeIds: [input.nodeId],
    });
    return { views: merged, projectRevision: saved.revision, mcpRevision: mcpRow.revision };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
