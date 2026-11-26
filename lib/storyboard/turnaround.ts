import type { AssetView, StoryNode } from "./types";

export type TurnaroundAngle = {
  id: string;
  label: string;
  promptCue: string;
  matchKeywords: string[];
};

export const TURNAROUND_ANGLES: TurnaroundAngle[] = [
  {
    id: "front",
    label: "Front",
    promptCue: "straight-on front view, centered neutral lighting, preserving exact identity, proportions, materials, and details",
    matchKeywords: ["front", "establishing", "medium", "facing", "straight-on", "hero", "portrait"],
  },
  {
    id: "three-quarter-left",
    label: "3/4 Left",
    promptCue: "three-quarter front-left angle (45 degrees), showing side depth and front silhouette consistently",
    matchKeywords: ["3/4", "three-quarter", "angle", "diagonal", "over the shoulder", "dutch"],
  },
  {
    id: "side-profile",
    label: "Side Profile",
    promptCue: "clean 90-degree side profile view, matching silhouette, garment/product contours, and scale",
    matchKeywords: ["side", "profile", "lateral", "tracking", "pan"],
  },
  {
    id: "back",
    label: "Back",
    promptCue: "rear 180-degree back view showing back details, hair/garment/packaging back consistently",
    matchKeywords: ["back", "behind", "rear", "away", "over the shoulder", "from behind"],
  },
  {
    id: "top-down",
    label: "Top-down",
    promptCue: "overhead 90-degree top-down flat-lay view showing exact top surfaces, proportions, and layout",
    matchKeywords: ["top-down", "top down", "overhead", "bird", "flat-lay", "high angle", "above"],
  },
  {
    id: "detail-closeup",
    label: "Detail Close-up",
    promptCue: "macro detail close-up highlighting key surface textures, craftsmanship, logo/face detail cleanly",
    matchKeywords: ["close-up", "extreme close-up", "macro", "detail", "closeup", "tight"],
  },
];

export const DEFAULT_TURNAROUND_IDS = ["front", "three-quarter-left", "side-profile", "back", "top-down", "detail-closeup"];

export function buildTurnaroundViewPrompt(node: StoryNode, angle: TurnaroundAngle): string {
  const role = node.referenceRole || "Reference";
  const baseNotes = (node.prompt || "").trim();
  return [
    `Turnaround reference sheet view (${angle.label}) of ${node.title} (${role}).`,
    `Render the exact same subject from the attached reference still in a ${angle.promptCue}.`,
    baseNotes ? `Subject notes: ${baseNotes}` : "",
    "Clean studio backdrop, consistent scale, color palette, and materials; no text labels or watermarks.",
  ].filter(Boolean).join(" ");
}

/**
 * Auto-suggests the best matching AssetView label for a target shot based on its camera angle and prompt.
 */
export function suggestViewForShot(
  views: AssetView[] | undefined,
  camera: string | undefined,
  prompt: string | undefined,
): string | undefined {
  if (!Array.isArray(views) || views.length === 0) return undefined;
  const camLower = (camera || "").toLowerCase();
  const promptLower = (prompt || "").toLowerCase();
  const haystack = `${camLower} ${promptLower}`.trim();
  if (!haystack) return undefined;

  let bestLabel: string | undefined;
  let bestScore = 0;

  for (const view of views) {
    const labelLower = view.label.toLowerCase();
    let score = 0;

    // Direct match on view label in camera or prompt
    if (camLower && (camLower.includes(labelLower) || labelLower.includes(camLower))) score += 10;
    if (promptLower.includes(labelLower)) score += 6;

    // Match via canonical turnaround angle keywords
    const angle = TURNAROUND_ANGLES.find(
      (a) => a.label.toLowerCase() === labelLower || a.id === labelLower.replace(/\s+/g, "-"),
    );
    if (angle) {
      for (const kw of angle.matchKeywords) {
        if (camLower.includes(kw)) score += 8;
        else if (promptLower.includes(kw)) score += 4;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestLabel = view.label;
    }
  }

  return bestScore > 0 ? bestLabel : undefined;
}
