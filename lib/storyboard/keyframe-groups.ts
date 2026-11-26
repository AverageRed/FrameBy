import { seedKeyframeLinks } from "./keyframe-links";
import { ROW_WIRE_LANE_LIMIT, rowWireDepth } from "./wire-routing";
import { makeID } from "./sample";
import type { KeyframeGroup, StoryNode, StoryProject } from "./types";

export const NEXT_SHOT_WIRE_LENGTH = 16;
export const KEYFRAME_STEP = 400;
export const NEXT_SHOT_FULL_WIDTH = 231;

const width = (node: StoryNode) => node.kind === "variant" ? 207 : 231;
const height = (node: StoryNode) => node.kind === "variant" ? 185 : 198;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function orderedFrames(project: StoryProject): StoryNode[] {
  const nodes = new Map(project.nodes.map((node) => [node.id, node]));
  return project.sequence.flatMap((id) => {
    const node = nodes.get(id);
    return node ? [node] : [];
  });
}

export const groupAccents = ["#a78bfa", "#7dd3fc", "#f0abfc", "#fda4af", "#fcd34d", "#86efac", "#c4b5fd", "#93c5fd"];
export const GROUP_HEADER = 54;
export const GROUP_PAD = 26;
export const GROUP_GAP = 90;

export function groupHeaderSpace(frameCount: number): number {
  if (frameCount < 2) return GROUP_HEADER;
  const lanes = Math.min(ROW_WIRE_LANE_LIMIT, frameCount * (frameCount - 1));
  return GROUP_HEADER + rowWireDepth(lanes - 1, lanes) + 8;
}
export function projectGroups(project: StoryProject): KeyframeGroup[] {
  return Array.isArray(project.groups) ? project.groups : [];
}
export function groupFrames(project: StoryProject, groupId: string): StoryNode[] {
  return orderedFrames(project).filter((node) => node.groupId === groupId);
}
export function groupMembers(project: StoryProject, groupId: string): StoryNode[] {
  const ids = new Set(project.nodes.filter((n) => n.groupId === groupId).map((n) => n.id));
  let grew = true;
  while (grew) {
    grew = false;
    for (const n of project.nodes) {
      if (!ids.has(n.id) && n.parent && ids.has(n.parent)) { ids.add(n.id); grew = true; }
    }
  }
  return project.nodes.filter((n) => ids.has(n.id));
}
export function groupBounds(project: StoryProject, group: KeyframeGroup): { x: number; y: number; w: number; h: number } {
  const members = groupMembers(project, group.id);
  if (!members.length) return { x: group.x, y: group.y, w: 340, h: 176 };
  const left = Math.min(...members.map((n) => n.x)) - GROUP_PAD;
  const frames = groupFrames(project, group.id);
  const top = Math.min(...members.map((n) => n.y)) - groupHeaderSpace(frames.length);
  const tail = frames.at(-1);
  const right = Math.max(...members.map((n) => {
    const reserve = n.kind === "keyframe" && n.id === tail?.id
      ? NEXT_SHOT_WIRE_LENGTH + NEXT_SHOT_FULL_WIDTH
      : 0;
    return n.x + width(n) + reserve;
  })) + GROUP_PAD;
  const parents = new Set(members.map((node) => node.parent));
  const bottom = Math.max(...members.map((n) => n.y + height(n) + (parents.has(n.id) ? BRANCH_TOGGLE_HEIGHT : 0))) + GROUP_PAD;
  return { x: left, y: top, w: Math.max(300, right - left), h: bottom - top };
}
const VARIANT_INDENT = 52;
const VARIANT_GAP = 32;
const BRANCH_TOGGLE_HEIGHT = 32;
const COLUMN_GAP = 160;

