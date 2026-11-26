import type { ProviderAdapterConfig, RenderMode } from "../types";
import type { ProviderSubmitContext, ProviderSubmitResult, ProviderPollResult } from "../provider-adapters";
import { jobIdFrom, providerJson, providerMedia, providerRequest } from "./http";

const falBase = "https://queue.fal.run";
const replicateBase = "https://api.replicate.com/v1";

function credential(config: ProviderAdapterConfig, name: string) {
  const env = config.apiKeyEnv || name;
  if (env !== name && !new RegExp("^" + name + "_[A-Z0-9_]+$").test(env)) {
    throw new Error("Use " + name + " or a variable prefixed with " + name + "_.");
  }
  const value = process.env[env]?.trim();
  if (!value) throw new Error("Set " + env + " in the Frameby server environment.");
  return value;
}

const falHeaders = (config: ProviderAdapterConfig) => ({ Authorization: "Key " + credential(config, "FAL_KEY") });
const replicateHeaders = (config: ProviderAdapterConfig) => ({ Authorization: "Bearer " + credential(config, "REPLICATE_API_TOKEN") });

export function adapterFrames(payload: Record<string, unknown>) {
  const frames = Array.isArray(payload.frame_images) ? payload.frame_images as { frame_type: string; image_url: { url: string } }[] : [];
  return {
    first: frames.find((frame) => frame.frame_type === "first_frame")?.image_url.url,
    last: frames.find((frame) => frame.frame_type === "last_frame")?.image_url.url,
  };
}

async function cdnMedia(source: string, domain: string, mode: RenderMode, headers?: Record<string, string>) {
  const url = new URL(source);
  if (url.protocol !== "https:" || url.username || url.password || url.port
    || (url.hostname !== domain && !url.hostname.endsWith("." + domain))) {
    throw new Error("Unexpected provider output host.");
  }
  return providerMedia(await providerRequest(url.href, { headers }), mode === "video" ? "video" : "image",
    mode === "video" ? "video/mp4" : "image/webp");
}

function falRequestPath(jobId: string, model: string) {
  const family = model === "fal/kling-2.1-pro" ? "kling-video" : "flux-pro";
  return falBase + "/fal-ai/" + family + "/requests/" + encodeURIComponent(jobId);
}

export async function submitFal(ctx: ProviderSubmitContext): Promise<ProviderSubmitResult> {
  const { config, plan, finalPrompt, seed, referenceUrls, payload } = ctx;
  const model = plan.rendererInputs.model;
  const { first, last } = adapterFrames(payload);
  let endpoint: string;
  let input: Record<string, unknown>;
  if (plan.mode === "image" && model === "fal/flux-pro-kontext") {
    if (referenceUrls.length !== 1) throw new Error("FLUX Kontext requires one image reference.");
    endpoint = "fal-ai/flux-pro/kontext";
    input = { prompt: finalPrompt, image_url: referenceUrls[0], aspect_ratio: plan.output.effectiveRatio, ...(seed != null ? { seed } : {}) };
  } else if (plan.mode === "video" && model === "fal/kling-2.1-pro") {
    if (!first && last) throw new Error("Kling requires a first frame when a last frame is attached.");
    endpoint = "fal-ai/kling-video/v2.1/pro/" + (first ? "image-to-video" : "text-to-video");
    input = {
      prompt: finalPrompt,
      duration: String(plan.output.effectiveSeconds ?? 5),
      ...(first ? { image_url: first, ...(last ? { tail_image_url: last } : {}) } : { aspect_ratio: plan.output.effectiveRatio }),
    };
  } else {
    throw new Error("This model and render mode have no built-in Fal request mapping.");
  }
  const response = await providerRequest(falBase + "/" + endpoint, providerJson("POST", input, falHeaders(config)), true);
  const job = await response.json().catch(() => null) as { request_id?: string } | null;
  const id = jobIdFrom(job?.request_id);
  return { status: "running", provider: config.id, model, requestId: id, providerJobId: id };
}

