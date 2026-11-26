import { randomInt, randomUUID } from "node:crypto";
import { parseDataUrl } from "../media-store";
import type { ProviderAdapterConfig, RenderMode } from "../types";
import type { ProviderPollResult, ProviderSubmitContext, ProviderSubmitResult } from "../provider-adapters";
import { adapterFrames } from "./hosted";
import { jobIdFrom, providerJson, providerMedia, providerRequest } from "./http";

function comfyBase(config: ProviderAdapterConfig): string {
  const url = URL.parse(config.baseUrl ?? "");
  if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error("Set the ComfyUI endpoint to a valid HTTP(S) server URL.");
  }
  return url.href.replace(/\/+$/, "");
}

type TokenValue = string | number;
const workflowToken = /\{\{([A-Z][A-Z_0-9]*)\}\}/g;

function workflowTokens(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(workflowTokens);
  if (value && typeof value === "object") return Object.values(value).flatMap(workflowTokens);
  return typeof value === "string" ? [...value.matchAll(workflowToken)].map((match) => match[1]) : [];
}

function bindWorkflow(value: unknown, tokens: Map<string, TokenValue>): unknown {
  if (Array.isArray(value)) return value.map((part) => bindWorkflow(part, tokens));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, part]) => [key, bindWorkflow(part, tokens)]));
  }
  if (typeof value !== "string") return value;
  const token = /^\{\{([A-Z][A-Z_0-9]*)\}\}$/.exec(value)?.[1];
  return token ? tokens.get(token) : value.replace(workflowToken, (_, key: string) => String(tokens.get(key)));
}

async function uploadComfyImage(base: string, source: string): Promise<string> {
  const image = parseDataUrl(source);
  const extension = image && ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[image.mimeType];
  if (!image || !extension || !image.buffer.length || image.buffer.length > 20 * 1024 * 1024) {
    throw new Error("Import ComfyUI references as PNG, JPEG or WebP files before rendering.");
  }
  const form = new FormData();
  form.set("image", new Blob([new Uint8Array(image.buffer)], { type: image.mimeType }), randomUUID() + "." + extension);
  form.set("subfolder", "frameby");
  const response = await providerRequest(base + "/upload/image", { method: "POST", body: form });
  const uploaded = await response.json() as { name?: string; subfolder?: string };
  if (!uploaded.name) throw new Error("ComfyUI returned no uploaded filename.");
  return [uploaded.subfolder, uploaded.name].filter(Boolean).join("/");
}

export async function submitComfy(ctx: ProviderSubmitContext): Promise<ProviderSubmitResult> {
  const { config, plan, seed, payload, finalPrompt, referenceUrls } = ctx;
  if (plan.mode !== "image" && plan.mode !== "video") throw new Error("ComfyUI supports image and video rendering.");
  const base = comfyBase(config);
  const workflow = config.workflowJson;
  if (!workflow || !Object.keys(workflow).length || !Object.values(workflow).every((node) =>
    node && typeof node === "object" && typeof (node as { class_type?: unknown }).class_type === "string")) {
    throw new Error("Add a ComfyUI workflow exported in API format in Settings → Adapters.");
  }
  const required = new Set(workflowTokens(workflow));
  if (!required.has("PROMPT")) throw new Error("Add {{PROMPT}} to the ComfyUI workflow's text input.");
  const [rw = 1, rh = 1] = plan.output.effectiveRatio.split(":").map(Number);
  const longSide = 1024;
  const round = (n: number) => Math.max(64, Math.round(n / 32) * 32);
  const { first, last } = adapterFrames(payload);
  const tokens = new Map<string, TokenValue>([
    ["PROMPT", finalPrompt],
    ["SEED", seed ?? randomInt(0x1_0000_0000)],
    ["WIDTH", round(longSide * rw / Math.max(rw, rh))],
    ["HEIGHT", round(longSide * rh / Math.max(rw, rh))],
    ["DURATION", plan.output.effectiveSeconds ?? 4],
  ]);
  const media = new Map<string, string>();
  referenceUrls.forEach((url, index) => media.set("REF_" + (index + 1), url));
  if (first) media.set("FIRST_FRAME", first);
  if (last) media.set("LAST_FRAME", last);
  for (const alias of ["MASK", "DEPTH", "NORMAL"]) {
    const index = ctx.referenceTitles.findIndex((title) => title?.trim().toUpperCase() === alias);
    if (index >= 0 && referenceUrls[index]) media.set(alias, referenceUrls[index]);
  }
  for (const pass of ["DEPTH", "NORMAL"] as const) {
    if (required.has(pass) && !media.has(pass) && ctx.readPass) {
      const source = await ctx.readPass(pass);
      if (source) media.set(pass, source);
    }
  }
  for (const key of required) {
    if (!tokens.has(key) && !media.has(key)) throw new Error("ComfyUI workflow input {{" + key + "}} has no value for this shot.");
  }
  for (const [key, source] of media) {
    if (!required.has(key) && ![...media].some(([alias, url]) => url === source && required.has(alias))) {
      throw new Error("Add {{" + key + "}} to the ComfyUI workflow to use the attached input.");
    }
  }
  const uploaded = new Map<string, string>();
  for (const key of required) {
    const source = media.get(key);
    if (!source) continue;
    const filename = uploaded.get(source) ?? await uploadComfyImage(base, source);
    uploaded.set(source, filename);
    tokens.set(key, filename);
  }
  const response = await providerRequest(base + "/prompt",
    providerJson("POST", { prompt: bindWorkflow(workflow, tokens), client_id: "frameby_" + randomUUID() }), true);
  const result = await response.json().catch(() => null) as { prompt_id?: string } | null;
  const id = jobIdFrom(result?.prompt_id);
  return { status: "running", provider: config.id, model: plan.rendererInputs.model, requestId: id, providerJobId: id, reportedCostUsd: 0 };
}

