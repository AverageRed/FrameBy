import type { Point2D, StoryNode } from "./types";

export type WireCard = { id: string; l: number; r: number; t: number; b: number };
type Rect = Omit<WireCard, "id">;
type Cubic = [Point2D, Point2D, Point2D, Point2D];

function wireCurve(ax: number, ay: number, bx: number, by: number, vertical: boolean): Cubic {
  const forward = vertical ? by - ay : bx - ax;
  const cross = vertical ? bx - ax : by - ay;
  const handle = forward >= 0
    ? Math.min(forward * 0.5, Math.max(16, forward * 0.32 + Math.abs(cross) * 0.18))
    : Math.min(112, 36 + Math.abs(forward) * 0.18 + Math.abs(cross) * 0.08);
  return [[ax, ay], vertical ? [ax, ay + handle] : [ax + handle, ay],
    vertical ? [bx, by - handle] : [bx - handle, by], [bx, by]];
}

function curvePath([start, ...rest]: Cubic): string {
  return `M${start.join(" ")} C${rest.map((point) => point.join(" ")).join(" ")}`;
}

export function wirePath(ax: number, ay: number, bx: number, by: number, vertical = false): string {
  return curvePath(wireCurve(ax, ay, bx, by, vertical));
}

export function portY(n: Pick<StoryNode, "y" | "kind">): number {
  return n.y + (n.kind === "variant" ? 91 : 98);
}

const midpoint = (a: Point2D, b: Point2D): Point2D => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

function curveHitsRect(curve: Cubic, rect: Rect, depth = 0): boolean {
  const xs = curve.map(([x]) => x), ys = curve.map(([, y]) => y);
  if (Math.max(...xs) <= rect.l || Math.min(...xs) >= rect.r
    || Math.max(...ys) <= rect.t || Math.min(...ys) >= rect.b) return false;
  if (depth === 9) return true;

  const [a, b, c, d] = curve;
  const ab = midpoint(a, b), bc = midpoint(b, c), cd = midpoint(c, d);
  const abc = midpoint(ab, bc), bcd = midpoint(bc, cd);
  const center = midpoint(abc, bcd);
  return curveHitsRect([a, ab, abc, center], rect, depth + 1)
    || curveHitsRect([center, bcd, cd, d], rect, depth + 1);
}

function segmentHitsRect(a: Point2D, b: Point2D, rect: Rect): boolean {
  let entry = 0, exit = 1;
  const bounds = [[rect.l, rect.r], [rect.t, rect.b]];
  for (const axis of [0, 1] as const) {
    const delta = b[axis] - a[axis];
    const [min, max] = bounds[axis];
    if (delta === 0) {
      if (a[axis] <= min || a[axis] >= max) return false;
      continue;
    }
    const first = (min - a[axis]) / delta, last = (max - a[axis]) / delta;
    entry = Math.max(entry, Math.min(first, last));
    exit = Math.min(exit, Math.max(first, last));
    if (entry >= exit) return false;
  }
  return true;
}

function detour(start: Point2D, end: Point2D, obstacles: Rect[]): Point2D[] | undefined {
  const points: Point2D[] = [start, end];
  for (const { l, r, t, b } of obstacles) {
    const corners: Point2D[] = [[l, t], [r, t], [r, b], [l, b]];
    points.push(...corners.filter(([x, y]) => !obstacles.some((rect) => x > rect.l && x < rect.r && y > rect.t && y < rect.b)));
  }
  const distances = points.map(() => Infinity), previous = points.map(() => -1);
  const visited = new Set<number>();
  distances[0] = 0;
  while (visited.size < points.length) {
    let current = -1;
    for (let i = 0; i < points.length; i++) {
      if (!visited.has(i) && distances[i] < (distances[current] ?? Infinity)) current = i;
    }
    if (current === -1) return undefined;
    if (current === 1) {
      const path = [];
      for (let i = current; i !== -1; i = previous[i]) path.push(points[i]);
      return path.reverse();
    }
    visited.add(current);
    const a = points[current];
    for (let i = 0; i < points.length; i++) {
      if (visited.has(i)) continue;
      const b = points[i];
      const cost = distances[current] + Math.hypot(b[0] - a[0], b[1] - a[1]) + 8;
      if (cost >= distances[i] || obstacles.some((rect) => segmentHitsRect(a, b, rect))) continue;
      distances[i] = cost;
      previous[i] = current;
    }
  }
  return undefined;
}