export async function pollFal(jobId: string, config: ProviderAdapterConfig, model: string, mode: RenderMode): Promise<ProviderPollResult> {
  const base = falRequestPath(jobId, model);
  const headers = falHeaders(config);
  const state = await (await providerRequest(base + "/status", { headers })).json() as { status: string };
  if (state.status === "IN_QUEUE" || state.status === "IN_PROGRESS") return { status: "running" };
  if (state.status === "CANCELLED" || state.status === "CANCELED") return { status: "cancelled" };
  if (state.status !== "COMPLETED") return { status: "failed", error: "Unexpected Fal job status " + state.status + "." };
  const response = await fetch(base, { headers, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(90_000) });
  if (response.status === 422 || response.status === 400) return { status: "failed", error: "Fal rejected the generation (HTTP " + response.status + ")." };
  if (!response.ok) throw new Error("Unable to retrieve Fal result (HTTP " + response.status + ").");
  const result = await response.json() as { video?: { url: string }; images?: { url: string }[] };
  const url = mode === "video" ? result.video?.url : result.images?.[0]?.url;
  if (!url) return { status: "failed", error: "Fal completed with no media." };
  return { status: "succeeded", mediaUrl: await cdnMedia(url, "fal.media", mode) };
}

export async function cancelFal(jobId: string, config: ProviderAdapterConfig, model: string) {
  const response = await providerRequest(falRequestPath(jobId, model) + "/cancel", { method: "PUT", headers: falHeaders(config) });
  return { cancelled: response.status === 200 };
}

export async function submitReplicate(ctx: ProviderSubmitContext): Promise<ProviderSubmitResult> {
  const { config, plan, finalPrompt, seed, referenceUrls } = ctx;
  const model = plan.rendererInputs.model;
  if (plan.mode !== "image" || model !== "replicate/flux-1.1-pro") {
    throw new Error("This model and render mode have no built-in Replicate request mapping.");
  }
  const response = await providerRequest(replicateBase + "/models/black-forest-labs/flux-1.1-pro/predictions",
    providerJson("POST", { input: {
      prompt: finalPrompt,
      aspect_ratio: plan.output.effectiveRatio,
      ...(seed != null ? { seed } : {}),
      ...(referenceUrls[0] ? { image_prompt: referenceUrls[0] } : {}),
    } }, replicateHeaders(config)), true);
  const job = await response.json().catch(() => null) as { id?: string } | null;
  const id = jobIdFrom(job?.id);
  return { status: "running", provider: config.id, model, requestId: id, providerJobId: id };
}

export async function pollReplicate(jobId: string, config: ProviderAdapterConfig): Promise<ProviderPollResult> {
  const headers = replicateHeaders(config);
  const response = await providerRequest(replicateBase + "/predictions/" + encodeURIComponent(jobId), { headers });
  const job = await response.json() as { status: string; output?: string | string[] };
  if (job.status === "starting" || job.status === "processing") return { status: "running" };
  if (job.status === "canceled") return { status: "cancelled" };
  if (job.status !== "succeeded") return { status: "failed", error: "Replicate prediction " + job.status + "." };
  const url = Array.isArray(job.output) ? job.output[0] : job.output;
  if (!url) return { status: "failed", error: "Replicate completed with no media." };
  return { status: "succeeded", mediaUrl: await cdnMedia(url, "replicate.delivery", "image", headers) };
}

export async function cancelReplicate(jobId: string, config: ProviderAdapterConfig) {
  const response = await providerRequest(replicateBase + "/predictions/" + encodeURIComponent(jobId) + "/cancel",
    { method: "POST", headers: replicateHeaders(config) });
  const job = await response.json() as { status: string };
  return { cancelled: job.status === "canceled" };
}

export async function submitElevenLabs({ config, plan, payload, seed }: ProviderSubmitContext): Promise<ProviderSubmitResult> {
  const model = plan.rendererInputs.model;
  if (plan.mode !== "speech") throw new Error("ElevenLabs supports voiceover rendering.");
  const voice = String(payload.voice || "").replace(/^elevenlabs:/, "");
  const modelId = model.slice(model.indexOf("/") + 1);
  if (!/^[a-zA-Z0-9]{16,32}$/.test(voice) || !/^eleven_[a-z0-9_]+$/.test(modelId)) {
    throw new Error("Set an ElevenLabs voice ID on the shot and an ElevenLabs model such as elevenlabs/eleven_multilingual_v2.");
  }
  const response = await providerRequest("https://api.elevenlabs.io/v1/text-to-speech/" + voice + "?output_format=mp3_44100_128",
    providerJson("POST", { text: payload.input, model_id: modelId, ...(seed != null ? { seed } : {}) },
      { "xi-api-key": credential(config, "ELEVENLABS_API_KEY"), Accept: "audio/mpeg" }), true);
  return {
    status: "succeeded", provider: config.id, model, requestId: response.headers.get("request-id"),
    mediaUrl: await providerMedia(response, "audio", "audio/mpeg"), mediaType: "audio/mpeg",
  };
}
