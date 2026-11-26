import { mockSubmitSync } from "./mock-provider";
import { cancelComfy, pollComfy, submitComfy } from "./providers/comfyui";
import { cancelFal, cancelReplicate, pollFal, pollReplicate, submitElevenLabs, submitFal, submitReplicate } from "./providers/hosted";
import type {
  ImageModelCatalogEntry,
  ProviderAdapterConfig,
  ProviderAdapterKind,
  RenderMode,
  RenderPlan,
  VideoModelCatalogEntry,
} from "./types";

export type ProviderSubmitContext = {
  plan: RenderPlan;
  finalPrompt: string;
  seed?: number | null;
  referenceUrls: string[];
  referenceTitles: (string | undefined)[];
  payload: Record<string, unknown>;
  readPass?: (kind: "DEPTH" | "NORMAL") => Promise<string>;
  config: ProviderAdapterConfig;
};

export type ProviderSubmitResult = {
  status: "succeeded" | "running" | "failed";
  provider: string;
  model: string;
  requestId?: string | null;
  providerJobId?: string | null;
  mediaUrl?: string;
  audioDuration?: number | null;
  reportedCostUsd?: number | null;
  mediaType?: string;
  error?: string;
};

export type ProviderPollResult = {
  status: "running" | "succeeded" | "failed" | "cancelled";
  mediaUrl?: string;
  reportedCostUsd?: number | null;
  error?: string;
};

export interface RenderProviderAdapter {
  id: string;
  kind: ProviderAdapterKind;
  name: string;
  listModels: (config: ProviderAdapterConfig) => {
    imageModels: ImageModelCatalogEntry[];
    videoModels: VideoModelCatalogEntry[];
    voices?: string[];
  };
  capabilities: (modelId: string, config: ProviderAdapterConfig) => {
    inputReferencesMax: number;
    supportsSeed: boolean;
    supportsMask: boolean;
  };
  submit: (ctx: ProviderSubmitContext) => Promise<ProviderSubmitResult>;
  poll?: (jobId: string, config: ProviderAdapterConfig, model: string, mode: RenderMode) => Promise<ProviderPollResult>;
  cancel?: (jobId: string, config: ProviderAdapterConfig, model: string) => Promise<{ cancelled: boolean }>;
}

const DEFAULT_ADAPTER_MODELS: Record<ProviderAdapterKind, { image: ImageModelCatalogEntry[]; video: VideoModelCatalogEntry[]; voices?: string[] }> = {
  openrouter: { image: [], video: [] },
  mock: { image: [], video: [] },
  comfyui: {
    image: [
      {
        id: "comfyui/flux-dev-controlnet",
        name: "ComfyUI · Flux Dev + IP-Adapter (Local)",
        supported_parameters: { input_references: { max: 4 }, seed: true, mask: true },
        supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
        pricing: { image: 0 },
      },
      {
        id: "comfyui/sdxl-lightning",
        name: "ComfyUI · SDXL Lightning (Local)",
        supported_parameters: { input_references: { max: 2 }, seed: true, mask: true },
        supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
        pricing: { image: 0 },
      },
    ],
    video: [
      {
        id: "comfyui/wan-2.1-i2v",
        name: "ComfyUI · Wan 2.1 I2V (Local)",
        supported_frame_images: ["first_frame", "last_frame"],
        supported_durations: [3, 5],
        supported_aspect_ratios: ["16:9", "9:16", "1:1"],
        supported_resolutions: ["720p"],
        supported_parameters: { input_references: { max: 2 }, seed: true, combine_frames_and_references: true },
        pricing: { per_second: 0 },
      },
    ],
  },
  fal: {
    image: [
      {
        id: "fal/flux-pro-kontext",
        name: "Fal · FLUX Pro Kontext",
        supported_parameters: { input_references: { max: 1 }, seed: true, mask: false },
        supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
        pricing: { image: 0.04 },
      },
    ],
    video: [
      {
        id: "fal/kling-2.1-pro",
        name: "Fal · Kling 2.1 Pro",
        supported_frame_images: ["first_frame", "last_frame"],
        supported_durations: [5, 10],
        supported_aspect_ratios: ["16:9", "9:16", "1:1"],
        supported_resolutions: ["1080p"],
        supported_parameters: { input_references: { max: 0 }, seed: false, combine_frames_and_references: false },
        pricing: { per_second: 0.07 },
      },
    ],
  },
  replicate: {
    image: [
      {
        id: "replicate/flux-1.1-pro",
        name: "Replicate · FLUX 1.1 Pro",
        supported_parameters: { input_references: { max: 1 }, seed: true, mask: false },
        supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
        pricing: { image: 0.04 },
      },
    ],
    video: [],
  },
  elevenlabs: {
    image: [],
    video: [],
    voices: [],
  },
  custom: {
    image: [],
    video: [],
  },
};