function roundedDetour(points: Point2D[], cornerRadius: number): string {
  let path = "M" + points[0].join(" ");
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const before = Math.hypot(a[0] - b[0], a[1] - b[1]);
    const after = Math.hypot(c[0] - b[0], c[1] - b[1]);
    if (!before || !after) continue;
    const radius = Math.min(cornerRadius, before / 2, after / 2);
    if (radius === 0) {
      path += " L" + b.join(" ");
      continue;
    }
    const near = (point: Point2D, length: number) => b.map((value, axis) => value + (point[axis] - value) * radius / length);
    path += ` L${near(a, before).join(" ")} Q${b.join(" ")} ${near(c, after).join(" ")}`;
  }
  return path + " L" + points[points.length - 1].join(" ");
}

export function routeWire(
  start: Point2D, end: Point2D, vertical: boolean, cards: WireCard[], sourceId: string, targetId: string,
): string {
  const curve = wireCurve(...start, ...end, vertical);
  const direct = curvePath(curve);
  const bounds = (clearance: number, padPorts = false) => cards.map((card) => {
    const isEndpoint = card.id === sourceId || card.id === targetId;
    const padding = isEndpoint && !padPorts ? 0 : clearance;
    return { l: card.l - padding, r: card.r + padding, t: card.t - padding, b: card.b + padding };
  });
  const preferred = bounds(14);
  if (!preferred.some((rect) => curveHitsRect(curve, rect))) return direct;

  const lead = 24;
  const preferredStart: Point2D = vertical ? [start[0], start[1] + lead] : [start[0] + lead, start[1]];
  const preferredEnd: Point2D = vertical ? [end[0], end[1] - lead] : [end[0] - lead, end[1]];
  for (const [clearance, radius] of [[14, 22], [2, 3]] as const) {
    // Check each lead against the real port boundary, then route between padded cards.
    const leadBounds = bounds(clearance);
    if (leadBounds.some((rect) => segmentHitsRect(start, preferredStart, rect) || segmentHitsRect(preferredEnd, end, rect))) continue;
    const path = detour(preferredStart, preferredEnd, bounds(clearance, true));
    if (path) return roundedDetour([start, ...path, end], radius);
  }
  // A neighboring card may block the preferred lead when cards are packed tightly.
  const tightPath = detour(start, end, bounds(0));
  return tightPath ? roundedDetour(tightPath, 0) : direct;
}

/**
 * Subwins-style obedient vertical trunk + 90-degree rounded-elbow stub into a child variant.
 */
export function treeBranchPath(
  trunkX: number, startY: number, endX: number, endY: number, radius = 10, source?: Point2D,
): string {
  const start = source ? `M${source.join(" ")} V${startY} H${trunkX}` : `M${trunkX} ${startY}`;
  const dy = endY - startY;
  const dx = endX - trunkX;
  const r = Math.max(0, Math.min(radius, Math.abs(dy) * 0.45, Math.abs(dx) * 0.45));
  if (r < 1) {
    return `${start} V${endY} H${endX}`;
  }
  const dirY = dy >= 0 ? 1 : -1;
  const dirX = dx >= 0 ? 1 : -1;
  return `${start} V${endY - dirY * r} Q${trunkX} ${endY} ${trunkX + dirX * r} ${endY} L${endX} ${endY}`;
}

export const ROW_WIRE_LANE_LIMIT = 9;

export function rowWireDepth(lane: number, count: number): number {
  return 12 + lane * Math.min(9, 40 / Math.max(1, count - 1));
}

/**
 * Separate overlapping spans and reuse a lane when its previous span has ended.
 * A deep row stays within its routing band by reusing the least occupied lane.
 */
export function allocateWireLanes(spans: { key: string; left: number; right: number }[]) {
  const ends: number[] = [];
  const lanes = new Map<string, number>();
  for (const span of [...spans].sort((a, b) => a.left - b.left || a.right - b.right || a.key.localeCompare(b.key))) {
    let lane = ends.findIndex((end) => end < span.left);
    if (lane < 0) {
      lane = ends.length < ROW_WIRE_LANE_LIMIT ? ends.length : ends.indexOf(Math.min(...ends));
    }
    ends[lane] = Math.max(ends[lane] ?? -Infinity, span.right);
    lanes.set(span.key, lane);
  }
  return { lanes, count: ends.length };
}

/**
 * Clean 90-degree orthogonal rounded-corner bus path (vertical -> horizontal lane -> vertical)
 * so top-down reference connections stay architectural and never tangle diagonally.
 */
export function orthogonalBusPath(start: Point2D, end: Point2D, busY: number, radius = 10): string {
  const [sx, sy] = start;
  const [ex, ey] = end;
  if (Math.abs(sx - ex) < 4) return `M${sx} ${sy} L${ex} ${ey}`;
  const points: Point2D[] = [[sx, sy], [sx, busY], [ex, busY], [ex, ey]];
  return roundedDetour(points, radius);
}
