import type { Point2D, SketchStroke, StrokeKind } from "./types";

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

export function parseVectorSketch(value: string): SketchStroke[] {
  const parsed = JSON.parse(value.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "")) as { strokes?: unknown[] };
  const strokes: SketchStroke[] = Array.isArray(parsed.strokes)
    ? parsed.strokes.slice(0, 72).flatMap((rawStroke) => {
        if (!rawStroke || typeof rawStroke !== "object") return [];
        const stroke = rawStroke as { points?: unknown; kind?: unknown; color?: unknown; size?: unknown };
        if (!Array.isArray(stroke.points)) return [];
        const points: Point2D[] = stroke.points
          .slice(0, 120)
          .filter((point): point is [number, number] => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite))
          .map(([x, y]) => [clamp(x, 0, 1) * 960, clamp(y, 0, 1) * 540]);
        const kind = (["freehand", "line", "rect", "arrow"].includes(String(stroke.kind)) ? stroke.kind : "freehand") as StrokeKind;
        return points.length > 1
          ? [{ kind, points, color: typeof stroke.color === "string" && /^#[a-f\d]{6}$/i.test(stroke.color) ? stroke.color : "#302942", size: clamp(Number(stroke.size) || 3, 1, 16) }]
          : [];
      })
    : [];
  if (!strokes.length) throw new Error("The model returned no editable lines. Try a simpler sketch brief.");
  return strokes;
}

export function sketchToSvg(strokes: SketchStroke[]): string {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 540" preserveAspectRatio="none">' +
    '<rect width="960" height="540" fill="#f1ede6"/>' + strokes.map((stroke) => {
      const [x1, y1] = stroke.points[0];
      const [x2, y2] = stroke.points[stroke.points.length - 1];
      const paint = ' fill="none" stroke="' + stroke.color + '" stroke-width="' + stroke.size + '" stroke-linecap="round" stroke-linejoin="round"';
      if (stroke.kind === "rect") return '<rect x="' + Math.min(x1, x2) + '" y="' + Math.min(y1, y2) + '" width="' + Math.abs(x2 - x1) + '" height="' + Math.abs(y2 - y1) + '"' + paint + '/>';
      const points = stroke.kind === "freehand" ? stroke.points : [stroke.points[0], stroke.points[stroke.points.length - 1]];
      const line = '<polyline points="' + points.map((pair) => pair.join(",")).join(" ") + '"' + paint + '/>';
      if (stroke.kind !== "arrow") return line;
      const angle = Math.atan2(y2 - y1, x2 - x1), head = Math.max(12, stroke.size * 3.2);
      const corner = (side: number) => [x2 - head * Math.cos(angle + side * Math.PI / 6), y2 - head * Math.sin(angle + side * Math.PI / 6)].join(",");
      return line + '<polyline points="' + corner(1) + ' ' + x2 + ',' + y2 + ' ' + corner(-1) + '"' + paint + '/>';
    }).join("") + '</svg>';
}
