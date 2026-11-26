import type { MusicTrack, PlotBoard, ShotTransition } from "./types";

export type ExportEntry = {
  name: string;
  data: string | Uint8Array;
};

export type GifFrameInput = {
  rgba: Uint8ClampedArray | Uint8Array;
  seconds?: number;
};

export type SlideshowSlide = {
  number?: string;
  title?: string;
  camera?: string;
  cameraMove?: string;
  transition?: ShotTransition;
  prompt?: string;
  speechText?: string;
  seconds?: number;
  image?: string;
  video?: string;
  ratio?: string;
  html?: string;
  audio?: string;
};

export type SaveEntriesOptions = {
  preferFolder?: boolean;
  downloadBlob: (blob: Blob, filename: string) => void;
};

export type SaveEntriesResult = {
  method: "folder" | "zip";
  count: number;
};

type FileSystemWritable = {
  write: (data: string | Uint8Array<ArrayBuffer>) => Promise<void>;
  close: () => Promise<void>;
};

type FileSystemFileHandleLike = {
  createWritable: () => Promise<FileSystemWritable>;
};

type FileSystemDirectoryHandleLike = {
  getDirectoryHandle: (name: string, options?: { create?: boolean }) => Promise<FileSystemDirectoryHandleLike>;
  getFileHandle: (name: string, options?: { create?: boolean }) => Promise<FileSystemFileHandleLike>;
};

type DirectoryPickerWindow = Window & {
  showDirectoryPicker?: (options?: { mode?: "read" | "readwrite" }) => Promise<FileSystemDirectoryHandleLike>;
};

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array<ArrayBuffer> } | null {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith("data:")) return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const meta = dataUrl.slice(5, comma);
  const body = dataUrl.slice(comma + 1);
  const mime = meta.split(";")[0] || "application/octet-stream";
  if (/;base64/i.test(meta)) {
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime, bytes };
  }
  const text = decodeURIComponent(body);
  return { mime, bytes: new TextEncoder().encode(text) };
}

export function buildZipBlob(entries: ExportEntry[]): Blob {
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [];
  const central: BlobPart[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const data = typeof entry.data === "string" ? encoder.encode(entry.data) : new Uint8Array(entry.data);
    const crc = crc32(data);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    local.set(nameBytes, 30);

    parts.push(local, data);

    const cdr = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdr.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdr.set(nameBytes, 46);

    central.push(cdr);
    offset += local.length + data.length;
  }

  let centralSize = 0;
  for (const c of central) {
    if (c instanceof Uint8Array) centralSize += c.length;
  }

  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...parts, ...central, eocd], { type: "application/zip" });
}

export async function saveEntriesToLocalFolderOrZip(
  loadEntries: () => Promise<ExportEntry[]>,
  folderName: string,
  { preferFolder = true, downloadBlob }: SaveEntriesOptions,
): Promise<SaveEntriesResult> {
  const pickerWindow = typeof window !== "undefined" ? (window as DirectoryPickerWindow) : null;
  let rootDir: FileSystemDirectoryHandleLike | undefined;
  if (preferFolder && pickerWindow?.showDirectoryPicker) {
    try {
      rootDir = await pickerWindow.showDirectoryPicker({ mode: "readwrite" });
    } catch (error: unknown) {
      if (error instanceof Error && error.name === "AbortError") throw error;
    }
  }
  const entries = await loadEntries();
  if (rootDir) {
    const targetDir = await rootDir.getDirectoryHandle(folderName, { create: true });
    for (const entry of entries) {
      const segments = entry.name.split("/").filter(Boolean);
      const fileName = segments.pop();
      if (!fileName) continue;
      let dir = targetDir;
      for (const seg of segments) {
        dir = await dir.getDirectoryHandle(seg, { create: true });
      }
      const handle = await dir.getFileHandle(fileName, { create: true });
      const writable = await handle.createWritable();
      await writable.write(typeof entry.data === "string" ? entry.data : new Uint8Array(entry.data));
      await writable.close();
    }
    return { method: "folder", count: entries.length };
  }
  const blob = buildZipBlob(entries);
  downloadBlob(blob, folderName + ".zip");
  return { method: "zip", count: entries.length };
}

// 256-color palette: 216 (6x6x6) RGB cube + 40 grayscale ramp
function buildGifPalette(): Uint8Array<ArrayBuffer> {
  const palette = new Uint8Array(256 * 3);
  let idx = 0;
  for (let r = 0; r < 6; r++) {
    for (let g = 0; g < 6; g++) {
      for (let b = 0; b < 6; b++) {
        palette[idx++] = Math.round((r * 255) / 5);
        palette[idx++] = Math.round((g * 255) / 5);
        palette[idx++] = Math.round((b * 255) / 5);
      }
    }
  }
  for (let i = 0; i < 40; i++) {
    const v = Math.round((i * 255) / 39);
    palette[idx++] = v;
    palette[idx++] = v;
    palette[idx++] = v;
  }
  return palette;
}

