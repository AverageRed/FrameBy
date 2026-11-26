import { aiBase, bindAIKey, compatibleAIKey, isOpenRouterBase, keyForAIBase } from "@/lib/api/ai-endpoint";
import { createHash } from "node:crypto";
import { ensureStudioSchema } from "@/lib/db";
import { accountKey } from "@/lib/api/openrouter";
import { defaultTextModel } from "./openrouter";
import { ensureProjectGroups, groupFrames, projectGroups } from "./keyframe-groups";
import { isMockProviderEnabled } from "./mock-provider";
import { collectAdapterCatalog, normalizeProviderAdapters } from "./provider-adapters";
import {
  BUILTIN_IMAGE_CATALOG, BUILTIN_VIDEO_CATALOG, buildRenderPlan, MOCK_IMAGE_TEXT_MODEL,
  MOCK_SPEECH_MODEL, MOCK_TEXT_MODEL, MOCK_VIDEO_FRAMES_MODEL,
} from "./render-planner";
import type {
  CustomSkill, ImageModelCatalogEntry, ModelCatalogSnapshot, PreparedPromptInfo, ProviderAdapterConfig,
  RenderMode, RenderPlan, StoryNode, StoryProject, StudioModels, VideoModelCatalogEntry,
} from "./types";

const OPENROUTER_BASE = "https://openrouter.ai";

type CatalogCache = {
  expiresAt: number;
  snapshot: ModelCatalogSnapshot;
};

const liveCatalogs = new Map<string, CatalogCache>();

export async function resolveServerOpenRouterKey(request?: Request, explicitKey?: string): Promise<string | undefined> {
  const base = await aiBase();
  if (!isOpenRouterBase(base)) return bindAIKey(base, compatibleAIKey(base, request));
  if (explicitKey?.trim()) return explicitKey.trim();
  const headerKey = request?.headers.get("x-frameby-openrouter-key")?.trim();
  if (headerKey) return headerKey;
  return request ? accountKey(request) : undefined;
}

export async function loadServerCatalog(openRouterKey?: string, adapterConfigs?: ProviderAdapterConfig[]): Promise<ModelCatalogSnapshot> {
  if (openRouterKey) openRouterKey = isOpenRouterBase(await aiBase()) ? keyForAIBase(OPENROUTER_BASE + "/api/v1", openRouterKey) : undefined;
  const now = Date.now();
  const configs = adapterConfigs ?? (await loadStudioAdapterConfigs());
  const adapterHash = configs.length ? createHash("sha256").update(JSON.stringify(configs)).digest("hex").slice(0, 12) : "";
  const keyHash = `${openRouterKey && !isMockProviderEnabled() ? createHash("sha256").update(openRouterKey).digest("hex") : ""}:${adapterHash}`;
  const cached = liveCatalogs.get(keyHash);
  if (cached && cached.expiresAt > now) return cached.snapshot;

  const imageModels: ImageModelCatalogEntry[] = [...BUILTIN_IMAGE_CATALOG];
  const videoModels: VideoModelCatalogEntry[] = [...BUILTIN_VIDEO_CATALOG];
  let source: ModelCatalogSnapshot["source"] = isMockProviderEnabled() ? "mock" : "builtin";

  // Merge pluggable provider adapter models into the shared Render Plan catalog
  const adapterCatalog = collectAdapterCatalog(configs);
  for (const item of adapterCatalog.imageModels) {
    if (!imageModels.some((m) => m.id === item.id)) imageModels.push(item);
  }
  for (const item of adapterCatalog.videoModels) {
    if (!videoModels.some((m) => m.id === item.id)) videoModels.push(item);
  }

  if (openRouterKey && !isMockProviderEnabled()) {
    try {
      const [imgRes, vidRes] = await Promise.all([
        fetch(`${OPENROUTER_BASE}/api/v1/images/models`, {
          headers: { Authorization: `Bearer ${openRouterKey}` },
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        }),
        fetch(`${OPENROUTER_BASE}/api/v1/videos/models`, {
          headers: { Authorization: `Bearer ${openRouterKey}` },
          cache: "no-store",
          signal: AbortSignal.timeout(10_000),
        }),
      ]);
      if (imgRes.ok) {
        const json = (await imgRes.json()) as { data?: ImageModelCatalogEntry[] };
        if (Array.isArray(json.data)) {
          const existing = new Set(imageModels.map((m) => m.id));
          for (const item of json.data) {
            if (item?.id && !existing.has(item.id)) imageModels.push(item);
            else if (item?.id) {
              const idx = imageModels.findIndex((m) => m.id === item.id);
              if (idx >= 0) imageModels[idx] = { ...imageModels[idx], ...item };
            }
          }
          source = "live";
        }
      }
      if (vidRes.ok) {
        const json = (await vidRes.json()) as { data?: VideoModelCatalogEntry[] };
        if (Array.isArray(json.data)) {
          const existing = new Set(videoModels.map((m) => m.id));
          for (const item of json.data) {
            if (item?.id && !existing.has(item.id)) videoModels.push(item);
          }
          source = "live";
        }
      }
    } catch {
      // Fall back cleanly to built-in catalog when offline
    }
  }

  const snapshot: ModelCatalogSnapshot = {
    imageModels,
    videoModels,
    fetchedAt: new Date().toISOString(),
    source,
  };
  if (keyHash && source === "live") {
    if (liveCatalogs.size >= 32 && !liveCatalogs.has(keyHash)) {
      const oldest = liveCatalogs.keys().next().value;
      if (oldest) liveCatalogs.delete(oldest);
    }
    liveCatalogs.set(keyHash, { expiresAt: now + 5 * 60_000, snapshot });
  }
  return snapshot;
}