function branchLayout(project: StoryProject) {
  const frameIds = new Set(project.sequence);
  const children = new Map<string, StoryNode[]>();
  for (const node of project.nodes) {
    if (!node.parent || frameIds.has(node.id)) continue;
    const siblings = children.get(node.parent) ?? [];
    siblings.push(node);
    children.set(node.parent, siblings);
  }
  const visited = new Set<string>();
  function stack(node: StoryNode): { right: number; bottom: number } {
    visited.add(node.id);
    const branch = children.get(node.id);
    let bottom = node.y + height(node) + (branch?.length ? BRANCH_TOGGLE_HEIGHT : 0);
    let right = node.x + width(node);
    for (const child of branch ?? []) {
      if (visited.has(child.id)) continue;
      child.x = node.x + (node.parent ? VARIANT_INDENT : 0);
      child.y = bottom + VARIANT_GAP;
      const subtree = stack(child);
      bottom = subtree.bottom;
      right = Math.max(right, subtree.right);
    }
    return { right, bottom };
  }
  function row(frames: StoryNode[], anchor: Pick<StoryNode, "x" | "y">): void {
    let x = anchor.x;
    const y = anchor.y;
    for (const frame of frames) {
      frame.x = x;
      frame.y = y;
      const { right } = stack(frame);
      x = Math.max(x + KEYFRAME_STEP, right + COLUMN_GAP);
    }
  }
  return { row, stack, frameIds };
}

export function arrangeGroup(project: StoryProject, groupId: string, anchor?: Pick<StoryNode, "x" | "y">): void {
  const frames = groupFrames(project, groupId);
  if (frames.length) branchLayout(project).row(frames, anchor ?? frames[0]);
}

export function layoutVariantTrees(project: StoryProject): void {
  const { row, stack, frameIds } = branchLayout(project);
  for (const group of projectGroups(project)) {
    const frames = groupFrames(project, group.id);
    if (frames.length) row(frames, frames[0]);
  }
  for (const node of project.nodes) {
    if (!node.parent && !frameIds.has(node.id)) stack(node);
  }

  const gap = 32;
  const groups = projectGroups(project).map((group) => ({
    group,
    rowY: groupFrames(project, group.id)[0]?.y ?? group.y + GROUP_HEADER,
    ...groupBounds(project, group),
  }));
  groups.sort((a, b) => a.rowY - b.rowY || a.x - b.x);
  for (const [index, current] of groups.entries()) {
    const { x, y } = current;
    // Keep side-by-side rows side by side. Stacked rows grow downward.
    const previous = groups.slice(0, index);
    for (let moved = true; moved;) {
      moved = false;
      for (const other of previous) {
        if (current.x >= other.x + other.w + gap || current.x + current.w + gap <= other.x
          || current.y >= other.y + other.h + gap || current.y + current.h + gap <= other.y) continue;
        if (Math.abs(current.rowY - other.rowY) < GROUP_HEADER) current.x = other.x + other.w + gap;
        else current.y = other.y + other.h + gap;
        moved = true;
      }
    }
    const dx = current.x - x;
    const dy = current.y - y;
    if (!dx && !dy) continue;
    current.group.x = current.x;
    current.group.y = current.y;
    for (const member of groupMembers(project, current.group.id)) {
      member.x += dx;
      member.y += dy;
    }
  }
}

export function ensureDefaultGroup(project: StoryProject, anchor?: StoryNode): KeyframeGroup {
  const existing = projectGroups(project)[0];
  if (existing) return existing;
  const first = anchor || orderedFrames(project)[0];
  const group: KeyframeGroup = {
    id: makeID(),
    name: "Storyboard",
    accent: groupAccents[0],
    x: (first?.x ?? 0) - GROUP_PAD,
    y: (first?.y ?? 0) - GROUP_HEADER,
  };
  project.groups = [...projectGroups(project), group];
  return group;
}
export function upgradeLegacyKeyframes(
  nodes: { id: string; kind: string; groupId?: string }[],
  sequence: string[],
  groupIds: ReadonlySet<string>,
): void {
  const legacy = nodes.filter((node) => node.kind === "inbetween");
  if (!legacy.length) return;

  const byId = new Map(nodes.map((node) => [node.id, node]));
  const fallback = groupIds.values().next().value;
  let currentGroup: string | undefined = fallback;
  for (const id of sequence) {
    const node = byId.get(id);
    if (!node) continue;
    const validGroup = node.groupId && groupIds.has(node.groupId);
    if (node.kind === "keyframe") currentGroup = validGroup ? node.groupId : fallback;
    if (node.kind === "inbetween") {
      if (validGroup) currentGroup = node.groupId;
      else node.groupId = currentGroup;
    }
  }
  for (const node of legacy) node.kind = "keyframe";
}

