export const heygenVoices: readonly string[] = [
  "nadine",
  "tabitha",
  "bram",
  "gareth",
  "noelle",
  "meredith",
  "sabrina",
  "lucian",
  "weston",
  "vincent",
];

export function safeAudio(url: unknown): url is string {
  return typeof url === "string" && (
    /^data:audio\/(?:wav|mpeg|mp3|ogg|webm|mp4|aac|x-wav|x-m4a|flac);base64,/i.test(url) ||
    /^https:\/\//i.test(url) ||
    /^\/api\/media\/asset_[a-f0-9]+$/i.test(url)
  );
}

export function measureAudioDuration(src: string): Promise<number | null> {
  if (typeof Audio === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const audio = new Audio();
    const timer = setTimeout(() => {
      audio.removeAttribute("src");
      resolve(null);
    }, 5000);
    audio.preload = "metadata";
    audio.onloadedmetadata = () => {
      clearTimeout(timer);
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? Number(audio.duration.toFixed(2)) : null;
      audio.removeAttribute("src");
      resolve(dur);
    };
    audio.onerror = () => {
      clearTimeout(timer);
      audio.removeAttribute("src");
      resolve(null);
    };
    audio.src = src;
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(i, i + chunkSize)));
  }
  return btoa(binary);
}

export function pcmToWavDataURL(
  bytes: ArrayBuffer | ArrayLike<number> | Uint8Array,
  sampleRate = 44100,
  channels = 1,
  bitsPerSample = 16,
): string {
  const payload = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const dataSize = payload.byteLength;
  const wav = new Uint8Array(44 + dataSize);
  const view = new DataView(wav.buffer);
  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) wav[offset + i] = str.charCodeAt(i);
  };
  const byteRate = sampleRate * channels * (bitsPerSample / 8);
  const blockAlign = channels * (bitsPerSample / 8);

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Audio format = PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  wav.set(payload, 44);

  return "data:audio/wav;base64," + bytesToBase64(wav);
}

function detectAudioMime(bytes: Uint8Array): string {
  if (bytes.length >= 4) {
    // RIFF....WAVE
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46) return "audio/wav";
    // ID3 or MPEG sync
    if ((bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) ||
        (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)) return "audio/mpeg";
    // OggS
    if (bytes[0] === 0x4f && bytes[1] === 0x67 && bytes[2] === 0x67 && bytes[3] === 0x53) return "audio/ogg";
    // fLaC
    if (bytes[0] === 0x66 && bytes[1] === 0x4c && bytes[2] === 0x61 && bytes[3] === 0x43) return "audio/flac";
  }
  if (bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return "audio/mp4";
  }
  return "";
}

type SpeechJsonPayload = {
  error?: { message?: string } | string;
  audio?: string;
  url?: string;
  data?: { url?: string; b64_json?: string }[];
};

export async function audioResponseToDataURL(response: Response): Promise<string> {
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (contentType.includes("application/json")) {
    const payload = (await response.json().catch(() => null)) as SpeechJsonPayload | null;
    if (payload?.error) {
      const msg = typeof payload.error === "string"
        ? payload.error
        : payload.error.message || "Speech generation failed.";
      throw new Error(msg);
    }
    const candidate = payload?.audio || payload?.url || payload?.data?.[0]?.url ||
      (payload?.data?.[0]?.b64_json ? "data:audio/mpeg;base64," + payload.data[0].b64_json : "");
    if (safeAudio(candidate)) return candidate;
    throw new Error("OpenRouter returned JSON without supported audio data.");
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 32) {
    throw new Error("Speech synthesis returned an empty audio stream.");
  }

  const detected = detectAudioMime(bytes);
  if (contentType.includes("audio/pcm") || contentType.includes("audio/l16") || (!detected && (contentType.includes("octet-stream") || !contentType))) {
    return pcmToWavDataURL(bytes, 44100, 1, 16);
  }
  if (!detected) {
    return pcmToWavDataURL(bytes, 44100, 1, 16);
  }
  return "data:" + detected + ";base64," + bytesToBase64(bytes);
}
