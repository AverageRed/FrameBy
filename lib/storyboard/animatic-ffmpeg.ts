import { execFile } from "node:child_process";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { promisify } from "node:util";
import { animaticFrameRate as fps, maxAnimaticBytes, type AnimaticManifest } from "./animatic-export";

const exec = promisify(execFile);
const ffmpeg = process.env.FRAMEBY_FFMPEG || "ffmpeg";
const ffprobe = process.env.FRAMEBY_FFPROBE || "ffprobe";
const inputFormats = "mov,matroska,webm,mp3,wav,ogg,aac,flac";
const inputOptions = ["-protocol_whitelist", "file,pipe", "-format_whitelist", inputFormats];
const baseOptions = ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-filter_threads", "1", "-filter_complex_threads", "1"];
const videoEncoding = ["-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p", "-threads", "2"];
const audioEncoding = ["-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2"];

export async function ffmpegAvailable() {
  try {
    const options = { timeout: 4000, maxBuffer: 64 * 1024 };
    const [{ stdout }] = await Promise.all([exec(ffmpeg, ["-hide_banner", "-encoders"], options), exec(ffprobe, ["-version"], options)]);
    return /\blibx264\b/.test(stdout);
  } catch {
    return false;
  }
}

export async function readAnimaticForm(request: Request): Promise<FormData> {
  const type = request.headers.get("content-type") || "";
  if (!type.startsWith("multipart/form-data;")) throw new Error("Expected animatic form data.");
  if (!request.body || Number(request.headers.get("content-length")) > maxAnimaticBytes) throw new RangeError("The animatic exceeds the upload limit.");
  const reader = request.body.getReader();
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxAnimaticBytes) {
      await reader.cancel();
      throw new RangeError("The animatic exceeds the upload limit.");
    }
    parts.push(new Uint8Array(value));
  }
  return new Response(new Blob(parts), { headers: { "Content-Type": type } }).formData();
}

async function writePart(form: FormData, key: string, output: string, signal: AbortSignal) {
  const part = form.get(key);
  if (!(part instanceof Blob) || !part.size) throw new Error("Missing animatic media for " + key + ".");
  await pipeline(Readable.fromWeb(part.stream() as import("node:stream/web").ReadableStream), createWriteStream(output), { signal });
}

async function probeAudio(input: string, signal: AbortSignal): Promise<boolean> {
  const { stdout } = await exec(ffprobe, [
    "-v", "error", ...inputOptions, "-select_streams", "a:0", "-show_entries", "stream=index", "-of", "csv=p=0", input,
  ], { timeout: 15_000, signal, maxBuffer: 64 * 1024 });
  return stdout.trim().length > 0;
}

async function voiceDuration(input: string, signal: AbortSignal, maximum: number) {
  const { stdout } = await exec(ffprobe, [
    "-v", "error", ...inputOptions, "-show_entries", "format=duration", "-of", "csv=p=0", input,
  ], { timeout: 15_000, signal, maxBuffer: 64 * 1024 });
  const duration = Number(stdout.trim());
  return Number.isFinite(duration) && duration > 0 ? Math.min(duration, maximum) : maximum;
}

const time = (frames: number) => String(frames / fps);