type ComfyFile = { filename?: string; subfolder?: string; type?: string; format?: string };

export async function pollComfy(jobId: string, config: ProviderAdapterConfig, mode: RenderMode): Promise<ProviderPollResult> {
  const base = comfyBase(config);
  const response = await providerRequest(base + "/history/" + encodeURIComponent(jobId));
  const history = await response.json() as Record<string, {
    status?: { status_str?: string; completed?: boolean; messages?: [string, unknown][] };
    outputs?: Record<string, { images?: ComfyFile[]; gifs?: ComfyFile[]; videos?: ComfyFile[] }>;
  }>;
  const job = history[jobId];
  if (!job) return { status: "running" };
  if (job.status?.messages?.some(([type]) => type === "execution_interrupted")) return { status: "cancelled" };
  if (job.status?.status_str === "error") return { status: "failed", error: "ComfyUI workflow failed. See the ComfyUI server log." };
  const isVideo = mode === "video";
  for (const output of Object.values(job.outputs ?? {})) {
    const files = isVideo ? [...(output.videos ?? []), ...(output.gifs ?? []), ...(output.images ?? [])] : output.images ?? [];
    const matched = files.find((file) => file.filename && (isVideo ? /\.(mp4|webm|mov)$/i : /\.(png|jpg|jpeg|webp)$/i).test(file.filename));
    if (!matched?.filename) continue;
    const query = new URLSearchParams({ filename: matched.filename, subfolder: matched.subfolder ?? "", type: matched.type ?? "output" });
    const media = await providerRequest(base + "/view?" + query);
    const ext = matched.filename.split(".").pop()?.toLowerCase();
    const fallback = ({ mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" } as Record<string, string>)[ext ?? ""];
    return { status: "succeeded", mediaUrl: await providerMedia(media, isVideo ? "video" : "image", fallback), reportedCostUsd: 0 };
  }
  return job.status?.completed ? { status: "failed", error: "ComfyUI completed without a saved image or video." } : { status: "running" };
}

export async function cancelComfy(jobId: string, config: ProviderAdapterConfig): Promise<{ cancelled: boolean }> {
  const base = comfyBase(config);
  await providerRequest(base + "/queue", providerJson("POST", { delete: [jobId] }));
  const response = await providerRequest(base + "/queue");
  const queue = await response.json() as { queue_pending?: [number, string][]; queue_running?: [number, string][] };
  if (queue.queue_running?.some((entry) => entry[1] === jobId)) {
    const response = await fetch(base + "/api/jobs/" + encodeURIComponent(jobId) + "/cancel", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error("This ComfyUI server does not support cancelling running jobs by ID.");
    return { cancelled: false };
  }
  const result = await providerRequest(base + "/history/" + encodeURIComponent(jobId));
  const history = await result.json() as Record<string, unknown>;
  return { cancelled: !history[jobId] && !queue.queue_pending?.some((entry) => entry[1] === jobId) };
}
