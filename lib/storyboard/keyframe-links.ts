import type { StoryProject } from "./types";

/**
 * Seed two-way continuity for new keyframes. The per-node flag lets users
 * disconnect or edit an automatic link without it being recreated on reload.
 */
export function seedKeyframeLinks(project: StoryProject, newIds?: ReadonlySet<string>): void {
  const sequence = new Set(project.sequence);
  const frames = project.nodes.filter((node) => node.kind === "keyframe" && !node.removed && sequence.has(node.id));
  const fresh = frames.filter((node) => !node.keyframeLinksSeeded || newIds?.has(node.id));
  if (!fresh.length) return;

  const keys = new Set(project.edges.map((edge) => edge.from + ":" + edge.to));
  function connect(from: string, to: string): void {
    const key = from + ":" + to;
    if (from === to || keys.has(key)) return;
    keys.add(key);
    project.edges.push({ from, to, role: "Continuity", policy: "context", autoKeyframe: true });
  }
  for (const frame of fresh) {
    for (const peer of frames) {
      connect(frame.id, peer.id);
      connect(peer.id, frame.id);
    }
    frame.keyframeLinksSeeded = true;
  }
}
