import type { CustomSkill, HtmlMode, NodeFormat, NodeKind, PlotBoard, StoryNode, TransitionKind } from "./types";

export const kinds: Record<NodeKind, [string, string]> = {
  keyframe: ["Keyframe", "diamond"],
  variant: ["Variant", "fork"],
  reference: ["Reference", "link"],
};

export const referenceRoles: string[] = [
  "Reference", "Identity", "Product", "Logo", "Background", "Style",
  "Outfit", "Prop", "Pose", "Camera", "First frame", "Last frame",
];

export const edgeRoles: string[] = [...referenceRoles, "Previous shot", "Next shot", "Parent frame", "Continuity"];

export const roleColor: Record<string, string> = {
  Reference: "#79c8f2",
  Continuity: "#c5a6ff",
  Identity: "#d5a6ff",
  Product: "#e9bb88",
  Logo: "#e5a3cf",
  Style: "#a6b0ef",
  Background: "#7fb6ee",
  Outfit: "#e4a8ba",
  Prop: "#e8ba84",
  Pose: "#86d8bf",
  Camera: "#b3a7f3",
  "First frame": "#e8bb83",
  "Last frame": "#ef9e91",
  "Previous shot": "#84c5ea",
  "Next shot": "#a4db95",
  "Parent frame": "#72bb9e",
};

export const formats: Record<NodeFormat, [string, string]> = {
  image: ["Image", "image"],
  sketch: ["Sketch", "pencil"],
  html: ["HTML", "code"],
  video: ["Video", "video"],
};

export const htmlModes: HtmlMode[] = ["motion", "static"];

export const cameras: string[] = [
  "Unspecified", "Establishing wide", "Medium shot", "Close-up", "Extreme close-up",
  "Over the shoulder", "Low angle", "High angle", "Dutch angle", "Top-down", "First-person POV",
];

export const cameraMoves: string[] = [
  "Static", "Push in", "Pull out", "Pan left", "Pan right", "Tilt up", "Tilt down", "Tracking", "Handheld", "Orbit",
];

export const transitionKinds: TransitionKind[] = ["cut", "crossfade", "fade-black"];

export const transitionLabels: Record<TransitionKind, string> = {
  cut: "Hard cut",
  crossfade: "Crossfade",
  "fade-black": "Fade through black",
};

const cameraMoveSkills: Record<string, string> = {
  "Push in": "Slow deliberate camera push-in toward the focal subject to build intensity.",
  "Pull out": "Smooth camera pull-out revealing surrounding environment and spatial context.",
  "Pan left": "Controlled horizontal pan from right to left across the scene.",
  "Pan right": "Controlled horizontal pan from left to right across the scene.",
  "Tilt up": "Vertical tilt upward to reveal height, scale, or an upper subject.",
  "Tilt down": "Vertical tilt downward from sky or environment onto the focal action.",
  Tracking: "Smooth lateral tracking move matching the subject's pace and screen direction.",
  Handheld: "Organic subtle handheld camera sway conveying immediacy and documentary energy.",
  Orbit: "Arcing orbital camera move circling around the subject while preserving focus.",
};

export const videoModes: string[] = ["Automatic", "Start / end frames", "Visual references", "Prompt only"];
export const ratios: string[] = ["16:9", "4:3", "1:1", "3:4", "9:16"];

export const referenceSkills: Record<string, string> = {
  Reference: "Use the source as general visual guidance for relevant details. Keep the target action and framing from the shot brief.",
  Identity: "Preserve recognizable facial structure, distinguishing features, hairline and body proportions across angle and lighting changes. Take wardrobe and pose from their own references when supplied.",
  Product: "Preserve the product silhouette, proportions, materials, finish and packaging layout. Reserve exact label art for an original artwork layer if one is placed.",
  Logo: "Treat the supplied logo as exact artwork. Preserve spelling, shape, spacing and colors. When it is already a placed layer, leave its area clear in the rendered base.",
  Background: "Carry over the location geometry, landmarks, depth and layout. Adapt perspective to the target camera and omit incidental people from the reference.",
  Style: "Carry over palette, texture, contrast, lighting character and medium. Keep the target subjects and composition.",
  Outfit: "Match garment cuts, layers, colors, materials and accessories. Follow explicit wardrobe changes in the shot brief.",
  Prop: "Keep the item's shape, size, material and orientation consistent. Maintain the stated hand, contact point or location through the action.",
  Pose: "Match the body orientation, gesture, weight distribution and contact points. Use the identity reference for appearance.",
  Camera: "Match the viewpoint, framing, horizon, subject scale and perspective within the target crop. An explicit target camera choice guides intentional deviations.",
  "First frame": "Treat this as the opening visual anchor. Match subject placement, pose and camera at the start of the motion.",
  "Last frame": "Treat this as the ending visual anchor. Resolve motion into the source pose, screen position and framing by the final beat.",
  "Previous shot": "Continue from this earlier moment. Preserve screen direction and contact points, then advance the action by the appropriate amount.",
  "Next shot": "Lead into this later moment. Keep the motion and placement plausible for reaching the later pose or camera state.",
  "Parent frame": "Preserve the parent's story beat and established details. Apply the changes requested for this variant.",
  Continuity: "Carry forward established identity, geography, screen direction, wardrobe and props unless the brief specifies a change.",
};

