import { createHash } from "node:crypto";
import type { RenderPlan } from "./types";

export type MockBehavior =
  | "normal"
  | "timeout_before_id"
  | "fail"
  | "delayed_video"
  | "overrun_audio";

export function isMockProviderEnabled(model?: string, explicitProvider?: string): boolean {
  if (explicitProvider === "mock") return true;
  if (model && model.startsWith("mock/")) return true;
  return process.env.FRAMEBY_MOCK_PROVIDER === "1" || process.env.FRAMEBY_MOCK_PROVIDER === "true";
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function aspectDimensions(ratio: string): [number, number] {
  const map: Record<string, [number, number]> = {
    "16:9": [640, 360],
    "4:3": [640, 480],
    "1:1": [512, 512],
    "3:4": [480, 640],
    "9:16": [360, 640],
  };
  return map[ratio] || [640, 360];
}

export function generateMockSvgDataUrl(title: string, subtitle: string, ratio: string, seedHash: string): string {
  const [w, h] = aspectDimensions(ratio);
  const hue = parseInt(seedHash.slice(0, 4), 16) % 360;
  const hue2 = (hue + 52) % 360;
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`,
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">`,
    `<stop offset="0%" stop-color="hsl(${hue}, 38%, 18%)"/>`,
    `<stop offset="100%" stop-color="hsl(${hue2}, 45%, 28%)"/>`,
    `</linearGradient></defs>`,
    `<rect width="${w}" height="${h}" fill="url(#g)"/>`,
    `<rect x="18" y="18" width="${w - 36}" height="${h - 36}" rx="12" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="2"/>`,
    `<circle cx="${Math.round(w * 0.78)}" cy="${Math.round(h * 0.3)}" r="${Math.round(Math.min(w, h) * 0.16)}" fill="hsl(${hue2}, 65%, 62%)" fill-opacity="0.28"/>`,
    `<text x="34" y="64" fill="#f5f1ff" font-family="system-ui, sans-serif" font-size="22" font-weight="700">${escapeXml(title.slice(0, 42))}</text>`,
    `<text x="34" y="94" fill="#cfc6e8" font-family="ui-monospace, monospace" font-size="13">${escapeXml(subtitle.slice(0, 64))}</text>`,
    `<text x="34" y="${h - 34}" fill="#9ee4c8" font-family="ui-monospace, monospace" font-size="12">FRAMEBY MOCK RENDER · ${escapeXml(ratio)} · #${escapeXml(seedHash.slice(0, 8))}</text>`,
    `</svg>`,
  ].join("");
  return `data:image/svg+xml;base64,${Buffer.from(svg, "utf8").toString("base64")}`;
}

/**
 * Generates a real PCM 16-bit mono WAV audio buffer of exact durationSeconds.
 */
export function generateMockWavDataUrl(durationSeconds: number, frequencyHz = 440): string {
  const sampleRate = 8000;
  const numChannels = 1;
  const bitsPerSample = 16;
  const clampedSeconds = Math.max(0.25, Math.min(30, durationSeconds));
  const numSamples = Math.round(sampleRate * clampedSeconds);
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write("RIFF", 0, "ascii");
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8, "ascii");
  buffer.write("fmt ", 12, "ascii");
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * numChannels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(numChannels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write("data", 36, "ascii");
  buffer.writeUInt32LE(dataSize, 40);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const envelope = Math.min(1, i / 400, (numSamples - i) / 400);
    const sample = Math.round(Math.sin(2 * Math.PI * frequencyHz * t) * 4500 * envelope);
    buffer.writeInt16LE(sample, 44 + i * 2);
  }
  return `data:audio/wav;base64,${buffer.toString("base64")}`;
}

/**
 * Minimal valid MP4 container stub (ftyp + moov/mdat placeholder) for mock video downloads.
 */
export function generateMockVideoDataUrl(jobId: string): string {
  // Small valid ISO BMFF ftyp header + free atom embedding jobId so every job produces a unique byte payload
  const tag = Buffer.from(`frameby-mock-video:${jobId}`, "utf8");
  const ftyp = Buffer.from([
    0x00, 0x00, 0x00, 0x14, // size 20
    0x66, 0x74, 0x79, 0x70, // 'ftyp'
    0x69, 0x73, 0x6f, 0x6d, // 'isom'
    0x00, 0x00, 0x02, 0x00, // minor version
    0x69, 0x73, 0x6f, 0x6d, // compatible brand
  ]);
  const freeSize = 8 + tag.byteLength;
  const freeHeader = Buffer.alloc(8);
  freeHeader.writeUInt32BE(freeSize, 0);
  freeHeader.write("free", 4, "ascii");
  const full = Buffer.concat([ftyp, freeHeader, tag]);
  return `data:video/mp4;base64,${full.toString("base64")}`;
}

