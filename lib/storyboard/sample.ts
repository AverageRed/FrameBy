import { cameras } from "./guidance";
import type { NodeKind, StoryNode, StoryProject } from "./types";

export const makeID = (): string =>
  globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2);

export function makeNode({
  id = makeID(),
  title = "Untitled frame",
  kind = "keyframe",
  format = "image",
  x = 0,
  y = 0,
  ...details
}: Partial<StoryNode> = {}): StoryNode {
  return {
    id,
    title,
    kind,
    format,
    htmlMode: "motion",
    x,
    y,
    prompt: "",
    camera: cameras[0],
    ratio: "16:9",
    seconds: 2,
    media: "",
    html: "",
    speechText: "",
    speechVoice: "nadine",
    audioMedia: "",
    parent: "",
    ...details,
  };
}

type SampleDefinition = [
  id: string,
  title: string,
  kind: NodeKind,
  x: number,
  y: number,
  camera: string,
  prompt: string,
  mediaIndex: number,
  parent?: string,
];

export function makeSample(sampleImages: string[]): StoryProject {
  const definitions: SampleDefinition[] = [
    ["arrival", "The arrival", "keyframe", 0, 0, "Establishing wide", "A lone traveler in a rust-orange jacket crosses a fog-covered volcanic plain. A remote concrete relay station emerges between dark ridges.", 0],
    ["threshold", "The threshold", "keyframe", 337, 0, "Over the shoulder", "Over the traveler’s shoulder as they approach a massive concrete portal. Keep the rust-orange jacket, cool fog and soft warm light inside the doorway.", 1],
    ["inside", "Inside the relay", "keyframe", 674, 0, "Low angle", "A distant silhouette of the traveler at the far end of a dark, geometric concrete chamber. A warm doorway frames the figure.", 2],
    ["arrival-alt", "Ridgeline angle", "variant", 12, 291, "Establishing wide", "A wider alternate view of the traveler crossing the volcanic plain at the base of the ridge.", 3, "arrival"],
    ["threshold-alt", "Closer approach", "variant", 349, 291, "Medium shot", "A side view of the orange coat against the rough concrete doorway. Wind lifts the hem.", 4, "threshold"],
    ["inside-alt", "Light shaft", "variant", 686, 291, "Low angle", "Low-angle alternate shot through the relay chamber, with a shaft of warm light and the traveler silhouetted.", 5, "inside"],
  ];
  const nodes = definitions.map(([id, title, kind, x, y, camera, prompt, media, parent]) =>
    makeNode({ id, title, kind, x, y, camera, prompt, media: sampleImages[media] || "", parent: parent || "" }),
  );
  return {
    id: makeID(),
    name: "The Hollow Signal",
    plot: {
      background: "A lone traveler crosses a fog-covered volcanic plain toward an abandoned concrete relay station.",
      theme: "Brutalist sci-fi minimalism, cool slate fog contrasted with warm amber interior light and rust-orange outerwear.",
      motifs: "Rust-orange jacket, monolithic concrete, diffused volcanic mist, geometric light shafts.",
    },
    nodes,
    sequence: ["arrival", "threshold", "inside"],
    edges: [
      { from: "arrival", to: "threshold", role: "Continuity" },
      { from: "threshold", to: "inside", role: "Continuity" },
      ...nodes.filter((n) => n.parent).map((n) => ({ from: n.parent, to: n.id, role: "Parent frame" })),
    ],
  };
}