const globalAdapters = globalThis as typeof globalThis & {
  __framebyCustomAdapters?: Map<string, RenderProviderAdapter>;
};

function runtimeRegistry(): Map<string, RenderProviderAdapter> {
  if (!globalAdapters.__framebyCustomAdapters) {
    globalAdapters.__framebyCustomAdapters = new Map();
  }
  return globalAdapters.__framebyCustomAdapters;
}

export function registerProviderAdapter(adapter: RenderProviderAdapter): void {
  runtimeRegistry().set(adapter.id, adapter);
}

export function unregisterProviderAdapter(adapterId: string): void {
  runtimeRegistry().delete(adapterId);
}

export function getRegisteredAdapters(): RenderProviderAdapter[] {
  return [...runtimeRegistry().values()];
}

function defaultModelsForConfig(config: ProviderAdapterConfig) {
  const base = DEFAULT_ADAPTER_MODELS[config.kind] || { image: [], video: [] };
  const imageModels = config.models?.image?.length ? config.models.image : base.image;
  const videoModels = config.models?.video?.length ? config.models.video : base.video;
  const voices = config.models?.voices?.length ? config.models.voices : base.voices;
  return { imageModels, videoModels, voices };
}

const builtins: Partial<Record<ProviderAdapterKind, Pick<RenderProviderAdapter, "submit" | "poll" | "cancel">>> = {
  comfyui: { submit: submitComfy, poll: (jobId, config, _model, mode) => pollComfy(jobId, config, mode), cancel: cancelComfy },
  fal: { submit: submitFal, poll: pollFal, cancel: cancelFal },
  replicate: { submit: submitReplicate, poll: pollReplicate, cancel: cancelReplicate },
  elevenlabs: { submit: submitElevenLabs },
  mock: {
    submit: async ({ plan, config, finalPrompt }) => {
      const result = mockSubmitSync(plan, finalPrompt, "normal");
      return {
        status: "succeeded", provider: config.id, model: plan.rendererInputs.model,
        requestId: result.requestId, mediaUrl: result.mediaDataUrl, mediaType: result.mediaType,
        reportedCostUsd: result.reportedCostUsd, audioDuration: result.durationSeconds,
      };
    },
  },
};

function makeBuiltinAdapter(config: ProviderAdapterConfig): RenderProviderAdapter {
  const registered = runtimeRegistry().get(config.id);
  if (registered) return registered;
  const backend = builtins[config.kind] ?? {
    submit: async () => { throw new Error("Adapter “" + config.id + "” has no registered server implementation."); },
  };
  return {
    id: config.id,
    kind: config.kind,
    name: config.name,
    listModels: (cfg) => defaultModelsForConfig(cfg),
    capabilities: (modelId, cfg) => {
      const { imageModels, videoModels } = defaultModelsForConfig(cfg);
      const entry = imageModels.find((m) => m.id === modelId) || videoModels.find((m) => m.id === modelId);
      return {
        inputReferencesMax: entry?.supported_parameters?.input_references?.max ?? 0,
        supportsSeed: Boolean(entry?.supported_parameters?.seed),
        supportsMask: Boolean("mask" in (entry?.supported_parameters || {}) && (entry?.supported_parameters as { mask?: boolean })?.mask),
      };
    },
    ...backend,
  };
}