export async function loadStudioAdapterConfigs(): Promise<ProviderAdapterConfig[]> {
  try {
    const pool = await ensureStudioSchema();
    const res = await pool.query<{ provider_adapters: unknown }>(
      "SELECT provider_adapters FROM studio_settings WHERE id = 'default'",
    );
    return normalizeProviderAdapters(res.rows[0]?.provider_adapters);
  } catch {
    return [];
  }
}

export async function loadProjectAndSettings(projectId: string): Promise<{
  project: StoryProject | null;
  projectRevision: string;
  models: StudioModels;
  batchBudgetUsd: number | null;
  batchConcurrency: number;
  studioCustomSkills: CustomSkill[];
  providerAdapters: ProviderAdapterConfig[];
}> {
  const pool = await ensureStudioSchema();
  const [projRes, settingsRes] = await Promise.all([
    pool.query<StoryProject & { revision: string; timeline_group_id?: string; music_track?: StoryProject["musicTrack"]; beat_markers?: number[]; custom_skills?: CustomSkill[] }>(
      "SELECT id, name, plot, nodes, sequence, edges, groups, timeline_group_id, music_track, beat_markers, custom_skills, updated_at::text AS revision FROM studio_projects WHERE id = $1",
      [projectId],
    ),
    pool.query<{
      models: Partial<StudioModels>;
      batch_budget_usd: number | null;
      batch_concurrency: number | null;
      custom_skills: CustomSkill[] | null;
      provider_adapters: ProviderAdapterConfig[] | null;
    }>("SELECT models, batch_budget_usd, batch_concurrency, custom_skills, provider_adapters FROM studio_settings WHERE id = 'default'"),
  ]);

  const mock = isMockProviderEnabled();
  const envDefaults: StudioModels = {
    image: process.env.OPENROUTER_IMAGE_MODEL || (mock ? MOCK_IMAGE_TEXT_MODEL : "recraft/recraft-v4.1-flash-v2:free"),
    text: process.env.AI_TEXT_MODEL || process.env.OPENROUTER_TEXT_MODEL || (mock ? MOCK_TEXT_MODEL : defaultTextModel),
    video: process.env.OPENROUTER_VIDEO_MODEL || (mock ? MOCK_VIDEO_FRAMES_MODEL : ""),
    speech: process.env.AI_SPEECH_MODEL || process.env.OPENROUTER_SPEECH_MODEL || (mock ? MOCK_SPEECH_MODEL : "heygen/heygen-voice-1-turbo:free"),
    decider: process.env.AI_DECIDER_MODEL || process.env.OPENROUTER_DECIDER_MODEL || process.env.AI_TEXT_MODEL || process.env.OPENROUTER_TEXT_MODEL || defaultTextModel,
  };
  const savedModels = settingsRes.rows[0]?.models || {};
  const cleanedSaved: Record<string, string> = {};
  for (const [k, v] of Object.entries(savedModels)) {
    if (typeof v === "string" && v.trim() !== "") cleanedSaved[k] = v;
  }
  const models: StudioModels = {
    ...envDefaults,
    ...cleanedSaved,
  };

  const row = projRes.rows[0];
  return {
    project: row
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
          ...(Array.isArray(row.beat_markers) && row.beat_markers.length ? { beatMarkers: row.beat_markers } : {}),
          ...(Array.isArray(row.custom_skills) && row.custom_skills.length ? { customSkills: row.custom_skills } : {}),
        }
      : null,
    projectRevision: row?.revision || "",
    models,
    batchBudgetUsd: settingsRes.rows[0]?.batch_budget_usd ?? null,
    batchConcurrency: settingsRes.rows[0]?.batch_concurrency ?? 2,
    studioCustomSkills: Array.isArray(settingsRes.rows[0]?.custom_skills) ? settingsRes.rows[0].custom_skills : [],
    providerAdapters: normalizeProviderAdapters(settingsRes.rows[0]?.provider_adapters),
  };
}

