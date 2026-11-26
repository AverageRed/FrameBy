import { animaticFrameRate as fps, maxAnimaticBytes, maxAnimaticSeconds, maxAnimaticShots, type AnimaticManifest } from "./animatic-export";
import type { MusicTrack, ShotTransition, StoryNode } from "./types";

type CompositionSampler = { frame: (seconds: number) => Promise<HTMLImageElement>; close: () => void };

export type AnimaticSources = {
  width: number;
  height: number;
  shots: { node: StoryNode; video: string; voice: string; still: string }[];
  music?: MusicTrack | null;
  sample: (node: StoryNode) => Promise<CompositionSampler>;
  image: (src: string) => Promise<HTMLImageElement>;
  draw: (ctx: CanvasRenderingContext2D, element: HTMLImageElement | HTMLVideoElement, width: number, height: number) => void;
  onProgress: (message: string) => void;
};

function jpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Unable to prepare an export frame.")), "image/jpeg", 0.87);
  });
}

async function exportMedia(url: string, kind: "video" | "audio", signal: AbortSignal): Promise<Blob> {
  const response = await fetch(url, { signal, credentials: "same-origin" });
  if (!response.ok) throw new Error("An animatic " + kind + " file could not be downloaded.");
  const blob = await response.blob();
  if (!blob.size) throw new Error("An animatic " + kind + " file is empty.");
  if (blob.size > maxAnimaticBytes) throw new Error("An animatic " + kind + " file exceeds the upload limit.");
  return blob;
}