function quantizeRGBA(rgba: Uint8ClampedArray | Uint8Array): Uint8Array<ArrayBuffer> {
  const pixels = rgba.length >>> 2;
  const indexed = new Uint8Array(pixels);
  for (let i = 0, p = 0; i < pixels; i++, p += 4) {
    const r = rgba[p];
    const g = rgba[p + 1];
    const b = rgba[p + 2];
    const maxC = Math.max(r, g, b);
    const minC = Math.min(r, g, b);
    if (maxC - minC < 10) {
      const lum = Math.round(((r + g + b) / 3 / 255) * 39);
      indexed[i] = 216 + lum;
    } else {
      const ri = Math.round((r * 5) / 255);
      const gi = Math.round((g * 5) / 255);
      const bi = Math.round((b * 5) / 255);
      indexed[i] = ri * 36 + gi * 6 + bi;
    }
  }
  return indexed;
}

function lzwEncode(indexed: Uint8Array, minCodeSize = 8): Uint8Array<ArrayBuffer> {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  const output: number[] = [];
  let bitBuf = 0;
  let bitCount = 0;

  const writeBits = (code: number, size: number) => {
    bitBuf |= code << bitCount;
    bitCount += size;
    while (bitCount >= 8) {
      output.push(bitBuf & 0xff);
      bitBuf >>>= 8;
      bitCount -= 8;
    }
  };

  let codeSize = minCodeSize + 1;
  let nextCode = eoiCode + 1;
  let table = new Map<number, number>();

  const reset = () => {
    table = new Map<number, number>();
    codeSize = minCodeSize + 1;
    nextCode = eoiCode + 1;
  };

  writeBits(clearCode, codeSize);
  let prefix = indexed[0] ?? 0;

  for (let i = 1; i < indexed.length; i++) {
    const k = indexed[i];
    const key = (prefix << 8) | k;
    const hit = table.get(key);
    if (hit !== undefined) {
      prefix = hit;
    } else {
      writeBits(prefix, codeSize);
      if (nextCode < 4096) {
        table.set(key, nextCode++);
        if (nextCode > 1 << codeSize && codeSize < 12) codeSize++;
      } else {
        writeBits(clearCode, codeSize);
        reset();
      }
      prefix = k;
    }
  }

  writeBits(prefix, codeSize);
  writeBits(eoiCode, codeSize);
  if (bitCount > 0) output.push(bitBuf & 0xff);

  // Split into <= 255 byte GIF data sub-blocks
  const blocks: number[] = [];
  for (let i = 0; i < output.length; i += 255) {
    const slice = output.slice(i, i + 255);
    blocks.push(slice.length, ...slice);
  }
  blocks.push(0); // block terminator
  return new Uint8Array(blocks);
}

export function encodeGifFrames(frames: GifFrameInput[], width: number, height: number): Blob {
  const palette = buildGifPalette();
  const chunks: BlobPart[] = [];
  const header = new Uint8Array([
    0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
    width & 0xff, (width >> 8) & 0xff,
    height & 0xff, (height >> 8) & 0xff,
    0xf7, // Global Color Table flag (1), color res (7), sort (0), GCT size (7 => 256)
    0x00, // background color index
    0x00, // pixel aspect ratio
  ]);
  chunks.push(header, palette);

  // Netscape 2.0 Application Extension (infinite loop)
  chunks.push(new Uint8Array([
    0x21, 0xff, 0x0b,
    0x4e, 0x45, 0x54, 0x53, 0x43, 0x41, 0x50, 0x45, 0x32, 0x2e, 0x30,
    0x03, 0x01, 0x00, 0x00, 0x00,
  ]));

  for (const frame of frames) {
    const delayCs = Math.max(20, Math.min(1500, Math.round((Number(frame.seconds) || 2) * 100)));
    // Graphic Control Extension
    chunks.push(new Uint8Array([
      0x21, 0xf9, 0x04,
      0x04, // disposal method 1
      delayCs & 0xff, (delayCs >> 8) & 0xff,
      0x00, 0x00,
    ]));
    // Image Descriptor
    chunks.push(new Uint8Array([
      0x2c,
      0x00, 0x00, 0x00, 0x00,
      width & 0xff, (width >> 8) & 0xff,
      height & 0xff, (height >> 8) & 0xff,
      0x00, // no local color table
    ]));
    const minCodeSize = 8;
    chunks.push(new Uint8Array([minCodeSize]));
    chunks.push(lzwEncode(quantizeRGBA(frame.rgba), minCodeSize));
  }

  chunks.push(new Uint8Array([0x3b])); // GIF trailer
  return new Blob(chunks, { type: "image/gif" });
}

