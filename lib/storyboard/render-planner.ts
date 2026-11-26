import { describeImageEdits, imageEditsForStill } from "./image-edits";
import { mergeCustomSkills, referenceSkills, shotSkillEntries, skillText, videoModes } from "./guidance";
import type {
  CatalogCapabilityStatus,
  CustomSkill,
  EdgePolicy,
  ImageModelCatalogEntry,
  ModelCatalogSnapshot,
  PlotBoard,
  PreparedPromptInfo,
  RenderConflict,
  RenderCostEstimate,
  RenderInputItem,
  RenderMode,
  RenderPlan,
  StoryEdge,
  StoryNode,
  StoryProject,
  StudioModels,
  VideoModelCatalogEntry,
} from "./types";

export const DEFAULT_REFERENCE_IMAGE_MODEL = "google/gemini-2.5-flash-image-preview";
export const MOCK_IMAGE_TEXT_MODEL = "mock/image-text-only";
export const MOCK_IMAGE_REF_MODEL = "mock/image-ref";
export const MOCK_VIDEO_FRAMES_MODEL = "mock/video-frames";
export const MOCK_VIDEO_REFS_MODEL = "mock/video-refs";
export const MOCK_SPEECH_MODEL = "mock/speech";
export const MOCK_TEXT_MODEL = "mock/text";

export const BUILTIN_IMAGE_CATALOG: ImageModelCatalogEntry[] = [
  {
    id: "recraft/recraft-v4.1-flash-v2:free",
    name: "Recraft v4.1 Flash v2 (Free)",
    supported_parameters: { input_references: { max: 0 }, seed: false, mask: false },
    supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
    pricing: { image: 0 },
  },
  {
    id: "recraft/recraft-v4.1-flash-v2",
    name: "Recraft v4.1 Flash v2",
    supported_parameters: { input_references: { max: 0 }, seed: false, mask: false },
    supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
    pricing: { image: 0.04 },
  },
  {
    id: "google/gemini-2.5-flash-image-preview",
    name: "Gemini 2.5 Flash Image Preview",
    supported_parameters: { input_references: { max: 4 }, seed: true, mask: false },
    supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
    pricing: { image: 0.039 },
  },
  {
    id: "google/gemini-3-pro-image-preview",
    name: "Gemini 3 Pro Image Preview",
    supported_parameters: { input_references: { max: 6 }, seed: true, mask: false },
    supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
    pricing: { image: 0.08 },
  },
  {
    id: "openai/gpt-image-1",
    name: "OpenAI GPT Image 1",
    supported_parameters: { input_references: { max: 4 }, seed: false, mask: true },
    supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
    pricing: { image: 0.04 },
  },
  {
    id: MOCK_IMAGE_TEXT_MODEL,
    name: "Mock Image (Text-only)",
    supported_parameters: { input_references: { max: 0 }, seed: true, mask: false },
    supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
    pricing: { image: 0 },
  },
  {
    id: MOCK_IMAGE_REF_MODEL,
    name: "Mock Image (Visual References)",
    supported_parameters: { input_references: { max: 4 }, seed: true, mask: false },
    supported_aspect_ratios: ["16:9", "4:3", "1:1", "3:4", "9:16"],
    pricing: { image: 0.02 },
  },
];

export const BUILTIN_VIDEO_CATALOG: VideoModelCatalogEntry[] = [
  {
    id: MOCK_VIDEO_FRAMES_MODEL,
    name: "Mock Video (Start/End Frames)",
    supported_frame_images: ["first_frame", "last_frame"],
    supported_durations: [4, 6, 8],
    supported_aspect_ratios: ["16:9", "9:16", "1:1"],
    supported_resolutions: ["720p", "1080p"],
    supported_parameters: { input_references: { max: 3 }, seed: true, combine_frames_and_references: false },
    pricing: { per_second: 0.05 },
  },
  {
    id: MOCK_VIDEO_REFS_MODEL,
    name: "Mock Video (Visual References)",
    supported_frame_images: ["first_frame"],
    supported_durations: [4, 5, 8],
    supported_aspect_ratios: ["16:9", "9:16", "1:1"],
    supported_resolutions: ["720p", "1080p"],
    supported_parameters: { input_references: { max: 4 }, seed: true, combine_frames_and_references: true },
    pricing: { per_second: 0.06 },
  },
];

export const edgePolicies: EdgePolicy[] = ["required", "preferred", "context"];

export function isValidEdgePolicy(value: unknown): value is EdgePolicy {
  return value === "required" || value === "preferred" || value === "context";
}

/**
 * Deterministic 64-bit FNV-1a hex digest that works identically in Node and browser runtimes.
 */
export function stableHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  const a = (h1 >>> 0).toString(16).padStart(8, "0");
  const b = (h2 >>> 0).toString(16).padStart(8, "0");
  return `${a}${b}`;
}

export function computeMediaVersion(url: string | undefined | null): string {
  const clean = (url || "").trim();
  if (!clean) return "";
  return `v_${stableHash(`${clean.length}:${clean.slice(0, 128)}:${clean.slice(-128)}:${stableHash(clean)}`)}`;
}

export function safeStillUrl(value: string | undefined | null): string {
  if (!value || typeof value !== "string") return "";
  const trimmed = value.trim();
  if (
    /^data:image\/(png|jpeg|jpg|webp|gif|avif|svg\+xml);base64,/i.test(trimmed) ||
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith("/storyboard/") ||
    trimmed.startsWith("/api/media/")
  ) {
    return trimmed;
  }
  return "";
}