export function normalizeProviderAdapters(raw: unknown): ProviderAdapterConfig[] {
  if (!Array.isArray(raw)) return [];
  const validKinds: ProviderAdapterKind[] = ["openrouter", "mock", "comfyui", "fal", "replicate", "elevenlabs", "custom"];
  const seen = new Set<string>();
  const out: ProviderAdapterConfig[] = [];
  for (const item of raw.slice(0, 24)) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Partial<ProviderAdapterConfig>;
    const id = typeof candidate.id === "string" ? candidate.id.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 50) : "";
    const kind = validKinds.includes(candidate.kind as ProviderAdapterKind) ? (candidate.kind as ProviderAdapterKind) : "custom";
    const name = typeof candidate.name === "string" && candidate.name.trim() ? candidate.name.trim().slice(0, 80) : id || kind;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({
      id,
      kind,
      name,
      ...(typeof candidate.baseUrl === "string" && candidate.baseUrl.trim() ? { baseUrl: candidate.baseUrl.trim().slice(0, 300) } : {}),
      ...(typeof candidate.apiKeyEnv === "string" && candidate.apiKeyEnv.trim() ? { apiKeyEnv: candidate.apiKeyEnv.trim().slice(0, 80) } : {}),
      enabled: candidate.enabled !== false,
      ...(candidate.models ? { models: candidate.models } : {}),
      ...(candidate.workflowJson && typeof candidate.workflowJson === "object" ? { workflowJson: candidate.workflowJson } : {}),
    });
  }
  return out;
}

export function collectAdapterCatalog(configs: ProviderAdapterConfig[]): {
  imageModels: ImageModelCatalogEntry[];
  videoModels: VideoModelCatalogEntry[];
  voices: string[];
} {
  const imageModels: ImageModelCatalogEntry[] = [];
  const videoModels: VideoModelCatalogEntry[] = [];
  const voices: string[] = [];
  const seenImage = new Set<string>();
  const seenVideo = new Set<string>();
  const seenVoice = new Set<string>();

  for (const cfg of configs) {
    if (!cfg.enabled) continue;
    const adapter = makeBuiltinAdapter(cfg);
    const listed = adapter.listModels(cfg);
    for (const img of listed.imageModels) {
      if (img?.id && !seenImage.has(img.id)) {
        seenImage.add(img.id);
        imageModels.push(img);
      }
    }
    for (const vid of listed.videoModels) {
      if (vid?.id && !seenVideo.has(vid.id)) {
        seenVideo.add(vid.id);
        videoModels.push(vid);
      }
    }
    for (const v of listed.voices || []) {
      if (v && !seenVoice.has(v)) {
        seenVoice.add(v);
        voices.push(v);
      }
    }
  }
  return { imageModels, videoModels, voices };
}

export function resolveAdapterForModel(
  modelId: string,
  mode: RenderMode,
  configs: ProviderAdapterConfig[],
  explicitProvider?: string,
  includeDisabled = false,
): { adapter: RenderProviderAdapter; config: ProviderAdapterConfig } | null {
  const target = (modelId || "").trim();
  if (explicitProvider === "openrouter" || explicitProvider === "mock") return null;
  const eligible = configs.filter((config) => (config.enabled || includeDisabled) && config.kind !== "openrouter");
  if (explicitProvider) {
    const config = eligible.find((item) => item.id === explicitProvider) ?? eligible.find((item) => item.kind === explicitProvider);
    return config ? { adapter: makeBuiltinAdapter(config), config } : null;
  }
  for (const config of eligible) {
    const adapter = makeBuiltinAdapter(config);
    if (target.startsWith(`${config.id}/`) || target.startsWith(`${config.kind}/`)) return { adapter, config };
    const listed = adapter.listModels(config);
    if (mode === "video" && listed.videoModels.some((model) => model.id === target)) return { adapter, config };
    if (mode === "image" && listed.imageModels.some((model) => model.id === target)) return { adapter, config };
  }
  return null;
}