const HTML_ESCAPE_MAP: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (c) => HTML_ESCAPE_MAP[c] ?? c);
}

export function buildHtmlSlideshow(
  slides: SlideshowSlide[],
  { title = "Storyboard Slideshow", plot = {}, musicTrack = null }: { title?: string; plot?: Partial<PlotBoard>; musicTrack?: MusicTrack | null } = {},
): string {
  const safeSlides = slides.map((s, idx) => ({
    index: idx + 1,
    number: s.number || String(idx + 1).padStart(2, "0"),
    title: s.title || "Untitled frame",
    camera: s.camera || "",
    cameraMove: s.cameraMove || "Static",
    transition: s.transition || { kind: "cut", duration: 0 },
    prompt: s.prompt || "",
    speechText: s.speechText || "",
    seconds: Number(s.seconds) || 2,
    image: s.image || "",
    video: s.video || "",
    ratio: /^[1-9]\d*:[1-9]\d*$/.test(s.ratio || "") ? s.ratio!.replace(":", " / ") : "16 / 9",
    html: s.html || "",
    audio: s.audio || "",
  }));

  const payload = JSON.stringify(safeSlides).replace(/</g, "\\u003c");
  const musicPayload = JSON.stringify(musicTrack ?? null).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(title)} · Slideshow</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#101016;color:#f0eef5;font:14px/1.5 system-ui,-apple-system,sans-serif;min-height:100dvh;display:grid;grid-template-rows:auto 1fr auto}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 18px;border-bottom:1px solid #2b2938;background:#171620}