const cameraSkills: Record<string, string> = {
  Unspecified: "Choose a viewpoint that best communicates the story beat. Keep existing framing when making a targeted edit.",
  "Establishing wide": "Show the setting and spatial relationships. Keep the main subject legible at a small scale and include meaningful foreground and background.",
  "Medium shot": "Frame the principal subject around waist or torso height. Leave room for readable gestures and relevant interaction.",
  "Close-up": "Make the face or key detail fill the frame. Keep the focus on the eyes or point of interest and simplify the background.",
  "Extreme close-up": "Isolate one small detail at high magnification with a deliberate tight crop and a precise focus plane.",
  "Over the shoulder": "Use a foreground shoulder to frame the other subject. Maintain the eyeline and axis of action.",
  "Low angle": "Set the viewpoint below the subject and aim upward. Show the upward perspective naturally and preserve recognizable proportions.",
  "High angle": "Set the viewpoint above the subject and aim downward at an oblique angle. Make the relationship to the ground clear.",
  "Dutch angle": "Tilt the horizon deliberately with a controlled camera roll. Use the tilt consistently across the composition.",
  "Top-down": "Look straight down from overhead. Emphasize layout, spacing and clear silhouettes on the surface below.",
  "First-person POV": "Place the camera at the character's eye position. Show only hands, props and surroundings that would be visible from that viewpoint.",
};

const ratioSkills: Record<string, string> = {
  "16:9": "Compose a widescreen frame with room for horizontal action and a clear focal point. Use the frame edges deliberately.",
  "4:3": "Use a balanced standard landscape frame with tighter side margins and a strong central arrangement.",
  "1:1": "Compose for a square crop. Keep the key subject and any important gesture clear of all four edges.",
  "3:4": "Stack visual information vertically in a portrait frame while keeping comfortable room on both sides of the subject.",
  "9:16": "Compose natively for a vertical screen. Preserve key details in the middle and leave breathing room near the top and bottom.",
};

export type SkillPurpose = "image" | "sketch" | "html" | "htmlMotion" | "blockout" | "logo" | "video" | "refine";

const outputSkills: Record<SkillPurpose, string> = {
  image: "Compose one coherent still with deliberate framing, clean edges and a readable focal point.",
  sketch: "Prioritize silhouette, clear perspective guides, foreground/midground/background depth, and directional staging arrows with clean editable shapes.",
  html: "Create a legible composition with clear visual hierarchy and logical separation of subject, foreground and background.",
  htmlMotion: "Compose a cinematic, self-contained animated HTML5 + CSS3 @keyframes + inline SVG motion-graphic video clip timed to the shot duration. Use layered depth, smooth camera push/pan, kinetic typography, atmospheric lighting, and available {{KEYFRAME_N}} or {{REF_N}} tokens with zero scripts or external URLs.",
  blockout: "Use a few editable shapes to describe scale, relative position, depth and camera. Keep framing legible in the rendered view.",
  logo: "Use a clear scalable silhouette, deliberate spacing, limited colors and a transparent background.",
  video: "Describe one continuous shot. Specify who or what moves, camera movement, pace and the final beat.",
  refine: "Keep the user's creative intent and write a concise brief that makes the required changes and preserved details explicit.",
};

const videoInputSkills: Record<string, string> = {
  Automatic: "Use opening and closing anchors when available; otherwise draw on visual references appropriate to the chosen input mode.",
  "Start / end frames": "Use linked frame anchors to constrain the starting and ending poses, framing and motion direction.",
  "Visual references": "Use linked images as visual guides for identity, location or style; describe the desired framing and action explicitly.",
  "Prompt only": "Describe continuity in words because only the resulting text brief goes to the video renderer.",
};

export const shotSkills: Record<string, [string, string]> = {
  lighting: ["Lighting continuity", "Keep key light direction, color temperature and shadow softness consistent. Change the lighting deliberately when the shot calls for it."],
  movement: ["Readable movement", "Describe one action at a time. Establish anticipation, clear contact and follow-through with readable silhouettes."],
  screenDirection: ["Screen direction", "Preserve travel direction, eyelines and axis of action. Motivate any reversal with a clearly established camera change."],
  focus: ["Focus and depth", "Separate foreground, subject and background. Keep the intended subject sharp and control the depth of field."],
  copySpace: ["Room for titles", "Leave a clean, uncluttered region for a title or overlay inside the safe area of the selected ratio."],
  productHero: ["Product clarity", "Make the product identifiable at a glance with an unobstructed silhouette and controlled highlights. Protect exact artwork used in placed layers."],
  minimalEdit: ["Targeted edit", "Change only the named detail or marked region. Preserve framing, identity, lighting and untouched objects."],
  matchCut: ["Match cut", "Align the focal subject, gesture or silhouette with the adjacent shot to make the cut feel intentional."],
};