export function resolveNodeStill(node: StoryNode, useApproval = true, selectedView?: string): { url: string; version: string; selectedView?: string } {
  if (selectedView && Array.isArray(node.assetViews)) {
    const match = node.assetViews.find((view) => view.label === selectedView && safeStillUrl(view.media));
    if (match) {
      return {
        url: match.media,
        version: computeMediaVersion(match.media),
        selectedView: match.label,
      };
    }
  }
  if (useApproval && safeStillUrl(node.approvedMedia)) {
    return {
      url: node.approvedMedia!,
      version: node.approvedMediaVersion || computeMediaVersion(node.approvedMedia!),
    };
  }
  const composition = safeStillUrl(node.compositionMedia);
  if (composition) return { url: composition, version: computeMediaVersion(composition) };
  if (node.format === "html" && node.htmlView === "blockout" && safeStillUrl(node.blockoutMedia)) {
    return {
      url: node.blockoutMedia!,
      version: computeMediaVersion(node.blockoutMedia!),
    };
  }
  if (node.format === "image" || node.format === "sketch") {
    const url = safeStillUrl(node.media) || safeStillUrl(node.inputMedia);
    if (url) return { url, version: computeMediaVersion(url) };
  }
  // An HTTPS or stored media URL on a video node can be a clip.
  const fallback = node.format === "video"
    ? (/^data:image\//i.test(node.inputMedia || "") ? safeStillUrl(node.inputMedia) : "")
    : safeStillUrl(node.media) || safeStillUrl(node.inputMedia);
  return { url: fallback, version: computeMediaVersion(fallback) };
}

export function effectiveEdgePolicy(edge: StoryEdge, mode: RenderMode, videoStrategy?: "frames" | "references" | "prompt_only"): EdgePolicy {
  if (isValidEdgePolicy(edge.policy)) return edge.policy;
  if (mode === "video" && videoStrategy === "frames" && (edge.role === "First frame" || edge.role === "Last frame")) {
    return "required";
  }
  return "preferred";
}

export function parsePrice(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

export function findImageModelEntry(modelId: string, catalog?: ModelCatalogSnapshot): ImageModelCatalogEntry | undefined {
  const target = (modelId || "").trim();
  if (!target) return undefined;
  const fromCatalog = catalog?.imageModels?.find((item) => item.id === target || item.canonical_slug === target);
  if (fromCatalog) return fromCatalog;
  return BUILTIN_IMAGE_CATALOG.find((item) => item.id === target || item.canonical_slug === target);
}

export function findVideoModelEntry(modelId: string, catalog?: ModelCatalogSnapshot): VideoModelCatalogEntry | undefined {
  const target = (modelId || "").trim();
  if (!target) return undefined;
  const fromCatalog = catalog?.videoModels?.find((item) => item.id === target || item.canonical_slug === target);
  if (fromCatalog) return fromCatalog;
  return BUILTIN_VIDEO_CATALOG.find((item) => item.id === target || item.canonical_slug === target);
}

export function suggestReferenceCapableImageModel(currentModel: string, catalog?: ModelCatalogSnapshot, mockMode = false): string {
  if (mockMode || currentModel.startsWith("mock/")) return MOCK_IMAGE_REF_MODEL;
  const fromCatalog = catalog?.imageModels?.find(
    (item) => (item.supported_parameters?.input_references?.max ?? 0) > 0 && item.id !== currentModel,
  );
  if (fromCatalog) return fromCatalog.id;
  return DEFAULT_REFERENCE_IMAGE_MODEL;
}

export function htmlMediaTokens(project: StoryProject, node?: StoryNode): Record<string, string> {
  const tokens: Record<string, string> = {};
  const nodes = new Map(project.nodes.map((item) => [item.id, item]));
  if (node) {
    const own = resolveNodeStill(node, false).url;
    if (own) tokens.SHOT_IMAGE = own;
    project.edges.filter((edge) => edge.to === node.id && nodes.has(edge.from)).forEach((edge, i) => {
      const still = resolveNodeStill(nodes.get(edge.from)!, true, edge.selectedView).url;
      if (still) tokens["REF_" + (i + 1)] = still;
    });
  }
  (node?.htmlFrameIds ?? project.sequence).forEach((id, i) => {
    const frame = nodes.get(id);
    const still = frame && resolveNodeStill(frame).url;
    if (still) tokens["KEYFRAME_" + (i + 1)] = still;
  });
  return tokens;
}

export function resolveHtmlBindings(project: StoryProject, node: StoryNode): {
  tokensFound: string[];
  resolved: string[];
  missing: string[];
  valid: boolean;
} {
  const tokens = htmlMediaTokens(project, node);
  const keys = [...new Set([...(node.html || "").matchAll(/\{\{(KEYFRAME_\d+|REF_\d+|SHOT_IMAGE)\}\}/g)].map((match) => match[1]))];
  const token = (key: string) => "{{" + key + "}}";
  const resolved = keys.filter((key) => tokens[key]).map(token);
  const missing = keys.filter((key) => !tokens[key]).map(token);
  return { tokensFound: keys.map(token), resolved, missing, valid: missing.length === 0 };
}

export function getStaleReferenceSources(project: StoryProject, node: StoryNode): RenderPlan["staleReferences"] {
  const used = node.sourceAssetVersions;
  if (!used || typeof used !== "object") return [];
  const stale: RenderPlan["staleReferences"] = [];
  for (const edge of project.edges) {
    if (edge.to !== node.id) continue;
    const usedVersion = used[edge.from];
    if (!usedVersion) continue;
    const source = project.nodes.find((n) => n.id === edge.from);
    if (!source) continue;
    const current = resolveNodeStill(source, true, edge.selectedView);
    if (current.version && current.version !== usedVersion) {
      stale.push({
        sourceNodeId: source.id,
        sourceTitle: source.title,
        role: edge.role,
        usedVersion,
        currentVersion: current.version,
      });
    }
  }
  return stale;
}

export function getStaleDownstreamNodes(project: StoryProject, sourceNodeId: string): StoryNode[] {
  return project.nodes.filter((node) => {
    if (node.id === sourceNodeId) return false;
    return getStaleReferenceSources(project, node).some((item) => item.sourceNodeId === sourceNodeId);
  });
}

export function buildRevisionInstructions(node: StoryNode): string {
  if (!node.marks?.length) return "";
  return (
    "Revision instructions. Keep unmarked areas, identity, lighting and composition stable unless explicitly changed. The pink marks are guidance only; omit them from the result.\n" +
    node.marks
      .map((mark, i) => {
        const xs = mark.points.map((pt) => pt[0]);
        const ys = mark.points.map((pt) => pt[1]);
        const left = Math.round(Math.min(...xs) * 100);
        const top = Math.round(Math.min(...ys) * 100);
        const right = Math.round(Math.max(...xs) * 100);
        const bottom = Math.round(Math.max(...ys) * 100);
        return `Mark ${i + 1} (area from ${left}% x, ${top}% y to ${right}% x, ${bottom}% y): ${mark.note.trim() || "Revise this region according to the shot prompt."}`;
      })
      .join("\n")
  );
}

export function formatPlotText(plot?: Partial<PlotBoard>): string {
  if (!plot) return "";
  const lines: string[] = [];
  if (plot.background?.trim()) lines.push("Plot background: " + plot.background.trim());
  if (plot.theme?.trim()) lines.push("Plot theme: " + plot.theme.trim());
  if (plot.motifs?.trim()) lines.push("Visual motifs: " + plot.motifs.trim());
  return lines.join("\n");
}

export function computeShotContentRevision(project: StoryProject, node: StoryNode): string {
  const incomingEdges = project.edges
    .filter((edge) => edge.to === node.id)
    .sort((a, b) => a.from.localeCompare(b.from) || a.role.localeCompare(b.role));

  const edgeFingerprints = incomingEdges.map((edge) => {
    const source = project.nodes.find((n) => n.id === edge.from);
    const resolved = source ? resolveNodeStill(source, true, edge.selectedView) : { url: "", version: "" };
    return {
      from: edge.from,
      role: edge.role,
      policy: edge.policy || "",
      selectedView: edge.selectedView || "",
      version: resolved.version,
      prompt: source?.prompt || "",
      imageEdits: source && imageEditsForStill(source, resolved.url),
    };
  });

  const payload = {
    nodeId: node.id,
    title: node.title,
    format: node.format,
    htmlMode: node.htmlMode,
    videoMode: node.videoMode || videoModes[0],
    prompt: node.prompt,
    camera: node.camera,
    cameraMove: node.cameraMove || "",
    ratio: node.ratio,
    seconds: node.seconds,
    speechText: node.speechText,
    speechVoice: node.speechVoice,
    skills: node.skills || [],
    marks: node.marks || [],
    ...(node.imageEdits ? { imageEdits: node.imageEdits, editedStill: computeMediaVersion(node.compositionMedia) } : {}),
    markupVersion: computeMediaVersion(node.markupMedia),
    markupBaseVersion: computeMediaVersion(node.markupBase),
    cameraCaptureVersion: computeMediaVersion(node.cameraCapture),
    depthMediaVersion: computeMediaVersion(node.depthMedia),
    normalMediaVersion: computeMediaVersion(node.normalMedia),
    plot: project.plot || {},
    customSkills: project.customSkills || [],
    edges: edgeFingerprints,
  };
  return `crev_${stableHash(JSON.stringify(payload))}`;
}

export function computeShotRevision(
  project: StoryProject,
  node: StoryNode,
  models: Partial<StudioModels>,
  mode: RenderMode,
  seed?: number | null,
): { shotRevision: string; assetVersions: Record<string, string> } {
  const incomingEdges = project.edges
    .filter((edge) => edge.to === node.id)
    .sort((a, b) => a.from.localeCompare(b.from) || a.role.localeCompare(b.role));

  const assetVersions: Record<string, string> = {};
  const edgeFingerprints = incomingEdges.map((edge) => {
    const source = project.nodes.find((n) => n.id === edge.from);
    const resolved = source ? resolveNodeStill(source, true, edge.selectedView) : { url: "", version: "" };
    if (source && resolved.version) assetVersions[source.id] = resolved.version;
    return {
      from: edge.from,
      role: edge.role,
      policy: edge.policy || "",
      selectedView: edge.selectedView || "",
      version: resolved.version,
      prompt: source?.prompt || "",
      imageEdits: source && imageEditsForStill(source, resolved.url),
    };
  });

  const ownStill = resolveNodeStill(node, false);
  const payload = {
    mode,
    nodeId: node.id,
    title: node.title,
    format: node.format,
    htmlMode: node.htmlMode,
    videoMode: node.videoMode || videoModes[0],
    prompt: node.prompt,
    camera: node.camera,
    ratio: node.ratio,
    seconds: node.seconds,
    speechText: node.speechText,
    speechVoice: node.speechVoice,
    skills: node.skills || [],
    marks: node.marks || [],
    ...(node.imageEdits ? { imageEdits: node.imageEdits, editedStill: computeMediaVersion(node.compositionMedia) } : {}),
    markupVersion: computeMediaVersion(node.markupMedia),
    markupBaseVersion: computeMediaVersion(node.markupBase),
    cameraCaptureVersion: computeMediaVersion(node.cameraCapture),
    ownStillVersion: ownStill.version,
    plot: project.plot || {},
    models: {
      text: models.text || "",
      image: models.image || "",
      video: models.video || "",
      speech: models.speech || "",
    },
    seed: seed ?? null,
    edges: edgeFingerprints,
  };

  return {
    shotRevision: `rev_${stableHash(JSON.stringify(payload))}`,
    assetVersions,
  };
}

export type BuildRenderPlanOptions = {
  project: StoryProject;
  node: StoryNode;
  models: Partial<StudioModels>;
  mode?: RenderMode;
  catalog?: ModelCatalogSnapshot;
  preparedPrompt?: PreparedPromptInfo | null;
  seed?: number | null;
  mockMode?: boolean;
  studioCustomSkills?: CustomSkill[];
};

export function buildRenderPlan(options: BuildRenderPlanOptions): RenderPlan {
  const { project, node, models, catalog, seed } = options;
  const mockMode = Boolean(options.mockMode);
  const customSkills = mergeCustomSkills(options.studioCustomSkills, project.customSkills);
  const mode: RenderMode =
    options.mode ||
    (node.format === "html" && node.htmlMode !== "static" ? "html-motion" : node.format);

  const textModel = (models.text || (mockMode ? MOCK_TEXT_MODEL : "")).trim();
  const rendererModel =
    mode === "video"
      ? (models.video || (mockMode ? MOCK_VIDEO_FRAMES_MODEL : "")).trim()
      : mode === "speech"
        ? (models.speech || (mockMode ? MOCK_SPEECH_MODEL : "")).trim()
        : mode === "image"
          ? (models.image || (mockMode ? MOCK_IMAGE_TEXT_MODEL : "")).trim()
          : textModel;

  const { shotRevision, assetVersions } = computeShotRevision(project, node, {
    ...models,
    text: textModel,
    image: mode === "image" ? rendererModel : models.image || "",
    video: mode === "video" ? rendererModel : models.video || "",
    speech: mode === "speech" ? rendererModel : models.speech || "",
  }, mode, seed);

  const incomingLinks = project.edges
    .filter((edge) => edge.to === node.id)
    .map((edge) => ({ edge, source: project.nodes.find((n) => n.id === edge.from) }))
    .filter((entry): entry is { edge: StoryEdge; source: StoryNode } => Boolean(entry.source));

  const refsForSkills = incomingLinks.map(({ source, edge }) => ({ source, role: edge.role }));
  const skillPurpose = mode === "html-motion" ? "html" : mode === "speech" ? "image" : mode;
  const effectiveSkills = shotSkillEntries({ shot: node, refs: refsForSkills, plot: project.plot, customSkills }, skillPurpose);
  const plotText = formatPlotText(project.plot);
  const revisionNotes = buildRevisionInstructions(node);

  const preparedPrompt: PreparedPromptInfo | null = options.preparedPrompt
    ? {
        ...options.preparedPrompt,
        stale:
          options.preparedPrompt.shotRevision !== shotRevision ||
          (Boolean(textModel) && options.preparedPrompt.textModel !== textModel),
      }
    : null;

  const staleReferences = getStaleReferenceSources(project, node);
  const conflicts: RenderConflict[] = [];
  if (node.removed) conflicts.push({ code: "removed-node", severity: "error", message: "This node was removed.", actions: [] });
  const items: RenderInputItem[] = [];

  // Text model inputs
  const textStills: RenderPlan["textModelInputs"]["stills"] = [];
  const seenTextUrls = new Set<string>();
  const pushTextStill = (sourceNodeId: string, title: string, role: string, url: string, version: string, selectedView?: string) => {
    if (!url || seenTextUrls.has(url)) return;
    seenTextUrls.add(url);
    textStills.push({ sourceNodeId, title, role, thumbnail: url, assetVersion: version, selectedView });
  };

  for (const [role, media] of [
    ["Clean base for revision", node.markupBase], ["Numbered edit markup", node.markupMedia], ["3D camera capture", node.cameraCapture], ["3D depth pass", node.depthMedia], ["3D normal pass", node.normalMedia],
  ] as const) {
    if (media) pushTextStill(node.id, node.title, role, media, computeMediaVersion(media));
  }
  for (const { edge, source } of incomingLinks) {
    if (edge.autoKeyframe && edge.policy === "context") continue;
    const resolved = resolveNodeStill(source, true, edge.selectedView);
    if (resolved.url) {
      pushTextStill(source.id, source.title, edge.role, resolved.url, resolved.version, resolved.selectedView);
    }
  }
  const ownStill = resolveNodeStill(node, false);
  if (ownStill.url) {
    pushTextStill(node.id, node.title, node.imageEdits ? "Edited still" : "Current shot", ownStill.url, ownStill.version);
  }

  for (const { edge, source } of incomingLinks) {
    if (!edge.autoKeyframe || edge.policy !== "context") continue;
    const resolved = resolveNodeStill(source, true, edge.selectedView);
    pushTextStill(source.id, source.title, edge.role, resolved.url, resolved.version, resolved.selectedView);
  }

  const compositionTokens = mode === "html" || mode === "html-motion" ? htmlMediaTokens(project, node) : null;
  if (compositionTokens) {
    (node.htmlFrameIds ?? project.sequence).slice(0, 12).forEach((id, index) => {
      const frame = project.nodes.find((item) => item.id === id);
      const token = "KEYFRAME_" + (index + 1);
      const url = compositionTokens[token];
      if (frame && url) pushTextStill(frame.id, frame.title, "{{" + token + "}}", url, computeMediaVersion(url));
    });
  }

  const hasContextForImage = Boolean(
    incomingLinks.length || ownStill.url || node.media || node.html || node.inputMedia || (node.markupMedia && node.markupBase),
  );
  const textPrepNeeded =
    mode === "speech"
      ? false
      : mode === "image"
        ? hasContextForImage
        : true;

  const textPrepReason =
    mode === "speech"
      ? "Speech renders the exact voiceover script directly; no text-model rewrite runs."
      : mode === "image"
        ? hasContextForImage
          ? "Text/vision model reads linked stills, shot notes, and markups to write the image brief."
          : "Standalone prompt without linked references; no text-model preparation call is needed."
        : mode === "video"
          ? "Text/vision model compiles motion continuity brief from linked references and shot notes."
          : "Text/vision model directly generates this output.";

  const directPromptPreview =
    mode === "speech"
      ? (node.speechText || "").trim()
      : preparedPrompt && !preparedPrompt.stale
        ? preparedPrompt.prompt
        : [
            node.prompt.trim() || "(Prepared by text/vision model from shot context)",
            revisionNotes,
            ...(node.imageEdits ? [`Saved image treatment: ${describeImageEdits(node.imageEdits)}. Use the edited still's framing and look as reference. Preserve the treatment where relevant, without applying it twice.`] : []),
            ...incomingLinks.flatMap(({ edge, source }) => {
              const resolved = resolveNodeStill(source, true, edge.selectedView);
              const treatment = describeImageEdits(imageEditsForStill(source, resolved.url));
              return treatment ? [`Saved treatment for ${edge.role} reference ${source.title}: ${treatment}.`] : [];
            }),
            plotText,
            compositionTokens && Object.keys(compositionTokens).length ? "Available still placeholders: " + Object.keys(compositionTokens).map((key) => "{{" + key + "}}").join(", ") : "",
            `Camera angle: ${node.camera}. Aspect ratio: ${node.ratio}. Duration: ${node.seconds}s.`,
            ...incomingLinks.filter(({ source }) => source.prompt).map(({ edge, source }) => `Reference notes (${edge.role}) for ${source.title}: ${source.prompt.slice(0, 1500)}`),
            effectiveSkills.length ? `Generation skills:\n${skillText(effectiveSkills)}` : "",
          ]
            .filter(Boolean)
            .join("\n\n");

  let endpoint = "/api/v1/chat/completions";
  let capabilityStatus: CatalogCapabilityStatus = "known";
  let inputReferencesMax: number | null = 0;
  let editMode: "true_mask" | "marked_image_instructions" | "none" = "none";
  let editModeNote: string | undefined;
  let effectiveRatio = node.ratio;
  let effectiveSeconds: number | null = mode === "video" ? node.seconds : null;
  let effectiveResolution: string | null = null;
  let summaryMessage = "";
  let effectiveVideoStrategy: "frames" | "references" | "prompt_only" | undefined;
  let normalizedPayload: Record<string, unknown> = {};

  // Cost tracking
  let promptPrepUsd: number | null = textPrepNeeded ? (textModel.endsWith(":free") || textModel.startsWith("mock/") ? 0 : null) : 0;
  let renderUsd: number | null = null;
  let unknownCostReason: string | undefined;

  if (mode === "image") {
    endpoint = "/api/v1/images";
    const entry = findImageModelEntry(rendererModel, catalog);
    const isKnownRecraftTextOnly = rendererModel.startsWith("recraft/recraft-v4.1-flash-v2");
    if (isKnownRecraftTextOnly) {
      capabilityStatus = "known";
      inputReferencesMax = 0;
    } else if (entry) {
      capabilityStatus = "known";
      inputReferencesMax = entry.supported_parameters?.input_references?.max ?? 0;
    } else {
      capabilityStatus = "unknown";
      inputReferencesMax = null;
    }

    const supportsTrueMask = Boolean(entry?.supported_parameters?.mask);
    if (node.markupMedia && node.markupBase) {
      editMode = supportsTrueMask ? "true_mask" : "marked_image_instructions";
      editModeNote = supportsTrueMask
        ? "True mask supported by selected model."
        : "Marked-up image + written edit instructions (not a binary alpha mask).";
    }

    if (entry?.supported_aspect_ratios?.length && !entry.supported_aspect_ratios.includes(node.ratio)) {
      effectiveRatio = entry.supported_aspect_ratios[0];
      conflicts.push({
        code: "ratio_adjusted",
        severity: "warning",
        message: `${rendererModel} does not list ${node.ratio}; Frameby will request ${effectiveRatio}.`,
        actions: [],
      });
    }

    // Order linked stills: Identity first, then others; prioritize required before preferred
    const orderedLinks = [...incomingLinks].sort((a, b) => {
      const pa = effectiveEdgePolicy(a.edge, mode) === "required" ? 0 : 1;
      const pb = effectiveEdgePolicy(b.edge, mode) === "required" ? 0 : 1;
      if (pa !== pb) return pa - pb;
      const ia = a.edge.role === "Identity" ? 0 : 1;
      const ib = b.edge.role === "Identity" ? 0 : 1;
      return ia - ib;
    });

    const maxRefs = inputReferencesMax ?? 0;
    const attachedUrls: { url: string; sourceNodeId: string; title: string; role: string; slot: string; assetVersion: string; selectedView?: string }[] = [];
    const suggestedRefModel = suggestReferenceCapableImageModel(rendererModel, catalog, mockMode);

    // Camera capture or markup base if model accepts visual references
    if (node.cameraCapture && maxRefs > 0) {
      attachedUrls.push({
        url: node.cameraCapture,
        sourceNodeId: node.id,
        title: node.title + " · Camera capture",
        role: "Camera",
        slot: "input_reference",
        assetVersion: computeMediaVersion(node.cameraCapture),
      });
    }
    if (node.markupBase && maxRefs > 0 && attachedUrls.length < maxRefs) {
      attachedUrls.push({
        url: node.markupBase,
        sourceNodeId: node.id,
        title: node.title + " · Base still",
        role: "Edit base",
        slot: "input_reference",
        assetVersion: computeMediaVersion(node.markupBase),
      });
    }

    for (const { edge, source } of orderedLinks) {
      const policy = effectiveEdgePolicy(edge, mode);
      const resolved = resolveNodeStill(source, true, edge.selectedView);
      const edgeKey = `${edge.from}:${edge.to}`;

      if (policy === "context") {
        items.push({
          sourceNodeId: source.id,
          sourceTitle: source.title,
          role: edge.role,
          policy,
          disposition: "text_only",
          slot: "text_brief",
          thumbnail: resolved.url,
          assetVersion: resolved.version,
          selectedView: resolved.selectedView,
          reason: `${edge.role} still is marked Context only — goes to the text model; renderer receives the written brief.`,
        });
        continue;
      }

      if (!resolved.url) {
        if (policy === "required") {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "blocked",
            slot: "input_reference",
            thumbnail: "",
            assetVersion: "",
            reason: `Required ${edge.role} link "${source.title}" has no still attached.`,
          });
          conflicts.push({
            code: "missing_required_still",
            severity: "error",
            message: `Required ${edge.role} reference "${source.title}" has no image yet.`,
            sourceNodeId: source.id,
            edgeKey,
            actions: [
              { kind: "attach_media", label: `Focus "${source.title}" to add image`, nodeId: source.id },
              { kind: "relax_policy", label: `Relax "${source.title}" to Preferred`, edgeKey, policy: "preferred" },
            ],
          });
        } else {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "omitted",
            slot: "text_brief",
            thumbnail: "",
            assetVersion: "",
            reason: `No image on "${source.title}"; only its text notes inform the prompt.`,
          });
        }
        continue;
      }

      if (capabilityStatus === "unknown") {
        if (policy === "required") {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "blocked",
            slot: "input_reference",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            selectedView: resolved.selectedView,
            reason: `Model "${rendererModel}" has unknown image-reference capability; cannot guarantee required ${edge.role} still reaches renderer.`,
          });
          conflicts.push({
            code: "unknown_model_capability_blocks_required",
            severity: "error",
            message: `Required ${edge.role} still "${source.title}" cannot be guaranteed because "${rendererModel}" is not in the capability catalog.`,
            sourceNodeId: source.id,
            edgeKey,
            actions: [
              { kind: "switch_model", label: `Switch to ${suggestedRefModel}`, modelId: suggestedRefModel },
              { kind: "relax_policy", label: `Relax "${source.title}" to Preferred`, edgeKey, policy: "preferred" },
            ],
          });
        } else {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "text_only",
            slot: "text_brief",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            selectedView: resolved.selectedView,
            reason: `Capabilities for "${rendererModel}" are unknown; ${edge.role} still goes to the text model and the image model receives the description.`,
          });
        }
        continue;
      }

      if (maxRefs <= 0) {
        if (policy === "required") {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "blocked",
            slot: "input_reference",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            selectedView: resolved.selectedView,
            reason: `${rendererModel} accepts 0 visual references, so required ${edge.role} still "${source.title}" cannot reach the image model.`,
          });
          conflicts.push({
            code: "required_ref_unsupported_by_text_only_model",
            severity: "error",
            message: `Cannot submit: "${source.title}" (${edge.role}) is required, but ${rendererModel} is text-only and accepts no input images.`,
            sourceNodeId: source.id,
            edgeKey,
            actions: [
              { kind: "switch_model", label: `Switch image model to ${suggestedRefModel}`, modelId: suggestedRefModel },
              { kind: "relax_policy", label: `Relax "${source.title}" to Preferred (text brief)`, edgeKey, policy: "preferred" },
            ],
          });
        } else {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "text_only",
            slot: "text_brief",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            selectedView: resolved.selectedView,
            reason: `${edge.role} still goes to the text model. The image model receives the description.`,
          });
        }
        continue;
      }

      if (attachedUrls.length < maxRefs) {
        attachedUrls.push({
          url: resolved.url,
          sourceNodeId: source.id,
          title: source.title,
          role: edge.role,
          slot: "input_reference",
          assetVersion: resolved.version,
          selectedView: resolved.selectedView,
        });
        items.push({
          sourceNodeId: source.id,
          sourceTitle: source.title,
          role: edge.role,
          policy,
          disposition: "attached",
          slot: "input_reference",
          thumbnail: resolved.url,
          assetVersion: resolved.version,
          selectedView: resolved.selectedView,
          reason: `Sent directly to ${rendererModel} as input_reference #${attachedUrls.length}.`,
        });
      } else if (policy === "required") {
        items.push({
          sourceNodeId: source.id,
          sourceTitle: source.title,
          role: edge.role,
          policy,
          disposition: "blocked",
          slot: "input_reference",
          thumbnail: resolved.url,
          assetVersion: resolved.version,
          selectedView: resolved.selectedView,
          reason: `Model limit of ${maxRefs} input_references exceeded; required ${edge.role} still "${source.title}" would be dropped.`,
        });
        conflicts.push({
          code: "max_input_references_exceeded",
          severity: "error",
          message: `Cannot submit: ${rendererModel} supports at most ${maxRefs} input_references, so required "${source.title}" (${edge.role}) cannot fit.`,
          sourceNodeId: source.id,
          edgeKey,
          actions: [
            { kind: "relax_policy", label: `Relax "${source.title}" to Preferred`, edgeKey, policy: "preferred" },
            { kind: "switch_model", label: "Switch to a higher-capacity model", modelId: "google/gemini-3-pro-image-preview" },
          ],
        });
      } else {
        items.push({
          sourceNodeId: source.id,
          sourceTitle: source.title,
          role: edge.role,
          policy,
          disposition: "omitted",
          slot: "text_brief",
          thumbnail: resolved.url,
          assetVersion: resolved.version,
          selectedView: resolved.selectedView,
          reason: `Omitted from renderer (exceeds ${maxRefs} input_references cap); described via text model.`,
        });
      }
    }

    if (node.markupMedia && maxRefs > 0 && attachedUrls.length < maxRefs) {
      attachedUrls.push({
        url: node.markupMedia,
        sourceNodeId: node.id,
        title: node.title + " · Revision markup",
        role: "Markup",
        slot: "markup_overlay",
        assetVersion: computeMediaVersion(node.markupMedia),
      });
    }

    if (node.imageEdits && ownStill.url && !attachedUrls.some((item) => item.url === ownStill.url)) {
      const attach = attachedUrls.length < maxRefs;
      if (attach) attachedUrls.push({
        url: ownStill.url, sourceNodeId: node.id, title: node.title, role: "Edited still",
        slot: "input_reference", assetVersion: ownStill.version,
      });
      items.push({
        sourceNodeId: node.id, sourceTitle: node.title, role: "Edited still", policy: "preferred",
        disposition: attach ? "attached" : "text_only", slot: attach ? "input_reference" : "text_brief",
        thumbnail: ownStill.url, assetVersion: ownStill.version,
        reason: attach ? "The edited still is sent to the image model." : "The edited still is available to the text/vision model.",
      });
    }

    const firstTextOnly = items.find((item) => item.disposition === "text_only");
    const attachedCount = items.filter((item) => item.disposition === "attached").length;
    if (conflicts.some((c) => c.severity === "error")) {
      summaryMessage = conflicts.find((c) => c.severity === "error")!.message;
    } else if (attachedCount > 0) {
      summaryMessage = `${attachedCount} visual reference${attachedCount === 1 ? "" : "s"} attached directly to ${rendererModel}.`;
    } else if (firstTextOnly) {
      summaryMessage = `${firstTextOnly.role} still goes to the text model. The image model receives the description.`;
    } else if (capabilityStatus === "unknown") {
      summaryMessage = `Model "${rendererModel}" capability metadata is unknown; submitting written prompt.`;
    } else {
      summaryMessage = `Text-only image render via ${rendererModel}.`;
    }

    // Pricing
    const perImage = parsePrice(entry?.pricing?.image ?? entry?.pricing?.request);
    if (perImage !== null) {
      renderUsd = perImage;
    } else if (rendererModel.endsWith(":free")) {
      renderUsd = 0;
    } else {
      renderUsd = null;
      unknownCostReason = `Pricing not reported for ${rendererModel}`;
    }

    normalizedPayload = {
      model: rendererModel,
      prompt: directPromptPreview,
      n: 1,
      aspect_ratio: effectiveRatio,
      ...(seed !== undefined && seed !== null && entry?.supported_parameters?.seed ? { seed } : {}),
      ...(attachedUrls.length
        ? {
            input_references: attachedUrls.map((att) => ({
              type: "image_url",
              image_url: { url: att.url },
              _frameby: {
                sourceNodeId: att.sourceNodeId,
                title: att.title,
                role: att.role,
                slot: att.slot,
                assetVersion: att.assetVersion,
                selectedView: att.selectedView,
              },
            })),
          }
        : {}),
    };
  } else if (mode === "video") {
    endpoint = "/api/v1/videos";
    const videoMode = node.videoMode || videoModes[0];
    const entry = findVideoModelEntry(rendererModel, catalog);
    if (!rendererModel) {
      capabilityStatus = "unknown";
      inputReferencesMax = null;
      conflicts.push({
        code: "missing_video_model",
        severity: "error",
        message: "No video model is configured. Select a video model in Settings before generating.",
        actions: mockMode ? [{ kind: "switch_model", label: `Use ${MOCK_VIDEO_FRAMES_MODEL}`, modelId: MOCK_VIDEO_FRAMES_MODEL }] : [],
      });
    } else if (entry) {
      capabilityStatus = "known";
      inputReferencesMax = entry.supported_parameters?.input_references?.max ?? 4;
    } else {
      capabilityStatus = "unknown";
      inputReferencesMax = null;
    }

    // Output settings resolution
    if (entry?.supported_aspect_ratios?.length && !entry.supported_aspect_ratios.includes(node.ratio)) {
      effectiveRatio = entry.supported_aspect_ratios[0];
      conflicts.push({
        code: "video_ratio_adjusted",
        severity: "warning",
        message: `${rendererModel} supports ${entry.supported_aspect_ratios.join(", ")}; Frameby will omit or adjust ${node.ratio} → ${effectiveRatio}.`,
        actions: [],
      });
    }
    if (entry?.supported_durations?.length) {
      const nearest = entry.supported_durations
        .filter((d) => d > 0)
        .reduce<number | undefined>(
          (best, value) => (best === undefined || Math.abs(value - node.seconds) < Math.abs(best - node.seconds) ? value : best),
          undefined,
        );
      if (nearest !== undefined) effectiveSeconds = nearest;
    }
    if (entry?.supported_resolutions?.length) {
      effectiveResolution = entry.supported_resolutions[0];
    }

    // Predictable Automatic mode & explicit slot precedence
    const explicitFirst = incomingLinks.filter((l) => l.edge.role === "First frame");
    const inferredPrev = incomingLinks.filter((l) => l.edge.role === "Previous shot");
    const explicitLast = incomingLinks.filter((l) => l.edge.role === "Last frame");
    const inferredNext = incomingLinks.filter((l) => l.edge.role === "Next shot");
    const continuityLinks = incomingLinks.filter((l) => l.edge.role === "Continuity");
    const allStillLinks = incomingLinks.filter((l) => Boolean(resolveNodeStill(l.source, true, l.edge.selectedView).url));

    const firstCandidates = explicitFirst.length ? explicitFirst : inferredPrev;
    const lastCandidates = explicitLast.length ? explicitLast : inferredNext;
    const hasAnchors = firstCandidates.length > 0 || lastCandidates.length > 0;

    if (videoMode === "Prompt only") {
      effectiveVideoStrategy = "prompt_only";
    } else if (
      videoMode === "Start / end frames" ||
      (videoMode === "Automatic" && (hasAnchors || (allStillLinks.length === 1 && continuityLinks.length === 1)))
    ) {
      effectiveVideoStrategy = "frames";
    } else if (videoMode === "Visual references" || (videoMode === "Automatic" && allStillLinks.length > 0)) {
      effectiveVideoStrategy = "references";
    } else {
      effectiveVideoStrategy = "prompt_only";
    }

    const frameImagesPayload: {
      type: "image_url";
      image_url: { url: string };
      frame_type: "first_frame" | "last_frame";
      _frameby: { sourceNodeId: string; title: string; role: string; assetVersion: string; inferred: boolean; selectedView?: string };
    }[] = [];
    const refImagesPayload: {
      type: "image_url";
      image_url: { url: string };
      _frameby: { sourceNodeId: string; title: string; role: string; assetVersion: string; selectedView?: string };
    }[] = [];

    if (effectiveVideoStrategy === "prompt_only") {
      for (const { edge, source } of incomingLinks) {
        const policy = effectiveEdgePolicy(edge, mode, "prompt_only");
        const resolved = resolveNodeStill(source, true, edge.selectedView);
        const edgeKey = `${edge.from}:${edge.to}`;
        if (policy === "required" && resolved.url) {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "blocked",
            slot: "text_brief",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            reason: `Video inputs is set to Prompt only, so required ${edge.role} still "${source.title}" cannot be sent.`,
          });
          conflicts.push({
            code: "prompt_only_blocks_required_ref",
            severity: "error",
            message: `Cannot submit: "${source.title}" (${edge.role}) is required, but Video inputs is "Prompt only".`,
            sourceNodeId: source.id,
            edgeKey,
            actions: [
              { kind: "change_video_mode", label: "Switch Video inputs to Visual references", videoMode: "Visual references" },
              { kind: "relax_policy", label: `Relax "${source.title}" to Preferred`, edgeKey, policy: "preferred" },
            ],
          });
        } else {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "text_only",
            slot: "text_brief",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            reason: `${edge.role} still informs the video text prompt only.`,
          });
        }
      }
      summaryMessage = "Prompt-only video render — no reference images sent to video renderer.";
    } else if (effectiveVideoStrategy === "frames") {
      // Check ambiguity: multiple links competing for First frame or Last frame
      if (firstCandidates.length > 1) {
        conflicts.push({
          code: "ambiguous_first_frame",
          severity: "error",
          message: `Multiple links compete for First frame (${firstCandidates.map((c) => c.source.title).join(", ")}). Keep one First frame link or change extra link roles.`,
          actions: [
            { kind: "change_video_mode", label: "Switch to Visual references mode", videoMode: "Visual references" },
          ],
        });
      }
      if (lastCandidates.length > 1) {
        conflicts.push({
          code: "ambiguous_last_frame",
          severity: "error",
          message: `Multiple links compete for Last frame (${lastCandidates.map((c) => c.source.title).join(", ")}). Keep one Last frame link or change extra link roles.`,
          actions: [
            { kind: "change_video_mode", label: "Switch to Visual references mode", videoMode: "Visual references" },
          ],
        });
      }

      const inferredFirst = !firstCandidates.length && !lastCandidates.length && continuityLinks.length === 1 ? continuityLinks[0] : undefined;
      const chosenFirst = firstCandidates[0] || inferredFirst;
      const chosenLast = lastCandidates[0];
      const usedFrameIds = new Set<string>();

      const handleSlot = (
        slot: "first_frame" | "last_frame",
        candidate: { edge: StoryEdge; source: StoryNode } | undefined,
        inferred: boolean,
      ) => {
        if (!candidate) return;
        const { edge, source } = candidate;
        usedFrameIds.add(source.id);
        const policy = effectiveEdgePolicy(edge, mode, "frames");
        const resolved = resolveNodeStill(source, true, edge.selectedView);
        const edgeKey = `${edge.from}:${edge.to}`;
        const slotLabel = slot === "first_frame" ? "First frame" : "Last frame";

        if (!resolved.url) {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "blocked",
            slot,
            thumbnail: "",
            assetVersion: "",
            inferred,
            reason: `Attach or generate a still for "${source.title}" before rendering ${slotLabel}.`,
          });
          conflicts.push({
            code: "missing_frame_still",
            severity: "error",
            message: `${slotLabel} "${source.title}" has no still image yet.`,
            sourceNodeId: source.id,
            edgeKey,
            actions: [{ kind: "attach_media", label: `Focus "${source.title}"`, nodeId: source.id }],
          });
          return;
        }

        if (entry && !entry.supported_frame_images?.includes(slot)) {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "blocked",
            slot,
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            inferred,
            reason: `${rendererModel} does not support ${slotLabel.toLowerCase()}.`,
          });
          conflicts.push({
            code: "unsupported_video_frame_slot",
            severity: "error",
            message: `${rendererModel} does not support ${slotLabel.toLowerCase()}. Switch model or change Video inputs.`,
            sourceNodeId: source.id,
            edgeKey,
            actions: [
              { kind: "change_video_mode", label: "Switch to Visual references", videoMode: "Visual references" },
              ...(mockMode ? [{ kind: "switch_model" as const, label: `Switch to ${MOCK_VIDEO_FRAMES_MODEL}`, modelId: MOCK_VIDEO_FRAMES_MODEL }] : []),
            ],
          });
          return;
        }

        frameImagesPayload.push({
          type: "image_url",
          image_url: { url: resolved.url },
          frame_type: slot,
          _frameby: {
            sourceNodeId: source.id,
            title: source.title,
            role: edge.role,
            assetVersion: resolved.version,
            inferred,
            selectedView: resolved.selectedView,
          },
        });
        items.push({
          sourceNodeId: source.id,
          sourceTitle: source.title,
          role: edge.role,
          policy,
          disposition: "attached",
          slot,
          thumbnail: resolved.url,
          assetVersion: resolved.version,
          selectedView: resolved.selectedView,
          inferred,
          reason: inferred
            ? `Inferred ${slotLabel.toLowerCase()} from ${edge.role} link · ${source.title}.`
            : `Sent to ${rendererModel} as ${slotLabel.toLowerCase()} (${edge.role}).`,
        });
      };

      handleSlot("first_frame", chosenFirst, Boolean(inferredFirst || (chosenFirst && chosenFirst.edge.role === "Previous shot")));
      handleSlot("last_frame", chosenLast, Boolean(chosenLast && chosenLast.edge.role === "Next shot"));

      if (!chosenFirst && !chosenLast && videoMode === "Start / end frames") {
        conflicts.push({
          code: "no_frame_anchors",
          severity: "error",
          message: "Connect a still with the First frame or Last frame role for Start / end frames mode.",
          actions: [{ kind: "change_video_mode", label: "Switch Video inputs to Automatic", videoMode: "Automatic" }],
        });
      }

      // Check remaining non-frame links
      const canCombine = Boolean(entry?.supported_parameters?.combine_frames_and_references);
      for (const { edge, source } of incomingLinks) {
        if (usedFrameIds.has(source.id)) continue;
        const policy = effectiveEdgePolicy(edge, mode, "frames");
        const resolved = resolveNodeStill(source, true, edge.selectedView);
        const edgeKey = `${edge.from}:${edge.to}`;
        if (canCombine && policy !== "context" && resolved.url && refImagesPayload.length < (inputReferencesMax ?? 0)) {
          refImagesPayload.push({
            type: "image_url",
            image_url: { url: resolved.url },
            _frameby: { sourceNodeId: source.id, title: source.title, role: edge.role, assetVersion: resolved.version, selectedView: resolved.selectedView },
          });
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "attached",
            slot: "input_reference",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            selectedView: resolved.selectedView,
            reason: `Combined as visual reference alongside start/end frames.`,
          });
        } else if (policy === "required" && resolved.url) {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "blocked",
            slot: "input_reference",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            reason: `${rendererModel} cannot combine start/end frames with general visual references; required "${source.title}" (${edge.role}) cannot be sent.`,
          });
          conflicts.push({
            code: "video_frames_and_refs_conflict",
            severity: "error",
            message: `${rendererModel} cannot combine Start/End frames with required ${edge.role} reference "${source.title}".`,
            sourceNodeId: source.id,
            edgeKey,
            actions: [
              { kind: "relax_policy", label: `Relax "${source.title}" to Preferred`, edgeKey, policy: "preferred" },
              { kind: "change_video_mode", label: "Switch Video inputs to Visual references", videoMode: "Visual references" },
            ],
          });
        } else {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "text_only",
            slot: "text_brief",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            reason: `${edge.role} still goes to the text model while frame slots anchor the video renderer.`,
          });
        }
      }

      summaryMessage = frameImagesPayload.length
        ? `Frame-anchored video (${frameImagesPayload.map((f) => f.frame_type.replace("_", " ")).join(" + ")}).`
        : "Start / end frame video requires a First frame or Last frame link.";
    } else {
      // Visual references video mode
      const maxRefs = inputReferencesMax ?? 4;
      for (const { edge, source } of incomingLinks) {
        const policy = effectiveEdgePolicy(edge, mode, "references");
        const resolved = resolveNodeStill(source, true, edge.selectedView);
        const edgeKey = `${edge.from}:${edge.to}`;
        if (policy === "context") {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "text_only",
            slot: "text_brief",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            reason: `Context-only link informs the motion brief.`,
          });
          continue;
        }
        if (!resolved.url) {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: policy === "required" ? "blocked" : "omitted",
            slot: "input_reference",
            thumbnail: "",
            assetVersion: "",
            reason: `No still available on "${source.title}".`,
          });
          if (policy === "required") {
            conflicts.push({
              code: "missing_required_still",
              severity: "error",
              message: `Required ${edge.role} reference "${source.title}" has no still image.`,
              sourceNodeId: source.id,
              edgeKey,
              actions: [{ kind: "relax_policy", label: `Relax "${source.title}" to Preferred`, edgeKey, policy: "preferred" }],
            });
          }
          continue;
        }
        if (refImagesPayload.length < maxRefs) {
          refImagesPayload.push({
            type: "image_url",
            image_url: { url: resolved.url },
            _frameby: { sourceNodeId: source.id, title: source.title, role: edge.role, assetVersion: resolved.version, selectedView: resolved.selectedView },
          });
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: "attached",
            slot: "input_reference",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            selectedView: resolved.selectedView,
            reason: `Sent to ${rendererModel} as visual reference #${refImagesPayload.length}.`,
          });
        } else {
          items.push({
            sourceNodeId: source.id,
            sourceTitle: source.title,
            role: edge.role,
            policy,
            disposition: policy === "required" ? "blocked" : "omitted",
            slot: "text_brief",
            thumbnail: resolved.url,
            assetVersion: resolved.version,
            reason: `Exceeds ${maxRefs} video input_references cap.`,
          });
          if (policy === "required") {
            conflicts.push({
              code: "max_video_refs_exceeded",
              severity: "error",
              message: `Required "${source.title}" exceeds ${rendererModel}'s limit of ${maxRefs} visual references.`,
              sourceNodeId: source.id,
              edgeKey,
              actions: [{ kind: "relax_policy", label: `Relax "${source.title}" to Preferred`, edgeKey, policy: "preferred" }],
            });
          }
        }
      }
      if (!refImagesPayload.length && videoMode === "Visual references") {
        conflicts.push({
          code: "no_video_references",
          severity: "error",
          message: "Connect at least one node with an image for Visual references mode.",
          actions: [{ kind: "change_video_mode", label: "Switch to Prompt only", videoMode: "Prompt only" }],
        });
      }
      summaryMessage = `${refImagesPayload.length} visual reference${refImagesPayload.length === 1 ? "" : "s"} sent to ${rendererModel || "video model"}.`;
    }

    // Video pricing
    const perSecond = parsePrice(entry?.pricing?.per_second);
    const flatVideo = parsePrice(entry?.pricing?.video ?? entry?.pricing?.request);
    if (perSecond !== null && effectiveSeconds) {
      renderUsd = Number((perSecond * effectiveSeconds).toFixed(4));
    } else if (flatVideo !== null) {
      renderUsd = flatVideo;
    } else if (rendererModel.endsWith(":free")) {
      renderUsd = 0;
    } else {
      renderUsd = null;
      unknownCostReason = rendererModel ? `Pricing not reported for ${rendererModel}` : "No video model selected";
    }

    normalizedPayload = {
      model: rendererModel,
      prompt: directPromptPreview,
      ...(entry?.supported_aspect_ratios?.includes(effectiveRatio) || !entry ? { aspect_ratio: effectiveRatio } : {}),
      ...(effectiveSeconds ? { duration: effectiveSeconds } : {}),
      ...(seed !== undefined && seed !== null && entry?.supported_parameters?.seed ? { seed } : {}),
      ...(frameImagesPayload.length ? { frame_images: frameImagesPayload } : {}),
      ...(refImagesPayload.length ? { input_references: refImagesPayload } : {}),
    };
  } else if (mode === "speech") {
    endpoint = "/api/v1/audio/speech";
    capabilityStatus = rendererModel ? "known" : "unknown";
    inputReferencesMax = 0;
    const script = (node.speechText || "").trim();
    const voice = (node.speechVoice || "nadine").trim();
    if (!script) {
      conflicts.push({
        code: "missing_speech_text",
        severity: "error",
        message: "Enter voiceover script text before generating speech.",
        actions: [],
      });
    }
    if (!rendererModel) {
      conflicts.push({
        code: "missing_speech_model",
        severity: "error",
        message: "Set a speech model in Settings before generating speech.",
        actions: mockMode ? [{ kind: "switch_model", label: `Use ${MOCK_SPEECH_MODEL}`, modelId: MOCK_SPEECH_MODEL }] : [],
      });
    }
    summaryMessage = `Exact script (${script.length} chars) sent to ${rendererModel || "speech model"} with voice "${voice}".`;
    renderUsd = rendererModel.endsWith(":free") || rendererModel.startsWith("mock/") ? 0 : null;
    if (renderUsd === null) unknownCostReason = `Pricing not reported for ${rendererModel || "speech model"}`;
    normalizedPayload = {
      model: rendererModel,
      input: script,
      voice,
      response_format: "mp3",
    };
  } else {
    // html, html-motion, sketch, logo, refine -> text/vision model directly
    endpoint = "/api/v1/chat/completions";
    capabilityStatus = textModel ? "known" : "unknown";
    inputReferencesMax = 8;
    for (const { edge, source } of incomingLinks) {
      const policy = effectiveEdgePolicy(edge, mode);
      const resolved = resolveNodeStill(source, true, edge.selectedView);
      items.push({
        sourceNodeId: source.id,
        sourceTitle: source.title,
        role: edge.role,
        policy,
        disposition: resolved.url ? "attached" : "text_only",
        slot: mode === "html-motion" ? "html_token" : "text_brief",
        thumbnail: resolved.url,
        assetVersion: resolved.version,
        selectedView: resolved.selectedView,
        reason: resolved.url
          ? `Sent to vision/text model (${textModel}) for ${mode}.`
          : `Text notes sent to ${textModel}.`,
      });
    }
    renderUsd = textModel.endsWith(":free") || textModel.startsWith("mock/") ? 0 : null;
    promptPrepUsd = 0;
    if (renderUsd === null) unknownCostReason = `Token cost depends on output length for ${textModel}`;
    summaryMessage = `${mode === "html-motion" ? "HTML motion clip" : mode} generated directly by ${textModel}.`;
    normalizedPayload = {
      model: textModel,
      mode,
      aspect_ratio: node.ratio,
      seconds: node.seconds,
      prompt: node.prompt,
      ...(seed !== undefined && seed !== null ? { seed } : {}),
    };
  }

  // Speech duration overrun check (applies whenever shot has audioDuration)
  let speechDurationOverrun: RenderPlan["output"]["speechDurationOverrun"] = null;
  if (typeof node.audioDuration === "number" && Number.isFinite(node.audioDuration) && node.audioDuration > node.seconds + 0.05) {
    const overrunSeconds = Number((node.audioDuration - node.seconds).toFixed(2));
    speechDurationOverrun = {
      audioSeconds: Number(node.audioDuration.toFixed(2)),
      shotSeconds: node.seconds,
      overrunSeconds,
    };
    conflicts.push({
      code: "speech_duration_overrun",
      severity: "warning",
      message: `Voiceover audio (${speechDurationOverrun.audioSeconds}s) exceeds shot duration (${node.seconds}s) by ${overrunSeconds}s.`,
      actions: [],
    });
  }

  // HTML bindings check
  const htmlBindings =
    node.format === "html" || mode === "html" || mode === "html-motion"
      ? resolveHtmlBindings(project, node)
      : null;
  if (htmlBindings && !htmlBindings.valid) {
    conflicts.push({
      code: "html_unresolved_tokens",
      severity: "warning",
      message: `HTML references unresolved asset token(s): ${htmlBindings.missing.join(", ")}.`,
      actions: [],
    });
  }

  // Cost summary
  const totalUsd =
    promptPrepUsd !== null && renderUsd !== null
      ? Number((promptPrepUsd + renderUsd).toFixed(4))
      : null;

  const formatUsd = (val: number | null) =>
    val === null ? "Unknown" : val === 0 ? "$0.00 (free)" : `~$${val.toFixed(4)}`;

  const cost: RenderCostEstimate = {
    promptPrepUsd,
    renderUsd,
    totalUsd,
    currency: "USD",
    ...(unknownCostReason ? { unknownReason: unknownCostReason } : {}),
    label: `Prep: ${formatUsd(promptPrepUsd)} · Render: ${formatUsd(renderUsd)}${totalUsd !== null ? ` · Est. total: ${formatUsd(totalUsd)}` : " · Total: Unknown"}`,
  };

  const blocked = conflicts.some((c) => c.severity === "error");

  return {
    planVersion: 1,
    shotRevision,
    projectId: project.id,
    nodeId: node.id,
    nodeTitle: node.title,
    mode,
    models: {
      text: textModel,
      renderer: rendererModel,
      decider: models.decider || "",
    },
    textModelInputs: {
      needed: textPrepNeeded,
      reason: textPrepReason,
      model: textModel,
      stills: textStills,
      markups: Boolean(node.markupMedia && node.markupBase),
      plotIncluded: Boolean(plotText),
      skillsCount: effectiveSkills.length,
      promptPreview: directPromptPreview,
    },
    rendererInputs: {
      model: rendererModel,
      endpoint,
      capabilityStatus,
      inputReferencesMax,
      editMode,
      ...(editModeNote ? { editModeNote } : {}),
      ...(mode === "video" ? { videoMode: node.videoMode || videoModes[0], effectiveVideoStrategy } : {}),
      items,
      summaryMessage,
    },
    output: {
      requestedRatio: node.ratio,
      effectiveRatio,
      ratioChanged: effectiveRatio !== node.ratio,
      requestedSeconds: node.seconds,
      effectiveSeconds,
      durationChanged: effectiveSeconds !== null && Math.abs(effectiveSeconds - node.seconds) > 0.01,
      requestedResolution: null,
      effectiveResolution,
      speechDurationOverrun,
      htmlBindings,
    },
    cost,
    conflicts,
    blocked,
    preparedPrompt,
    normalizedPayload,
    assetVersions,
    staleReferences,
  };
}

