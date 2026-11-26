export const contactSheetLayouts = [
  { id: "detailed", title: "Detailed storyboard", description: "2 × 2 with prompts and voiceover", columns: 2, rows: 2, width: 612, height: 792 },
  { id: "compact", title: "Compact contact sheet", description: "3 × 2 with timings and camera notes", columns: 3, rows: 2, width: 792, height: 612 },
  { id: "pitch", title: "Landscape pitch deck", description: "One shot per page", columns: 1, rows: 1, width: 792, height: 612 },
] as const;

export type ContactSheetLayout = (typeof contactSheetLayouts)[number];

export function fitSheetText(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text;
  const chars = Array.from(text);
  let firstTooWide = chars.length;
  let fits = 0;
  while (fits + 1 < firstTooWide) {
    const candidate = Math.floor((fits + firstTooWide) / 2);
    if (ctx.measureText(chars.slice(0, candidate).join("") + "…").width <= width) fits = candidate;
    else firstTooWide = candidate;
  }
  return chars.slice(0, fits).join("").trimEnd() + "…";
}

export function sheetTextLines(ctx: CanvasRenderingContext2D, text: string, width: number, limit: number): string[] {
  const lines: string[] = [];
  const paragraphs = text.trim().split(/\r\n|\r|\n/);
  for (const paragraph of paragraphs) {
    let line = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? line + " " + word : word;
      if (line && ctx.measureText(candidate).width > width) {
        lines.push(line);
        line = word;
      } else line = candidate;
      if (lines.length > limit) break;
    }
    lines.push(line);
    if (lines.length > limit) break;
  }
  const visible = lines.slice(0, limit).map((line) => fitSheetText(ctx, line, width));
  if (lines.length > limit && !visible[limit - 1].endsWith("…")) {
    visible[limit - 1] = fitSheetText(ctx, visible[limit - 1] + "…", width);
  }
  return visible;
}