export type SkillEntry = [string, string];

export type ShotSkillContext = {
  shot: StoryNode;
  refs: { source: StoryNode; role: string }[];
  plot?: Partial<PlotBoard>;
  customSkills?: CustomSkill[];
};

export function normalizeCustomSkills(value: unknown): CustomSkill[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: CustomSkill[] = [];
  for (const item of value.slice(0, 64)) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Partial<CustomSkill>;
    const id = typeof raw.id === "string" ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 60) : "";
    const label = typeof raw.label === "string" ? raw.label.trim().slice(0, 60) : "";
    const guidance = typeof raw.guidance === "string" ? raw.guidance.trim().slice(0, 600) : "";
    if (!id || !label || !guidance || Object.hasOwn(shotSkills, id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label, guidance, scope: raw.scope === "studio" ? "studio" : "project" });
  }
  return out;
}

export function mergeCustomSkills(studioSkills?: CustomSkill[], projectSkills?: CustomSkill[]): CustomSkill[] {
  const byId = new Map<string, CustomSkill>();
  for (const skill of normalizeCustomSkills(studioSkills)) byId.set(skill.id, { ...skill, scope: "studio" });
  for (const skill of normalizeCustomSkills(projectSkills)) byId.set(skill.id, { ...skill, scope: "project" });
  return [...byId.values()];
}

export function validShotSkills(value: unknown, customSkills: CustomSkill[] = []): string[] {
  const customIds = new Set(customSkills.map((skill) => skill.id));
  return Array.isArray(value)
    ? [...new Set(value.filter((key): key is string => typeof key === "string" && (Object.hasOwn(shotSkills, key) || customIds.has(key))))]
    : [];
}

export function shotSkillEntries(
  { shot, refs, plot, customSkills = [] }: ShotSkillContext,
  purpose: SkillPurpose = shot.format,
  includeLinks = true,
): SkillEntry[] {
  const isMotionHTML = purpose === "html" && shot.htmlMode !== "static";
  const entries: [string, string | undefined][] = [
    [
      purpose === "refine" ? "Prompt refinement" : purpose === "blockout" ? "3D blockout" : purpose === "logo" ? "SVG logo" : isMotionHTML ? "HTML motion clip" : formats[shot.format][0] + " output",
      isMotionHTML ? outputSkills.htmlMotion : outputSkills[purpose],
    ],
    ["Camera · " + shot.camera, cameraSkills[shot.camera]],
    ["Aspect ratio · " + shot.ratio, ratioSkills[shot.ratio]],
  ];
  if (shot.cameraMove && shot.cameraMove !== "Static" && cameraMoveSkills[shot.cameraMove]) {
    entries.push(["Camera movement · " + shot.cameraMove, cameraMoveSkills[shot.cameraMove]]);
  }
  if (plot?.theme?.trim()) entries.push(["Project theme", plot.theme.trim()]);
  if (shot.format === "video" && purpose !== "image") {
    const mode = shot.videoMode || videoModes[0];
    entries.push(["Video inputs · " + mode, videoInputSkills[mode]]);
  }
  if (shot.referenceRole && shot.referenceRole !== "Reference") {
    entries.push(["Reference purpose · " + shot.referenceRole, referenceSkills[shot.referenceRole]]);
  }
  if (shot.cameraCapture) {
    entries.push(["Captured camera view", "Use the captured view for staging, perspective and object placement. Keep its framing when rendering the shot."]);
  }
  if (shot.depthMedia) {
    entries.push(["Depth pass", "Respect foreground-to-background depth separation from the captured 3D depth map."]);
  }
  if (shot.marks?.length) {
    entries.push(["Marked revision", "Use the numbered regions and notes as edit instructions. Preserve unmarked content and omit the markup from the result."]);
  }
  if (shot.layers?.length) {
    entries.push(["Placed artwork", "Keep the placement area clear in the generated base. Frameby reapplies the original artwork."]);
  }
  const customById = new Map(normalizeCustomSkills(customSkills).map((skill) => [skill.id, skill]));
  for (const key of validShotSkills(shot.skills, [...customById.values()])) {
    if (Object.hasOwn(shotSkills, key)) entries.push(shotSkills[key]);
    else {
      const custom = customById.get(key);
      if (custom) entries.push([custom.label, custom.guidance]);
    }
  }
  if (includeLinks) {
    for (const { source, role } of refs) entries.push([role + " · " + source.title, referenceSkills[role]]);
  }
  return entries.filter((entry): entry is SkillEntry => Boolean(entry[1]));
}

export function skillText(entries: SkillEntry[]): string {
  return entries.map(([label, guidance]) => "- " + label + ": " + guidance).join("\n");
}