export function ensureProjectGroups(project: StoryProject, { preserveLayout = false } = {}): void {
  const invalid = new Set(project.nodes.filter((node) => !Number.isFinite(node.x) || !Number.isFinite(node.y)));
  for (const node of invalid) {
    if (!Number.isFinite(node.x)) node.x = 0;
    if (!Number.isFinite(node.y)) node.y = 0;
  }
  const staleIds = new Set(project.nodes.filter((node) => node.removed === true).map((node) => node.id));
  if (staleIds.size) {
    project.nodes = project.nodes.filter((node) => !staleIds.has(node.id));
    project.sequence = project.sequence.filter((id) => !staleIds.has(id));
    project.edges = project.edges.filter((edge) => !staleIds.has(edge.from) && !staleIds.has(edge.to));
  }
  const seenGroups = new Set<string>();
  project.groups = projectGroups(project)
    .filter((g) => {
      if (!g || typeof g.id !== "string" || !g.id || seenGroups.has(g.id)) return false;
      seenGroups.add(g.id);
      return true;
    })
    .slice(0, 40)
    .map((g) => ({
      ...g,
      id: g.id,
      name: String(g.name || "Keyframe group").slice(0, 60),
      accent: /^#[0-9a-f]{6}$/i.test(g.accent) ? g.accent : groupAccents[0],
      x: clamp(Number(g.x) || 0, -100000, 100000),
      y: clamp(Number(g.y) || 0, -100000, 100000),
    }));
  const frames = project.sequence.map((id) => project.nodes.find((node) => node.id === id)).filter((n): n is StoryNode => Boolean(n));
  upgradeLegacyKeyframes(project.nodes, project.sequence, new Set(project.groups.map((group) => group.id)));
  seedKeyframeLinks(project);
  const keyframes = frames.filter((n) => n.kind === "keyframe");
  if (!projectGroups(project).length && keyframes.length) {
    const first = keyframes[0];
    project.groups = [{ id: "storyboard", name: "Storyboard", accent: groupAccents[0], x: first.x - GROUP_PAD, y: first.y - GROUP_HEADER }];
  }
  const groups = projectGroups(project);
  if (!groups.length) {
    project.timelineGroupId = "";
    layoutVariantTrees(project);
    return;
  }
  if (project.timelineGroupId && !groups.some((g) => g.id === project.timelineGroupId)) project.timelineGroupId = "";
  const fallback = groups[0].id;
  for (const n of keyframes) if (!groups.some((g) => g.id === n.groupId)) n.groupId = fallback;
  for (const n of project.nodes) {
    if (!n.groupId && n.parent) {
      const parent = project.nodes.find((node) => node.id === n.parent);
      if (parent?.groupId) n.groupId = parent.groupId;
    }
  }
  for (const group of groups) {
    const members = groupFrames(project, group.id);
    if (!members.length) continue;
    if (preserveLayout && members.some((node) => invalid.has(node))) {
      const anchorIndex = members.findIndex((node) => !invalid.has(node));
      const anchor = members[anchorIndex];
      const baseX = anchor ? anchor.x - anchorIndex * KEYFRAME_STEP : group.x + GROUP_PAD;
      const rowY = anchor?.y ?? group.y + GROUP_HEADER;
      members.forEach((node, index) => {
        if (invalid.has(node)) { node.x = baseX + index * KEYFRAME_STEP; node.y = rowY; }
      });
    }
  }
  layoutVariantTrees(project);
  for (const group of groups) {
    const bounds = groupBounds(project, group);
    group.x = bounds.x; group.y = bounds.y;
  }
}
export function timelineForGroup(project: StoryProject): StoryNode[] {
  const frames = orderedFrames(project);
  const groupId = project.timelineGroupId;
  return groupId && projectGroups(project).some((g) => g.id === groupId)
    ? frames.filter((n) => n.groupId === groupId)
    : frames;
}