export async function requestMp4Animatic(sources: AnimaticSources, signal: AbortSignal): Promise<Blob | null> {
  const available = await fetch("/api/exports/animatic", { signal }).then(async (response) =>
    response.ok && Boolean((await response.json()).available)).catch(() => false);
  if (!available) return null;
  const { width, height, shots, music, sample, image, draw, onProgress } = sources;
  const frames = shots.map(({ node }) => Math.max(1, Math.round(node.seconds * fps)));
  if (shots.length > maxAnimaticShots || frames.reduce((sum, value) => sum + value, 0) > maxAnimaticSeconds * fps) {
    throw new Error("Choose a shorter group of up to " + maxAnimaticShots + " shots and " + maxAnimaticSeconds + " seconds.");
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const form = new FormData();
  let bytes = 0;
  const trackBytes = (blob: Blob) => {
    bytes += blob.size;
    if (bytes > maxAnimaticBytes - 65_536) throw new Error("Choose a shorter group. This animatic exceeds the upload limit.");
  };
  const manifest: AnimaticManifest = {
    width, height, clips: [],
    ...(music?.media ? { music: { volume: music.volume ?? 0.35, duckVolume: music.duckVolume ?? 0.12 } } : {}),
  };
  for (const [index, shot] of shots.entries()) {
    signal.throwIfAborted();
    onProgress("Preparing shot " + (index + 1) + " of " + shots.length + "…");
    const { node } = shot;
    const html = node.format === "html" && Boolean(node.html);
    const source = shot.video ? "video" : html && node.htmlMode !== "static" ? "motion" : "still";
    const visual = "visual-" + index;
    if (shot.video) {
      const blob = await exportMedia(shot.video, "video", signal);
      trackBytes(blob);
      form.set(visual, blob, visual);
    } else {
      const still = !html && shot.still ? await image(shot.still) : undefined;
      const composition = html ? await sample(node) : null;
      const images: Blob[] = [];
      try {
        const count = source === "motion" ? frames[index] : 1;
        for (let frame = 0; frame < count; frame++) {
          signal.throwIfAborted();
          ctx.fillStyle = "#101016";
          ctx.fillRect(0, 0, width, height);
          const element = composition ? await composition.frame(frame / fps) : still;
          if (element) draw(ctx, element, width, height);
          else {
            ctx.font = "26px system-ui";
            ctx.textAlign = "center";
            ctx.fillStyle = "#f0eef5";
            ctx.fillText(node.title, width / 2, height / 2, width * 0.8);
          }
          const blob = await jpeg(canvas);
          trackBytes(blob);
          images.push(blob);
        }
      } finally {
        composition?.close();
      }
      form.set(visual, new Blob(images, { type: "video/x-motion-jpeg" }), visual);
    }
    if (shot.voice) {
      const blob = await exportMedia(shot.voice, "audio", signal);
      trackBytes(blob);
      form.set("voice-" + index, blob, "voice-" + index);
    }
    manifest.clips.push({ source, frames: frames[index], voice: Boolean(shot.voice), transition: node.transition });
  }
  if (music?.media) {
    const blob = await exportMedia(music.media, "audio", signal);
    trackBytes(blob);
    form.set("music", blob, "music");
  }
  form.set("manifest", JSON.stringify(manifest));
  onProgress("Encoding H.264 MP4…");
  const response = await fetch("/api/exports/animatic", { method: "POST", body: form, signal });
  if (response.status === 503) return null;
  if (!response.ok) {
    const result = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(result?.error || "MP4 encoding failed.");
  }
  return response.blob();
}

export async function recordBrowserAnimatic(sources: AnimaticSources, videoFrom: (src: string) => Promise<HTMLVideoElement>): Promise<Blob> {
  const { shots, width, height, onProgress, music: musicTrack, draw } = sources;
  type AnimaticAsset = {
    element?: HTMLImageElement | HTMLVideoElement;
    html?: CompositionSampler;
    video?: HTMLVideoElement;
    seconds: number;
    title: string;
    voice?: HTMLAudioElement;
  };
  let stream: MediaStream | undefined, recorder: MediaRecorder | undefined, audioCtx: AudioContext | undefined;
  const assets: AnimaticAsset[] = [];
  try {
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    const hasAudio = shots.some((shot) => shot.video || shot.voice) || Boolean(musicTrack?.media);
    const audioDest = hasAudio ? (audioCtx = new AudioContext()).createMediaStreamDestination() : undefined;
    if (audioCtx) await audioCtx.resume();
    let musicEl: HTMLAudioElement | undefined;
    let musicGain: GainNode | undefined;
    if (musicTrack?.media && audioCtx && audioDest) {
      musicEl = new Audio();
      if (/^https:/i.test(musicTrack.media)) musicEl.crossOrigin = "anonymous";
      musicEl.src = musicTrack.media;
      musicEl.loop = true;
      musicEl.preload = "auto";
      musicGain = audioCtx.createGain();
      musicGain.gain.value = musicTrack.volume ?? 0.35;
      audioCtx.createMediaElementSource(musicEl).connect(musicGain).connect(audioDest);
    }
    onProgress("Preparing animatic…");
    for (const { node: n, video: src, still, voice } of shots) {
      const asset: AnimaticAsset & { transition?: ShotTransition } = { seconds: n.seconds, title: n.title, transition: n.transition };
      assets.push(asset);
      if (src) {
        asset.video = await videoFrom(src);
        asset.element = asset.video;
        if (audioCtx && audioDest) {
          audioCtx.createMediaElementSource(asset.video).connect(audioDest);
          asset.video.muted = false;
        }
      } else if (n.format === "html" && n.html) asset.html = await sources.sample(n);
      else if (still) asset.element = await sources.image(still);
      if (voice && audioCtx && audioDest) {
        asset.voice = new Audio();
        if (/^https:/i.test(voice)) asset.voice.crossOrigin = "anonymous";
        asset.voice.src = voice;
        asset.voice.preload = "auto";
        audioCtx.createMediaElementSource(asset.voice).connect(audioDest);
      }
    }
    const mime = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
    const canvasStream = canvas.captureStream(24);
    stream = new MediaStream([...canvasStream.getVideoTracks(), ...(audioDest?.stream.getAudioTracks() ?? [])]);
    recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: Blob[] = [];
    recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
    const done = new Promise<void>((resolve, reject) => {
      recorder!.onstop = () => resolve(); recorder!.onerror = (event) => reject(event.error);
    });
    void done.catch(() => {});
    const paint = (asset: AnimaticAsset, element = asset.element, alpha = 1) => {
      ctx.save();
      ctx.fillStyle = "#101016";
      ctx.fillRect(0, 0, width, height);
      ctx.globalAlpha = Math.min(1, Math.max(0, alpha));
      if (element) draw(ctx, element, width, height);
      else {
        ctx.fillStyle = "#f0eef5";
        ctx.textAlign = "center";
        ctx.font = "26px system-ui";
        ctx.fillText(asset.title, width / 2, height / 2, width * 0.8);
      }
      ctx.restore();
    };
    if (document.hidden) throw new Error("Keep the editor tab visible while recording.");
    paint(assets[0], assets[0].html ? await assets[0].html.frame(0) : undefined);
    recorder.start();
    if (musicEl) await musicEl.play().catch(() => {});
    onProgress("Recording animatic in real time. Keep this tab visible.");
    let backgrounded = false;
    const onVisibility = () => { if (document.hidden) backgrounded = true; };
    document.addEventListener("visibilitychange", onVisibility);
    try {
      for (const asset of assets as (AnimaticAsset & { transition?: ShotTransition })[]) {
        if (musicGain && musicTrack) {
          musicGain.gain.value = asset.voice ? (musicTrack.duckVolume ?? 0.12) : (musicTrack.volume ?? 0.35);
        }
        await Promise.all([asset.video?.play(), asset.voice?.play()]);
        const start = performance.now();
        const transKind = asset.transition?.kind || "cut";
        const transDur = asset.transition?.duration || 0.4;
        for (;;) {
          if (backgrounded) throw new Error("Recording stopped because the editor tab was hidden.");
          const seconds = (performance.now() - start) / 1000;
          if (seconds >= asset.seconds) break;
          const alpha = transKind !== "cut" && seconds < transDur ? seconds / Math.max(0.05, transDur) : 1;
          paint(asset, asset.html ? await asset.html.frame(seconds) : undefined, alpha);
          await new Promise<void>((resolve) => window.setTimeout(resolve, 1000 / 24));
        }
        asset.video?.pause();
        asset.voice?.pause();
      }
    } finally {
      musicEl?.pause();
      document.removeEventListener("visibilitychange", onVisibility);
    }
    recorder.stop(); await done;
    const type = recorder.mimeType || "video/webm";
    return new Blob(chunks, { type });
  } finally {
    if (recorder?.state === "recording") recorder.stop();
    stream?.getTracks().forEach((track) => track.stop());
    void audioCtx?.close().catch(() => {});
    for (const asset of assets) {
      asset.html?.close();
      for (const media of [asset.video, asset.voice]) {
        media?.pause();
        media?.removeAttribute("src");
        media?.load();
      }
    }
  }
}