export function generateMockHtmlMotion(plan: RenderPlan, keyframeCount: number): string {
  const safeCount = Math.max(1, Math.min(4, keyframeCount));
  const duration = Math.max(2, plan.output.requestedSeconds || 4);
  const slides = Array.from({ length: safeCount }, (_, i) => {
    const delay = ((duration / safeCount) * i).toFixed(2);
    return `<img class="slide" style="animation-delay:${delay}s" src="{{KEYFRAME_${i + 1}}}" alt="Keyframe ${i + 1}">`;
  }).join("");
  return [
    "<!doctype html><style>",
    "*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0d0c14;color:#f5f0ff;font:600 14px/1.3 system-ui,sans-serif}",
    `.stage{position:relative;width:100%;height:100%;overflow:hidden}`,
    `.slide{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;opacity:0;animation:seq ${duration}s ease-in-out infinite}`,
    `.veil{position:absolute;inset:0;background:linear-gradient(180deg,#0d0c1433,#0d0c14e0)}`,
    `.copy{position:absolute;left:7%;right:7%;bottom:10%;display:grid;gap:6px}`,
    `.eyebrow{font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:#cbb5ff}`,
    `.title{margin:0;font-size:clamp(18px,4vw,40px);letter-spacing:-.03em}`,
    `@keyframes seq{0%{opacity:0;transform:scale(1.06)}12%{opacity:1}38%{opacity:1;transform:scale(1)}50%{opacity:0}100%{opacity:0}}`,
    "</style>",
    `<div class="stage">${slides}<div class="veil"></div><div class="copy"><span class="eyebrow">Frameby Motion</span><h1 class="title">${escapeXml(plan.nodeTitle)}</h1></div></div>`,
  ].join("");
}

export function mockPreparePrompt(plan: RenderPlan): {
  prompt: string;
  reportedCostUsd: number;
  requestId: string;
} {
  const refSummary = plan.textModelInputs.stills
    .map((still) => `${still.role} (${still.title}${still.selectedView ? ` · ${still.selectedView}` : ""})`)
    .join(", ");
  const prompt = [
    `[Prepared brief for ${plan.nodeTitle}]`,
    plan.textModelInputs.promptPreview.slice(0, 600),
    refSummary ? `Grounded references: ${refSummary}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
  const requestId = `mock_prep_${createHash("sha256").update(`${plan.shotRevision}:${prompt}`).digest("hex").slice(0, 12)}`;
  return { prompt, reportedCostUsd: 0.001, requestId };
}

export function mockSubmitSync(
  plan: RenderPlan,
  finalPrompt: string,
  behavior: MockBehavior = "normal",
  keyframeCount = 1,
): {
  mediaDataUrl?: string;
  html?: string;
  requestId: string;
  reportedCostUsd: number;
  mediaType: string;
  durationSeconds?: number;
} {
  if (behavior === "fail") {
    throw new Error("Mock provider simulated a renderer failure.");
  }
  const digest = createHash("sha256")
    .update(`${plan.shotRevision}:${finalPrompt}:${JSON.stringify(plan.normalizedPayload)}`)
    .digest("hex");
  const requestId = `mock_req_${digest.slice(0, 14)}`;

  if (plan.mode === "speech") {
    const script = String(plan.normalizedPayload.input || "");
    const words = script.trim() ? script.trim().split(/\s+/).length : 4;
    // Allow explicit overrun simulation OR natural word-based duration (~2.5 words/sec)
    const durationSeconds =
      behavior === "overrun_audio"
        ? Number((plan.output.requestedSeconds + 2.5).toFixed(2))
        : Number(Math.max(0.75, words / 2.5).toFixed(2));
    return {
      mediaDataUrl: generateMockWavDataUrl(durationSeconds),
      requestId,
      reportedCostUsd: 0.002,
      mediaType: "audio/wav",
      durationSeconds,
    };
  }

  if (plan.mode === "html" || plan.mode === "html-motion") {
    return {
      html: generateMockHtmlMotion(plan, keyframeCount),
      requestId,
      reportedCostUsd: 0.001,
      mediaType: "text/html",
    };
  }

  if (plan.mode === "logo" || plan.mode === "sketch" || plan.mode === "image") {
    const attachedCount = plan.rendererInputs.items.filter((i) => i.disposition === "attached").length;
    const subtitle = `${plan.rendererInputs.model} · ${attachedCount} ref(s)`;
    return {
      mediaDataUrl: generateMockSvgDataUrl(plan.nodeTitle, subtitle, plan.output.effectiveRatio, digest),
      requestId,
      reportedCostUsd: plan.cost.renderUsd ?? 0.02,
      mediaType: "image/svg+xml",
    };
  }

  return {
    requestId,
    reportedCostUsd: 0.001,
    mediaType: "text/plain",
  };
}

export function mockStartVideoJob(
  plan: RenderPlan,
  finalPrompt: string,
  behavior: MockBehavior = "normal",
): { providerJobId: string; requestId: string; status: "processing" } {
  if (behavior === "fail") {
    throw new Error("Mock video provider rejected the request.");
  }
  const digest = createHash("sha256")
    .update(`${plan.shotRevision}:${finalPrompt}:${Date.now()}:${Math.random()}`)
    .digest("hex");
  const prefix = behavior === "delayed_video" ? "mock_vjob_delay_" : "mock_vjob_";
  return {
    providerJobId: `${prefix}${digest.slice(0, 14)}`,
    requestId: `mock_vreq_${digest.slice(0, 12)}`,
    status: "processing",
  };
}

export function mockPollVideoJob(providerJobId: string, pollAttempt: number, effectiveSeconds: number): {
  status: "processing" | "completed";
  mediaDataUrl?: string;
  reportedCostUsd?: number;
  durationSeconds?: number;
} {
  // delayed_video stays processing on poll 1 and completes on poll >= 2; normal completes on first poll
  const needsMorePolls = providerJobId.startsWith("mock_vjob_delay_") && pollAttempt < 2;
  if (needsMorePolls) {
    return { status: "processing" };
  }
  return {
    status: "completed",
    mediaDataUrl: generateMockVideoDataUrl(providerJobId),
    reportedCostUsd: Number((0.05 * Math.max(1, effectiveSeconds)).toFixed(4)),
    durationSeconds: effectiveSeconds,
  };
}