export function shotBranch(project: StoryProject, rootId: string, stop = new Set(project.sequence)): StoryNode[] {
  const root = project.nodes.find((node) => node.id === rootId);
  if (!root) return [];
  const children = new Map<string, StoryNode[]>();
  for (const node of project.nodes) {
    if (node.parent && !stop.has(node.id)) {
      let siblings = children.get(node.parent);
      if (!siblings) children.set(node.parent, siblings = []);
      siblings.push(node);
    }
  }
  const branch = [root];
  const visited = new Set([rootId]);
  for (const parent of branch) {
    for (const child of children.get(parent.id) ?? []) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      branch.push(child);
    }
  }
  return branch;
}

export function addKeyframeGroup(project: StoryProject, name?: string, accent?: string): KeyframeGroup {
  const groups = projectGroups(project);
  if (groups.length >= 40) throw new Error("A project can have up to 40 keyframe groups.");
  const boxes = groups.map((group) => groupBounds(project, group));
  const group = {
    id: makeID(),
    name: name?.trim() || "Group " + (groups.length + 1),
    accent: accent || groupAccents[groups.length % groupAccents.length],
    x: boxes.length ? Math.max(...boxes.map((box) => box.x + box.w)) + GROUP_GAP : 0,
    y: boxes.at(-1)?.y ?? 0,
  };
  project.groups = [...groups, group];
  return group;
}

export function placeKeyframe(project: StoryProject, nodeId: string, groupId: string, position?: number): void {
  const node = project.nodes.find((item) => item.id === nodeId);
  const group = projectGroups(project).find((item) => item.id === groupId);
  if (!group || !node || !project.sequence.includes(nodeId) || node.kind !== "keyframe") {
    throw new Error("Choose a timeline shot and an existing destination group.");
  }

  const originId = node.groupId;
  const originalOrder = groupFrames(project, groupId);
  const peers = originalOrder.filter((item) => item.id !== nodeId);
  const index = position ?? peers.length;
  if (!Number.isInteger(index) || index < 0 || index > peers.length) {
    throw new Error("Shot position is out of range for the destination group.");
  }
  const origin = originId ? groupFrames(project, originId)[0] : undefined;
  const destination = originalOrder[0] ?? { x: group.x + GROUP_PAD, y: group.y + GROUP_HEADER };
  const newAnchor = { x: destination.x, y: destination.y };
  const oldAnchor = origin ? { x: origin.x, y: origin.y } : undefined;

  project.sequence = project.sequence.filter((id) => id !== nodeId);
  const after = peers.at(-1);
  const at = index < peers.length ? project.sequence.indexOf(peers[index].id)
    : after ? project.sequence.indexOf(after.id) + 1 : project.sequence.length;
  project.sequence.splice(at, 0, nodeId);
  for (const member of shotBranch(project, nodeId)) member.groupId = groupId;
  arrangeGroup(project, groupId, newAnchor);
  if (originId && originId !== groupId) arrangeGroup(project, originId, oldAnchor);
}

export function removeKeyframeGroup(project: StoryProject, groupId: string, destinationId: string): void {
  if (groupId === destinationId || !projectGroups(project).some((group) => group.id === groupId)
    || !projectGroups(project).some((group) => group.id === destinationId)) {
    throw new Error("Choose a different destination group.");
  }
  for (const frame of groupFrames(project, groupId)) placeKeyframe(project, frame.id, destinationId);
  for (const member of groupMembers(project, groupId)) member.groupId = destinationId;
  project.groups = projectGroups(project).filter((group) => group.id !== groupId);
  if (project.timelineGroupId === groupId) project.timelineGroupId = destinationId;
}

export function nextShotInGroup(project: StoryProject, nodeId: string): StoryNode | undefined {
  const frames = orderedFrames(project);
  const shot = frames.find((node) => node.id === nodeId);
  if (!shot) return undefined;
  const siblings = frames.filter((node) => node.groupId === shot.groupId);
  return siblings[siblings.indexOf(shot) + 1];
}
