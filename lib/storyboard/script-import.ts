import { cameras } from "./guidance";
import { addKeyframeGroup, arrangeGroup, groupBounds } from "./keyframe-groups";
import { makeID, makeNode } from "./sample";
import type { KeyframeGroup, StoryProject } from "./types";

export const scriptImportLimits = {
  source: 24_000,
  shots: 60,
  title: 90,
  group: 60,
  prompt: 8_000,
  speech: 5_000,
};

const defaultGroup = "Imported shots";
const sceneHeading = /^(?:\.(?=\p{L})|(?:INT\.?\s*\/\s*EXT|EXT\.?\s*\/\s*INT|I\.?\/E|INT|EXT|EST)[.\s]+).+$/iu;
const numberedBeat = /^(?:\d{1,3}[.)]|(?:beat|shot)\s+\d{1,3}\s*[:.\-–—])\s+(.+)$/i;
const bulletBeat = /^[-+*•]\s+(.+)$/;
const section = /^#{1,6}\s*(\S.*)$/;
const field = /^(?:[-+*•]\s+)?(vo|v\.?\s*o\.?|voice[ -]?over|narration|narrator|dialogue|camera|framing|visuals?|action|prompt|duration)\s*:\s*(.*)$/i;
const speakerCue = /^(?:@[^:]+|[\p{Lu}\d][\p{Lu}\d .’'&_-]*(?:\s+\([^)]*\))*)$/u;

export type ScriptShot = {
  title: string;
  group: string;
  prompt: string;
  camera: string;
  speechText: string;
  seconds: number;
};

type ScriptBlock = { heading: string; group: string; lines: string[] };

const cameraAliases: Record<string, string> = {
  ecu: "Extreme close-up",
  "extreme close up": "Extreme close-up",
  cu: "Close-up",
  "close up": "Close-up",
  ms: "Medium shot",
  medium: "Medium shot",
  ws: "Establishing wide",
  wide: "Establishing wide",
  "wide shot": "Establishing wide",
  establishing: "Establishing wide",
  ots: "Over the shoulder",
  "over the shoulder shot": "Over the shoulder",
  "overhead": "Top-down",
  "top down": "Top-down",
  pov: "First-person POV",
};

function normalizeCamera(value: string): string | undefined {
  const key = value.trim().toLowerCase().replace(/[-–—]/g, " ").replace(/\s+/g, " ");
  return cameras.find((camera) => camera.toLowerCase().replace(/-/g, " ") === key)
    || (Object.hasOwn(cameraAliases, key) ? cameraAliases[key] : undefined);
}

export function estimateScriptSeconds(speechText: string): number {
  const words = speechText.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)?.length || 0;
  return words ? Math.min(30, Math.max(1, Math.ceil(words * 1.6) / 4)) : 3;
}

function cleanTitle(value: string): string {
  return value.trim().replace(/^(?:\*\*|__)(.+?)(?:\*\*|__)$/u, "$1").replace(/^\.([\p{L}])/u, "$1").slice(0, scriptImportLimits.title);
}

function scriptBlocks(lines: string[]): { blocks: ScriptBlock[]; fountain: boolean } {
  const fountain = lines.some((line) => sceneHeading.test(line.trim()));
  const numbered = lines.some((line) => numberedBeat.test(line.trim()));
  const bulleted = lines.some((line) => bulletBeat.test(line.trim()) && !field.test(line.trim()));
  const structured = fountain || numbered || bulleted;
  const blocks: ScriptBlock[] = [];
  let group = defaultGroup;
  let current: ScriptBlock | null = null;
  for (const raw of lines) {
    const line = raw.trim();
    const sectionMatch = line.match(section);
    if (sectionMatch) {
      group = cleanTitle(sectionMatch[1]).slice(0, scriptImportLimits.group);
      current = null;
      continue;
    }
    const heading = fountain ? line.match(sceneHeading) : numbered ? line.match(numberedBeat)
      : bulleted && !field.test(line) ? line.match(bulletBeat) : null;
    if (heading) {
      current = { heading: cleanTitle(fountain ? line : heading[1]), group, lines: [] };
      blocks.push(current);
    } else if (current && (structured || line || current.lines.length)) {
      if (!structured && line && current.lines.at(-1) === "" && !field.test(line)) {
        current = { heading: "", group, lines: [line] };
        blocks.push(current);
      } else if (line || current.lines.at(-1) !== "") {
        current.lines.push(line);
      }
    } else if (!structured && line) {
      current = { heading: "", group, lines: [line] };
      blocks.push(current);
    }
  }
  return { blocks, fountain };
}

function readBlock(block: ScriptBlock, index: number, fountain: boolean): ScriptShot {
  const visual: string[] = [];
  const speech: string[] = [];
  let camera = cameras[0];
  let channel = visual;
  let duration: number | undefined;
  for (const [lineIndex, line] of block.lines.entries()) {
    if (!line) {
      channel = visual;
      continue;
    }
    const labeled = line.match(field);
    if (labeled) {
      const [, label, value] = labeled;
      if (/^(camera|framing)$/i.test(label)) {
        const recognized = normalizeCamera(value);
        if (recognized) camera = recognized;
        else if (value) visual.push("Camera: " + value);
        channel = visual;
        continue;
      }
      if (label.toLowerCase() === "duration") {
        const seconds = value.match(/^(\d+(?:\.\d+)?)\s*(?:s|sec(?:onds?)?)?$/i);
        if (seconds) duration = Math.min(30, Math.max(0.25, Number(seconds[1])));
        channel = visual;
        continue;
      }
      channel = /^(visuals?|action|prompt)$/i.test(label) ? visual : speech;
      if (value) channel.push(value);
      continue;
    }
    if (fountain && /^(?:>|[A-Z ]+\sTO:)/.test(line)) continue;
    const angle = normalizeCamera(line);
    if (fountain && angle && angle !== cameras[0]) {
      camera = angle;
      continue;
    }
    if (fountain && (!lineIndex || !block.lines[lineIndex - 1]) && block.lines[lineIndex + 1] && speakerCue.test(line)) {
      channel = speech;
      continue;
    }
    if (fountain && channel === speech && /^\([^)]*\)$/.test(line)) continue;
    channel.push(line);
  }
  const title = block.heading || cleanTitle(visual[0] || speech[0] || "") || "Shot " + (index + 1);
  const speechText = speech.join("\n");
  return {
    title, group: block.group, camera, speechText,
    prompt: (fountain ? [block.heading, ...visual].join("\n") : visual.join("\n") || block.heading).trim(),
    seconds: duration ?? estimateScriptSeconds(speechText),
  };
}

