export const adjustmentControls = [
  ["brightness", "Brightness", -100, 100],
  ["contrast", "Contrast", -100, 100],
  ["saturation", "Saturation", -100, 100],
  ["hue", "Hue", -180, 180],
  ["warmth", "Warmth", -100, 100],
  ["highlights", "Highlights", -100, 100],
  ["shadows", "Shadows", -100, 100],
  ["sharpness", "Sharpness", 0, 100],
  ["fade", "Fade", 0, 100],
  ["vignette", "Vignette", 0, 100],
  ["sepia", "Sepia", 0, 100],
] as const;

type Adjustment = (typeof adjustmentControls)[number][0];
type Tone = Record<Adjustment, number>;

export type ImageCrop = { x: number; y: number; width: number; height: number };
export type ImageEdits = Tone & {
  crop?: ImageCrop;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
  preset?: string;
};

export const imagePresets = {
  Original: {},
  "Black & White": { saturation: -100 },
  Noir: { saturation: -100, contrast: 38, shadows: -22, vignette: 32 },
  "Silver Screen": { saturation: -100, brightness: 8, contrast: -12, fade: 16 },
  Sepia: { sepia: 82, saturation: -45, warmth: 14 },
  "Vintage Film": { sepia: 34, saturation: -26, warmth: 22, fade: 31, vignette: 25 },
  Polaroid: { warmth: 19, saturation: -15, fade: 25, brightness: 7 },
  "Golden Hour": { warmth: 45, highlights: 12, contrast: 10, saturation: 13 },
  "Blue Hour": { warmth: -45, brightness: -10, highlights: -12, saturation: -9 },
  "Teal & Orange": { hue: -16, contrast: 26, saturation: 22, warmth: 12 },
  "Bleach Bypass": { saturation: -53, contrast: 39, shadows: -18 },
  "Matte Film": { contrast: -13, fade: 36, saturation: -12, shadows: 15 },
  "Soft Portrait": { contrast: -16, warmth: 10, highlights: -11, shadows: 14 },
  "Crisp Detail": { sharpness: 62, contrast: 19, saturation: 8 },
  "High Key": { brightness: 23, highlights: 14, shadows: 35, contrast: -7 },
  "Low Key": { brightness: -17, contrast: 24, shadows: -27, vignette: 38 },
  Pastel: { brightness: 11, saturation: -25, fade: 23, contrast: -10 },
  "Cool Chrome": { warmth: -27, contrast: 24, saturation: -19, sharpness: 20 },
  "Desert Dust": { warmth: 28, sepia: 25, saturation: -30, fade: 18 },
  "Neon Pop": { saturation: 56, hue: 14, contrast: 25, sharpness: 24 },
  "Cross Process": { hue: 25, saturation: 20, contrast: 32, warmth: -11 },
} satisfies Record<string, Partial<Tone>>;

const bounded = (value: unknown, min: number, max: number, fallback = 0) =>
  typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export function normalizeImageEdits(value?: unknown): ImageEdits {
  const input = (value && typeof value === "object" ? value : {}) as Partial<ImageEdits>;
  const tone = Object.fromEntries(adjustmentControls.map(([key, , min, max]) => [key, bounded(input[key], min, max)])) as Tone;
  const x = bounded(input.crop?.x, 0, 0.98);
  const y = bounded(input.crop?.y, 0, 0.98);
  const width = bounded(input.crop?.width ?? 1, 0.02, 1 - x, 1 - x);
  const height = bounded(input.crop?.height ?? 1, 0.02, 1 - y, 1 - y);
  return {
    ...tone,
    rotation: bounded(input.rotation, -180, 180),
    flipX: input.flipX === true,
    flipY: input.flipY === true,
    ...(width < 1 || height < 1 ? { crop: { x, y, width, height } } : {}),
    ...(typeof input.preset === "string" && input.preset !== "Original" && Object.hasOwn(imagePresets, input.preset) ? { preset: input.preset } : {}),
  };
}

export function describeImageEdits(edits?: ImageEdits): string {
  if (!edits) return "";
  const values: string[] = [];
  if (edits.preset) values.push(edits.preset + " preset");
  if (edits.crop) {
    const { x, y, width, height } = edits.crop;
    const percent = (n: number) => Math.round(n * 100) + "%";
    values.push(`crop from ${percent(x)} left and ${percent(y)} top, ${percent(width)} wide × ${percent(height)} high`);
  }
  if (edits.rotation) values.push(`${edits.rotation}° rotation`);
  if (edits.flipX) values.push("horizontal flip");
  if (edits.flipY) values.push("vertical flip");
  for (const [key, label] of adjustmentControls) {
    if (edits[key]) values.push(label.toLowerCase() + " " + (edits[key] > 0 ? "+" : "") + edits[key] + (key === "hue" ? "°" : ""));
  }
  return values.join(", ");
}

export function imageEditsForStill(node: {
  compositionMedia?: string;
  imageEdits?: ImageEdits;
  approvedMedia?: string;
  approvedImageEdits?: ImageEdits;
}, url: string): ImageEdits | undefined {
  if (!url) return undefined;
  if (url === node.compositionMedia) return node.imageEdits;
  if (url === node.approvedMedia) return node.approvedImageEdits;
  return undefined;
}
