import { z } from "zod";
import { validMutationOrigin } from "@/lib/api/request";
import { animaticFrameRate, maxAnimaticSeconds, maxAnimaticShots } from "@/lib/storyboard/animatic-export";
import { encodeAnimatic, ffmpegAvailable, readAnimaticForm } from "@/lib/storyboard/animatic-ffmpeg";

const headers = { "Cache-Control": "no-store" };
const resolution = z.number().int().min(16).max(1920).refine((n) => n % 2 === 0);
const schema = z.object({
  width: resolution,
  height: resolution,
  clips: z.array(z.object({
    frames: z.number().int().min(1).max(30 * animaticFrameRate),
    source: z.enum(["still", "motion", "video"]),
    voice: z.boolean(),
    transition: z.object({ kind: z.enum(["cut", "crossfade", "fade-black"]), duration: z.number().min(0).max(5) }).optional(),
  })).min(1).max(maxAnimaticShots).refine((clips) => clips.reduce((total, clip) => total + clip.frames, 0) <= maxAnimaticSeconds * animaticFrameRate),
  music: z.object({ volume: z.number().min(0).max(1), duckVolume: z.number().min(0).max(1) }).optional(),
});

export async function GET() {
  return Response.json({ available: await ffmpegAvailable() }, { headers });
}

const encoderState = globalThis as typeof globalThis & { framebyAnimaticEncoding?: boolean };

export async function POST(request: Request) {
  if (!validMutationOrigin(request)) return Response.json({ error: "Invalid export origin." }, { status: 403, headers });
  if (encoderState.framebyAnimaticEncoding) return Response.json({ error: "Another MP4 export is in progress." }, { status: 409, headers });
  encoderState.framebyAnimaticEncoding = true;
  try {
    if (!await ffmpegAvailable()) return Response.json({ error: "Install FFmpeg with H.264 support to export MP4." }, { status: 503, headers });
    const form = await readAnimaticForm(request);
    const metadata = form.get("manifest");
    if (typeof metadata !== "string" || metadata.length > 32_768) throw new Error("Missing animatic metadata.");
    const manifest = schema.safeParse(JSON.parse(metadata));
    if (!manifest.success) throw new Error("Invalid export dimensions, clip metadata, or duration.");
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(600_000)]);
    const file = await encodeAnimatic(form, manifest.data, signal);
    return new Response(file.stream, { headers: { ...headers, "Content-Type": "video/mp4", "Content-Length": String(file.size) } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "MP4 export failed." }, {
      status: error instanceof RangeError ? 413 : 422, headers,
    });
  } finally {
    encoderState.framebyAnimaticEncoding = false;
  }
}