header h1{margin:0;font-size:16px}
.theme{color:#a4a2b2;font-size:12px;max-width:55vw;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
main{display:grid;place-items:center;padding:18px}
.stage{width:min(960px,100%);display:grid;gap:12px}
.frame{aspect-ratio:16/9;background:#0a0910;border:1px solid #2f2d3e;border-radius:12px;overflow:hidden;display:grid;place-items:center;position:relative}
.frame img,.frame video{width:100%;height:100%;object-fit:contain;display:block}
.frame iframe{width:100%;height:100%;border:0}
.frame.trans-crossfade{animation:xfade var(--trans-dur,.4s) ease}
.frame.trans-fade-black{animation:fadeblk var(--trans-dur,.5s) ease}
@keyframes xfade{from{opacity:.15}to{opacity:1}}
@keyframes fadeblk{0%{opacity:0;filter:brightness(0)}45%{opacity:.2;filter:brightness(.15)}100%{opacity:1;filter:brightness(1)}}
.mv-push-in{animation:kb-push var(--shot-dur,3s) ease-out forwards}
.mv-pull-out{animation:kb-pull var(--shot-dur,3s) ease-out forwards}
.mv-pan-left{animation:kb-panl var(--shot-dur,3s) linear forwards}
.mv-pan-right{animation:kb-panr var(--shot-dur,3s) linear forwards}
.mv-tilt-up{animation:kb-tiltu var(--shot-dur,3s) linear forwards}
.mv-tilt-down{animation:kb-tiltd var(--shot-dur,3s) linear forwards}
.mv-handheld{animation:kb-hand 1.8s ease-in-out infinite alternate}
@keyframes kb-push{from{transform:scale(1)}to{transform:scale(1.12)}}
@keyframes kb-pull{from{transform:scale(1.12)}to{transform:scale(1)}}
@keyframes kb-panl{from{transform:scale(1.08) translateX(3%)}to{transform:scale(1.08) translateX(-3%)}}
@keyframes kb-panr{from{transform:scale(1.08) translateX(-3%)}to{transform:scale(1.08) translateX(3%)}}
@keyframes kb-tiltu{from{transform:scale(1.08) translateY(3%)}to{transform:scale(1.08) translateY(-3%)}}
@keyframes kb-tiltd{from{transform:scale(1.08) translateY(-3%)}to{transform:scale(1.08) translateY(3%)}}
@keyframes kb-hand{0%{transform:scale(1.04) translate(-1%,.5%) rotate(-.4deg)}100%{transform:scale(1.04) translate(1%,-.5%) rotate(.4deg)}}
.subtitles{position:absolute;left:6%;right:6%;bottom:14px;text-align:center;pointer-events:none}
.subtitles span{display:inline-block;background:#0a0910cc;color:#fff;padding:4px 12px;border-radius:6px;font-size:14px;backdrop-filter:blur(4px)}
.caption{display:flex;flex-wrap:wrap;gap:8px;align-items:baseline;justify-content:space-between}
.caption h2{margin:0;font-size:18px}
.meta{color:#a4a2b2;font-size:12px}
.prompt{color:#c9c5d8;font-size:13px;margin:0}
footer{display:flex;align-items:center;gap:8px;padding:12px 18px;border-top:1px solid #2b2938;background:#171620;flex-wrap:wrap}
button{background:#23222e;color:#f0eef5;border:1px solid #383549;border-radius:7px;padding:7px 12px;cursor:pointer;font:inherit;font-weight:600}
button.primary{background:#b9a7ff;color:#181226;border-color:#b9a7ff}
.dots{display:flex;gap:5px;margin-left:auto;flex-wrap:wrap}
.dots button{width:10px;height:10px;padding:0;border-radius:99px}
.dots button.active{width:24px;background:#b9a7ff}
</style>
</head>
<body>
<header>
  <h1>${escapeHtml(title)}</h1>
  ${plot?.theme ? `<span class="theme">${escapeHtml(plot.theme)}</span>` : ""}
</header>
<main>
  <div class="stage">
    <div class="frame" id="frame"></div>
    <div class="caption">
      <h2 id="title"></h2>
      <span class="meta" id="meta"></span>
    </div>
    <p class="prompt" id="prompt"></p>
  </div>
</main>
<footer>
  <button type="button" id="prev">Prev</button>
  <button type="button" class="primary" id="play">Pause</button>
  <button type="button" id="next">Next</button>
  <span class="meta" id="counter"></span>
  <div class="dots" id="dots"></div>
</footer>
<audio id="voice" preload="auto"></audio>
<audio id="music" preload="auto" loop></audio>
<script>
const slides = ${payload};
const musicTrack = ${musicPayload};
const compositionCsp = ${JSON.stringify(`<!doctype html><meta http-equiv="Content-Security-Policy" content="sandbox; default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">`)};
let index = 0, playing = true, timer = null, video = null, remaining = 0, started = 0;
const frame = document.getElementById("frame"), titleEl = document.getElementById("title"), metaEl = document.getElementById("meta"), promptEl = document.getElementById("prompt"), counterEl = document.getElementById("counter"), dotsEl = document.getElementById("dots"), playBtn = document.getElementById("play"), voice = document.getElementById("voice"), music = document.getElementById("music");
if (musicTrack && musicTrack.media) { music.src = musicTrack.media; music.volume = musicTrack.volume ?? 0.35; }
function updateDucking() {
  if (!musicTrack || !musicTrack.media) return;
  const speaking = playing && voice.hasAttribute("src") && !voice.paused && !voice.ended;
  music.volume = speaking ? (musicTrack.duckVolume ?? 0.12) : (musicTrack.volume ?? 0.35);
}
voice.addEventListener("play", updateDucking);
voice.addEventListener("pause", updateDucking);
voice.addEventListener("ended", updateDucking);
function moveClass(move) {
  const slug = String(move || "").toLowerCase().replace(/[^a-z]+/g, "-");
  return slug && slug !== "static" ? "mv-" + slug : "";
}
function render() {
  clearTimeout(timer);
  const s = slides[index];
  if (!s) return;
  frame.innerHTML = "";
  frame.className = "frame";
  if (s.transition && s.transition.kind && s.transition.kind !== "cut") {
    void frame.offsetWidth;
    frame.style.setProperty("--trans-dur", (s.transition.duration || 0.45) + "s");
    frame.classList.add("trans-" + s.transition.kind);
  }
  frame.style.setProperty("--shot-dur", s.seconds + "s");
  frame.style.aspectRatio = s.ratio;
  const [wide, tall] = s.ratio.split(" / ").map(Number);
  frame.style.width = "min(100%, " + 67 * wide / tall + "vh)";
  frame.style.marginInline = "auto";
  video = null;
  remaining = s.seconds * 1000;
  if (s.html) {
    const f = document.createElement("iframe");
    f.setAttribute("sandbox", "");
    f.srcdoc = compositionCsp + s.html;
    frame.appendChild(f);
  } else if (s.video) {
    video = document.createElement("video");
    video.playsInline = true;
    video.src = s.video;
    frame.appendChild(video);
  } else if (s.image) {
    const img = document.createElement("img");
    img.src = s.image;
    img.alt = s.title;
    const mc = moveClass(s.cameraMove);
    if (mc) img.className = mc;
    frame.appendChild(img);
  } else {
    frame.textContent = s.title;
  }
  if (s.speechText) {
    const sub = document.createElement("div");
    sub.className = "subtitles";
    const span = document.createElement("span");
    span.textContent = s.speechText;
    sub.appendChild(span);
    frame.appendChild(sub);
  }
  titleEl.textContent = s.number + " · " + s.title;
  metaEl.textContent = [s.camera, s.cameraMove !== "Static" ? s.cameraMove : "", s.transition && s.transition.kind !== "cut" ? s.transition.kind : "", s.seconds + "s"].filter(Boolean).join(" · ");
  promptEl.textContent = s.prompt || "";
  counterEl.textContent = (index + 1) + " / " + slides.length;
  playBtn.textContent = playing ? "Pause" : "Play";
  dotsEl.innerHTML = "";
  slides.forEach((_, i) => {
    const b = document.createElement("button");
    if (i === index) b.className = "active";
    b.onclick = () => { index = i; render(); };
    dotsEl.appendChild(b);
  });
  voice.pause();
  if (s.audio) voice.src = s.audio;
  else voice.removeAttribute("src");
  transport();
}
function transport() {
  clearTimeout(timer);
  playBtn.textContent = playing ? "Pause" : "Play";
  if (playing) {
    if (voice.hasAttribute("src")) voice.play().catch(() => {});
    if (musicTrack && musicTrack.media) music.play().catch(() => {});
    if (video) video.play().catch(() => {});
    updateDucking();
    started = performance.now();
    timer = setTimeout(() => {
      if (index + 1 < slides.length) { index++; render(); }
      else { playing = false; remaining = 0; transport(); }
    }, remaining);
  } else {
    voice.pause();
    music.pause();
    if (video) video.pause();
  }
}
document.getElementById("prev").onclick = () => { index = (index - 1 + slides.length) % slides.length; render(); };
document.getElementById("next").onclick = () => { index = (index + 1) % slides.length; render(); };
playBtn.onclick = () => {
  if (playing) remaining = Math.max(0, remaining - (performance.now() - started));
  playing = !playing;
  if (playing && !remaining) render();
  else transport();
};
window.addEventListener("keydown", (e) => {
  if (e.key === "ArrowRight") document.getElementById("next").click();
  else if (e.key === "ArrowLeft") document.getElementById("prev").click();
  else if (e.key === " ") { e.preventDefault(); playBtn.click(); }
});
render();
</script>
</body>
</html>`;
}

/** Encodes rasterized contact-sheet pages as a PDF using their browser JPEG bytes. */
export function buildContactSheetPdf(
  pages: { image: string; width: number; height: number }[],
  { width, height } = { width: 612, height: 792 },
): Blob {
  const encoder = new TextEncoder();
  const chunks: BlobPart[] = [];
  const offsets = [0];
  let offset = 0;
  const append = (part: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof part === "string" ? encoder.encode(part) : part;
    chunks.push(bytes);
    offset += bytes.byteLength;
  };
  const object = (id: number, ...parts: (string | Uint8Array<ArrayBuffer>)[]) => {
    offsets[id] = offset;
    append(id + " 0 obj\n");
    for (const part of parts) append(part);
    append("\nendobj\n");
  };
  append("%PDF-1.4\n");
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, "<< /Type /Pages /Count " + pages.length + " /Kids [" + pages.map((_, i) => (3 + i * 3) + " 0 R").join(" ") + "] >>");
  for (const [i, page] of pages.entries()) {
    const id = 3 + i * 3;
    const image = dataUrlToBytes(page.image);
    if (!image || image.mime !== "image/jpeg") throw new Error("Could not encode a contact-sheet page.");
    object(id, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + width + " " + height + "] /Resources << /XObject << /Sheet " + (id + 1) + " 0 R >> >> /Contents " + (id + 2) + " 0 R >>");
    object(id + 1, "<< /Type /XObject /Subtype /Image /Width " + page.width + " /Height " + page.height +
      " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + image.bytes.length + " >>\nstream\n", image.bytes, "\nendstream");
    const contents = `q ${width} 0 0 ${height} 0 0 cm /Sheet Do Q\n`;
    object(id + 2, "<< /Length " + contents.length + " >>\nstream\n" + contents + "endstream");
  }
  const xref = offset;
  append("xref\n0 " + offsets.length + "\n0000000000 65535 f \n");
  offsets.slice(1).forEach((start) => append(String(start).padStart(10, "0") + " 00000 n \n"));
  append("trailer\n<< /Size " + offsets.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
  return new Blob(chunks, { type: "application/pdf" });
}