function checkShotCount(shots: readonly { group: string }[]) {
  if (!shots.length) throw new Error("Add a scene, beat, or paragraph to import.");
  if (shots.length > scriptImportLimits.shots) throw new Error(`Import up to ${scriptImportLimits.shots} shots at a time. Split longer scripts into parts.`);
  const groups = new Set(shots.map((shot) => shot.group.trim() || defaultGroup));
  if (groups.size > 40) throw new Error("A storyboard can have up to 40 groups.");
}

function checkShotText(shots: ScriptShot[]) {
  const oversized = shots.find((shot) => shot.prompt.length > scriptImportLimits.prompt || shot.speechText.length > scriptImportLimits.speech);
  if (oversized) throw new Error(`“${oversized.title}” has too much text for one shot. Split it into smaller beats and preview again.`);
}
export function scriptSource(value: string): string {
  const source = value.replace(/^\uFEFF/, "").trim();
  if (!source) throw new Error("Paste a script or choose a text file.");
  if (source.length > scriptImportLimits.source) throw new Error("The script is too long. Import up to 24,000 characters at once.");
  return source;
}

export function parseScript(value: string): ScriptShot[] {
  const source = scriptSource(value).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\[\[[\s\S]*?\]\]/g, "");
  const { blocks, fountain } = scriptBlocks(source.split(/\r?\n|\r/));
  checkShotCount(blocks);
  const shots = blocks.map((block, index) => readBlock(block, index, fountain));
  checkShotText(shots);
  return shots;
}

export function readScriptBreakdown(value: string): ScriptShot[] {
  let output: unknown;
  try {
    output = JSON.parse(value.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
  } catch {
    throw new Error("OpenRouter returned an unreadable breakdown. Try again or use the rule-based preview.");
  }
  const list = (output as { shots?: unknown } | null)?.shots;
  if (!Array.isArray(list) || !list.length || !list.every((item) =>
    item && typeof item === "object" && typeof item.title === "string" && item.title.trim()
    && typeof item.prompt === "string" && typeof item.speechText === "string"
    && typeof item.group === "string" && typeof item.camera === "string")) {
    throw new Error("OpenRouter returned an incomplete breakdown. Try again or use the rule-based preview.");
  }
  const shots = list.map((shot) => {
    const speechText = shot.speechText.trim();
    return {
      title: cleanTitle(shot.title), group: shot.group.trim().slice(0, scriptImportLimits.group) || defaultGroup,
      prompt: shot.prompt.trim(), camera: normalizeCamera(shot.camera) || cameras[0],
      speechText, seconds: estimateScriptSeconds(speechText),
    };
  });
  checkShotCount(shots);
  checkShotText(shots);
  return shots;
}

export function makeScriptProject(name: string, shots: ScriptShot[]): StoryProject {
  checkShotCount(shots);
  checkShotText(shots);
  const project: StoryProject = { id: makeID(), name, nodes: [], sequence: [], edges: [], groups: [] };
  const groups = new Map<string, KeyframeGroup>();
  for (const { group: groupName, ...shot } of shots) {
    const name = groupName.trim() || defaultGroup;
    let group = groups.get(name);
    if (!group) {
      group = addKeyframeGroup(project, name);
      groups.set(name, group);
    }
    const node = makeNode({ ...shot, title: shot.title.trim(), groupId: group.id });
    project.nodes.push(node);
    project.sequence.push(node.id);
  }
  // Arrange each named group independently while keeping the timeline in script order.
  for (const [index, group] of [...groups.values()].entries()) {
    arrangeGroup(project, group.id, { x: 0, y: index * 340 });
    const bounds = groupBounds(project, group);
    group.x = bounds.x;
    group.y = bounds.y;
  }
  return project;
}
