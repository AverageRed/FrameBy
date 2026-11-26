import { animaticFrameRate as rate } from "./animatic-export";

export type EditClip = {
  name: string;
  frames: number;
  source?: string;
  voice?: string;
  voiceFrames?: number;
};
export type EditTimeline = {
  name: string;
  width: number;
  height: number;
  clips: EditClip[];
  markers: number[];
  music?: { source: string; name: string; frames: number };
};

const rational = (value: number) => ({ OTIO_SCHEMA: "RationalTime.1", rate, value });
const range = (frames: number, start = 0) => ({ OTIO_SCHEMA: "TimeRange.1", duration: rational(frames), start_time: rational(start) });
const basic = (name: string) => ({ name, metadata: {}, effects: [], markers: [], enabled: true });
const gap = (name: string, frames: number) => ({ OTIO_SCHEMA: "Gap.1", ...basic(name), source_range: range(frames) });
const clip = (name: string, source: string, frames: number) => ({
  OTIO_SCHEMA: "Clip.2", ...basic(name), source_range: range(frames), active_media_reference_key: "DEFAULT_MEDIA",
  media_references: { DEFAULT_MEDIA: { OTIO_SCHEMA: "ExternalReference.1", name, target_url: source, available_range: range(frames), metadata: {} } },
});
const track = (name: string, kind: "Audio" | "Video", children: object[]) => ({
  OTIO_SCHEMA: "Track.1", ...basic(name), kind, source_range: null, children,
});

export function buildOtio(edit: EditTimeline): string {
  const picture = edit.clips.map((shot) => shot.source ? clip(shot.name, shot.source, shot.frames) : gap(shot.name, shot.frames));
  const usesVoice = edit.clips.some((shot) => shot.voice);
  const narration = usesVoice ? edit.clips.flatMap((shot) => {
    if (!shot.voice) return [gap("", shot.frames)];
    const duration = Math.min(shot.frames, shot.voiceFrames ?? shot.frames);
    const pad = shot.frames - duration;
    return [clip(shot.name + " voiceover", shot.voice, duration), ...(pad ? [gap("", pad)] : [])];
  }) : [];
  return JSON.stringify({
    OTIO_SCHEMA: "Timeline.1", name: edit.name, metadata: {}, global_start_time: rational(0),
    tracks: {
      OTIO_SCHEMA: "Stack.1", ...basic("tracks"), source_range: null,
      children: [
        track("Picture", "Video", picture),
        ...(usesVoice ? [track("Voiceover", "Audio", narration)] : []),
        ...(edit.music ? [track("Music", "Audio", [clip(edit.music.name, edit.music.source, edit.music.frames)])] : []),
      ],
      markers: edit.markers.map((frame) => ({
        OTIO_SCHEMA: "Marker.2", name: "Beat", color: "BLUE", metadata: {}, marked_range: range(0, frame),
      })),
    },
  }, null, 2) + "\n";
}

export function buildFcpxml(edit: EditTimeline): string {
  const escape = (value: string) => value.replace(/[&<>"']/g, (char) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]!).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
  const time = (frames: number) => frames ? frames + "/" + rate + "s" : "0s";
  const assets: string[] = [];
  const music = edit.music;
  if (music) {
    assets.push(`<asset id="music" name="${escape(music.name)}" start="0s" duration="${time(music.frames)}" hasAudio="1" audioSources="1"><media-rep kind="original-media" src="${escape(music.source)}"/></asset>`);
  }
  let cursor = 0;
  const spine = edit.clips.map((shot, index) => {
    const sourceId = "v" + (index + 1);
    const voiceId = "a" + (index + 1);
    const name = escape(shot.name);
    const position = cursor;
    cursor += shot.frames;
    const duration = time(shot.frames);
    const voiceDuration = time(Math.min(shot.frames, shot.voiceFrames ?? shot.frames));
    if (shot.source) assets.push(`<asset id="${sourceId}" name="${name}" start="0s" duration="${duration}" hasVideo="1" format="r1"><media-rep kind="original-media" src="${escape(shot.source)}"/></asset>`);
    if (shot.voice) assets.push(`<asset id="${voiceId}" name="${name} voiceover" start="0s" duration="${voiceDuration}" hasAudio="1" audioSources="1"><media-rep kind="original-media" src="${escape(shot.voice)}"/></asset>`);
    const voice = shot.voice ? `<asset-clip ref="${voiceId}" lane="-1" offset="0s" start="0s" duration="${voiceDuration}" audioRole="dialogue"/>` : "";
    const musicClip = index === 0 && music
      ? `<asset-clip ref="music" lane="-2" offset="0s" start="0s" duration="${time(music.frames)}" audioRole="music"/>` : "";
    const markers = edit.markers.filter((beat) => beat >= position && beat < cursor)
      .map((beat) => `<marker start="${time(beat - position)}" duration="1/${rate}s" value="Beat"/>`).join("");
    const kind = shot.source ? "asset-clip" : "gap";
    const ref = shot.source ? ` ref="${sourceId}"` : "";
    return `<${kind}${ref} name="${name}" offset="${time(position)}" start="0s" duration="${duration}">${voice}${musicClip}${markers}</${kind}>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE fcpxml>
<fcpxml version="1.9">
  <resources>
    <format id="r1" frameDuration="1/${rate}s" width="${edit.width}" height="${edit.height}"/>
    ${assets.join("\n    ")}
  </resources>
  <library><event name="Frameby"><project name="${escape(edit.name)}"><sequence format="r1" duration="${time(cursor)}" tcStart="0s" tcFormat="NDF"><spine>
    ${spine.join("\n    ")}
  </spine></sequence></project></event></library>
</fcpxml>
`;
}