export function buildBatchCostSummary(plans: RenderPlan[], budgetUsd?: number | null): {
  count: number;
  knownTotalUsd: number;
  hasUnknownCosts: boolean;
  exceedsBudget: boolean;
  budgetUsd: number | null;
  label: string;
} {
  let knownTotalUsd = 0;
  let hasUnknownCosts = false;
  for (const plan of plans) {
    if (plan.cost.totalUsd === null) hasUnknownCosts = true;
    else knownTotalUsd += plan.cost.totalUsd;
  }
  knownTotalUsd = Number(knownTotalUsd.toFixed(4));
  const cleanBudget = typeof budgetUsd === "number" && Number.isFinite(budgetUsd) && budgetUsd >= 0 ? budgetUsd : null;
  const exceedsBudget = cleanBudget !== null && knownTotalUsd > cleanBudget + 1e-9;
  const label = `${plans.length} runs · Est. $${knownTotalUsd.toFixed(4)}${hasUnknownCosts ? " (+ unknown)" : ""}${cleanBudget !== null ? ` / Budget $${cleanBudget.toFixed(2)}` : ""}`;
  return { count: plans.length, knownTotalUsd, hasUnknownCosts, exceedsBudget, budgetUsd: cleanBudget, label };
}

export function describeReferenceGuidance(role: string): string {
  return referenceSkills[role] || referenceSkills.Reference;
}