export async function getCachedPreparedPrompt(
  projectId: string,
  nodeId: string,
  mode: RenderMode,
): Promise<PreparedPromptInfo | null> {
  const pool = await ensureStudioSchema();
  const { rows } = await pool.query<{
    prompt: string;
    shot_revision: string;
    text_model: string;
    reported_cost_usd: number | null;
    created_at: Date | string;
  }>(
    `SELECT prompt, shot_revision, text_model, reported_cost_usd, created_at
     FROM studio_prepared_prompts
     WHERE project_id = $1 AND node_id = $2 AND mode = $3
     ORDER BY created_at DESC LIMIT 1`,
    [projectId, nodeId, mode],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    prompt: row.prompt,
    shotRevision: row.shot_revision,
    textModel: row.text_model,
    reportedCostUsd: row.reported_cost_usd,
    preparedAt: typeof row.created_at === "string" ? row.created_at : row.created_at.toISOString(),
    stale: false,
  };
}

export type PlanRenderInput = {
  projectId: string;
  groupId?: string;
  nodeId: string;
  mode?: RenderMode;
  models?: Partial<StudioModels>;
  projectOverride?: StoryProject;
  seed?: number | null;
  openRouterKey?: string;
  mockMode?: boolean;
};

export async function planProjectRender(input: PlanRenderInput): Promise<{
  plan: RenderPlan;
  project: StoryProject;
  node: StoryNode;
  projectRevision: string;
  catalog: ModelCatalogSnapshot;
  batchBudgetUsd: number | null;
}> {
  const loaded = await loadProjectAndSettings(input.projectId);
  const project = input.projectOverride || loaded.project;
  if (!project) throw new Error("Project not found.");
  if (input.groupId) {
    ensureProjectGroups(project);
    if (!projectGroups(project).some((group) => group.id === input.groupId)
      || !groupFrames(project, input.groupId).some((shot) => shot.id === input.nodeId)) {
      throw new Error("Shot is outside the requested keyframe group.");
    }
  }
  const node = project.nodes.find((n) => n.id === input.nodeId);
  if (!node) throw new Error("Shot not found in project.");

  const cleanedInputModels: Record<string, string> = {};
  for (const [k, v] of Object.entries(input.models || {})) {
    if (typeof v === "string") cleanedInputModels[k] = v;
  }
  const mergedModels: StudioModels = {
    ...loaded.models,
    ...cleanedInputModels,
  };
  const catalog = await loadServerCatalog(input.openRouterKey, loaded.providerAdapters);
  const mode: RenderMode =
    input.mode || (node.format === "html" && node.htmlMode !== "static" ? "html-motion" : node.format);
  const cachedPrepared = await getCachedPreparedPrompt(project.id, node.id, mode);

  const plan = buildRenderPlan({
    project,
    node,
    models: mergedModels,
    mode,
    catalog,
    preparedPrompt: cachedPrepared,
    seed: input.seed,
    mockMode: input.mockMode ?? isMockProviderEnabled(mergedModels.image),
    studioCustomSkills: loaded.studioCustomSkills,
  });

  return { plan, project, node, projectRevision: loaded.projectRevision, catalog, batchBudgetUsd: loaded.batchBudgetUsd };
}