export async function encodeAnimatic(form: FormData, manifest: AnimaticManifest, signal: AbortSignal) {
  const directory = await mkdtemp(path.join(os.tmpdir(), "frameby-animatic-"));
  const local = (name: string) => path.join(directory, name);
  const run = async (args: string[]) => {
    try {
      await exec(ffmpeg, [...baseOptions, ...args], { timeout: 180_000, signal, maxBuffer: 128 * 1024 });
    } catch (error) {
      if (signal.aborted) throw error;
      console.error("Animatic encoder failed", (error as { stderr?: string }).stderr?.slice(0, 1200));
      throw new Error("FFmpeg could not encode one of the animatic's media files.");
    }
  };
  const cleanup = () => rm(directory, { recursive: true, force: true });
  try {
    const clips: string[] = [];
    let musicFrame = 0;
    const voicedRanges: string[] = [];
    const { width, height } = manifest;
    for (const [index, clip] of manifest.clips.entries()) {
      const source = local("visual-" + index);
      const duration = time(clip.frames);
      await writePart(form, "visual-" + index, source, signal);
      const sourceOptions = clip.source === "video" ? inputOptions
        : ["-f", "mjpeg", "-framerate", String(fps)];
      const inputs = [...sourceOptions, "-i", source];
      if (clip.voice) {
        const voice = local("voice-" + index);
        await writePart(form, "voice-" + index, voice, signal);
        inputs.push(...inputOptions, "-i", voice);
        const audible = await voiceDuration(voice, signal, clip.frames / fps);
        voicedRanges.push(`gte(t,${time(musicFrame)})*lt(t,${musicFrame / fps + audible})`);
      }
      musicFrame += clip.frames;
      const video = `[0:v]fps=${fps},scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x101016,setsar=1,format=yuv420p,tpad=stop_mode=clone:stop_duration=${duration},trim=end_frame=${clip.frames},setpts=PTS-STARTPTS`;
      const transition = clip.transition;
      const fade = Math.min(clip.frames - 1, Math.round((transition?.duration ?? 0) * fps));
      let videoFilter = video + "[video]";
      if (transition?.kind === "crossfade" && index > 0 && fade > 0) {
        const tail = local("tail.jpg");
        await run(["-sseof", "-" + time(2), "-i", local(clips[index - 1]), "-frames:v", "1", "-update", "1", tail]);
        const tailInput = clip.voice ? 2 : 1;
        inputs.push("-f", "mjpeg", "-i", tail);
        videoFilter = video + "[next];" +
          `[${tailInput}:v]fps=${fps},format=yuv420p,setsar=1,tpad=stop_mode=clone:stop_duration=${duration}[previous];` +
          `[next][previous]blend=all_expr='if(lt(T,${time(fade)}),A*T/${time(fade)}+B*(1-T/${time(fade)}),A)':shortest=1[video]`;
      } else if (transition?.kind === "fade-black" && fade > 0) {
        videoFilter = video + `,fade=t=in:s=0:n=${fade}[video]`;
      }
      const hasVideoAudio = clip.source === "video" && await probeAudio(source, signal);
      const audioInputs = [...(hasVideoAudio ? ["0:a"] : []), ...(clip.voice ? ["1:a"] : [])];
      const silence = "anullsrc=r=48000:cl=stereo";
      const normalize = "aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS";
      const audio = audioInputs.length === 2
        ? `[0:a]${normalize}[original];[1:a]${normalize}[voice];[original][voice]amix=inputs=2:duration=longest:normalize=0`
        : audioInputs.length ? `[${audioInputs[0]}]${normalize}` : silence;
      const muxed = "clip-" + index + ".mp4";
      await run([...inputs, "-filter_complex", videoFilter + ";" + audio +
        `,apad,atrim=duration=${duration}[audio]`,
      "-map", "[video]", "-map", "[audio]", "-t", duration, ...videoEncoding, ...audioEncoding, local(muxed)]);
      clips.push(muxed);
    }
    const list = local("clips.txt");
    await writeFile(list, clips.map((name) => "file '" + name + "'").join("\n"));
    const out = local("animatic.mp4");
    const args = ["-f", "concat", "-safe", "1", "-i", list];
    if (manifest.music) {
      const music = local("music");
      await writePart(form, "music", music, signal);
      const { volume, duckVolume } = manifest.music;
      const gain = voicedRanges.length ? `if(${voicedRanges.join("+")},${duckVolume},${volume})` : String(volume);
      args.push("-stream_loop", "-1", ...inputOptions, "-i", music,
        "-filter_complex", `[1:a]${normalizeMusic(gain)}[bed];[0:a][bed]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.96:level=0[audio]`,
        "-map", "0:v", "-map", "[audio]", "-c:v", "copy", ...audioEncoding);
    } else args.push("-c", "copy");
    await run([...args, "-t", time(musicFrame), "-movflags", "+faststart", out]);
    const { size } = await stat(out);
    const file = createReadStream(out);
    file.once("close", () => { void cleanup(); });
    return {
      size,
      stream: Readable.toWeb(file) as ReadableStream<Uint8Array>,
    };
  } catch (error) {
    await cleanup();
    throw error;
  }
}

function normalizeMusic(gain: string) {
  return `aresample=48000,aformat=sample_fmts=fltp:channel_layouts=stereo,asetpts=PTS-STARTPTS,volume='${gain}':eval=frame`;
}
