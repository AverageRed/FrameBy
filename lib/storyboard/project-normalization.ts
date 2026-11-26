import { describeImageEdits, normalizeImageEdits } from "./image-edits";
import { safeAudio } from "./audio";
import { cameraMoves, cameras, edgeRoles, formats, htmlModes, kinds, normalizeCustomSkills, ratios, referenceRoles, transitionKinds, validShotSkills, videoModes } from "./guidance";
import { ensureProjectGroups, groupAccents, upgradeLegacyKeyframes } from "./keyframe-groups";
import { computeMediaVersion, isValidEdgePolicy } from "./render-planner";
import { makeID, makeNode } from "./sample";
import type {
  AssetView, HtmlView, KeyframeGroup, LayerBlendMode, MarkType, MusicTrack, NodeFormat, NodeKind, NodeLayer, NodeMark, PlotBoard, Point2D,
  RenderStats, ReviewFlag, Scene3D, SceneObject, SceneObjectShape, ShotTransition, SketchStroke, StrokeKind, StoryEdge, StoryNode, StoryProject, TransitionKind,
} from "./types";

const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));

export function validMusicTrack(raw: unknown): MusicTrack | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as Partial<MusicTrack>;
  if (!safeAudio(candidate.media)) return null;
  return {
    title: String(candidate.title || "Background music").slice(0, 90),
    media: candidate.media,
    volume: bounded(candidate.volume, 0.35, 0, 1),
    duckVolume: bounded(candidate.duckVolume, 0.12, 0, 1),
    ...(candidate.offset != null && Number.isFinite(Number(candidate.offset)) ? { offset: clamp(Number(candidate.offset), 0, 3600) } : {}),
  };
}

export function validBeatMarkers(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<number>();
  for (const item of value.slice(0, 200)) {
    const n = Number(item);
    if (Number.isFinite(n) && n >= 0 && n <= 3600) unique.add(Number(n.toFixed(2)));
  }
  return [...unique].sort((a, b) => a - b);
}

export function validTransition(value: unknown): ShotTransition | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Partial<ShotTransition>;
  const kind = transitionKinds.includes(raw.kind as TransitionKind) ? (raw.kind as TransitionKind) : "cut";
  if (kind === "cut") return { kind: "cut", duration: 0 };
  return { kind, duration: bounded(raw.duration, 0.4, 0.1, 2) };
}

export const normalizePlot = (plot?: Partial<PlotBoard> | null): PlotBoard => ({
  background: String(plot?.background || "").slice(0, 4000),
  theme: String(plot?.theme || "").slice(0, 2000),
  motifs: String(plot?.motifs || "").slice(0, 2000),
});

export const safeMedia = (url: unknown): url is string =>
  typeof url === "string" &&
  (/^data:(?:image\/(?:png|jpeg|webp|gif|avif|svg\+xml)|video\/(?:mp4|webm|ogg|quicktime|x-m4v));(?:base64,|charset=utf-8,)/i.test(url) ||
    /^https:\/\//i.test(url) ||
    /^\/api\/media\/asset_[a-f0-9]+$/i.test(url) ||
    /^\/storyboard\/[\w./-]+$/i.test(url));
export function bounded(value: unknown, fallback: number, min: number, max: number): number {
  const num = Number(value);
  return value !== null && value !== "" && Number.isFinite(num) ? clamp(num, min, max) : fallback;
}
export function validScene(scene: unknown): Scene3D | null {
  if (!scene || typeof scene !== "object") return null;
  const candidate = scene as { camera?: Record<string, unknown>; objects?: unknown[] };
  if (!Array.isArray(candidate.objects)) return null;
  const camera = candidate.camera || {};
  const objects: SceneObject[] = candidate.objects
    .slice(0, 20)
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item, i) => ({
      label: String(item.label || "Object " + (i + 1)).slice(0, 55),
      shape: (["box", "person", "sphere"].includes(String(item.shape)) ? item.shape : "box") as SceneObjectShape,
      x: bounded(item.x, 0, -12, 12),
      y: bounded(item.y, 0, 0, 8),
      z: bounded(item.z, 0, -12, 12),
      w: bounded(item.w, 1, 0.2, 10),
      h: bounded(item.h, 1, 0.2, 10),
      d: bounded(item.d, 1, 0.2, 10),
      color: typeof item.color === "string" && /^#[a-f\d]{6}$/i.test(item.color) ? item.color : "#a49acb",
      ...(item.pose && typeof item.pose === "object"
        ? {
            pose: {
              rotY: bounded((item.pose as Record<string, unknown>).rotY, 0, -180, 180),
              armL: bounded((item.pose as Record<string, unknown>).armL, 0, -150, 150),
              armR: bounded((item.pose as Record<string, unknown>).armR, 0, -150, 150),
              legSpread: bounded((item.pose as Record<string, unknown>).legSpread, 12, 0, 60),
              lean: bounded((item.pose as Record<string, unknown>).lean, 0, -45, 45),
            },
          }
        : {}),
    }));
  return {
    camera: {
      yaw: bounded(camera.yaw, 0, -180, 180),
      pitch: bounded(camera.pitch, 12, -15, 75),
      distance: bounded(camera.distance, 10, 4, 26),
      fov: bounded(camera.fov, 45, 20, 80),
      ...(camera.lensMm != null ? { lensMm: bounded(camera.lensMm, 50, 16, 135) } : {}),
      ...(camera.targetX != null ? { targetX: bounded(camera.targetX, 0, -12, 12) } : {}),
      ...(camera.targetY != null ? { targetY: bounded(camera.targetY, 1.1, -4, 8) } : {}),
      ...(camera.targetZ != null ? { targetZ: bounded(camera.targetZ, 0, -12, 12) } : {}),
    },
    objects,
  };
}

export const stillURL = (url: unknown): string =>
  safeMedia(url) && (/^https:|^data:image\/|^\/api\/media\/|^\/storyboard\//i.test(url)) ? url : "";

const validID = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(id);
export function normalizeProject(rawInput: unknown, { preserveIds = false }: { preserveIds?: boolean } = {}): StoryProject {
  const input = rawInput as (Partial<StoryProject> & { id?: string }) | null;
  if (!input || typeof input.name !== "string" || !Array.isArray(input.nodes) || !Array.isArray(input.sequence) || !Array.isArray(input.edges) || input.nodes.length > 1000) {
    throw new Error("Choose a valid Frameby project backup.");
  }
  if ((preserveIds && !validID(input.id)) || input.nodes.some((node) => !validID(node?.id))) {
    throw new Error("Invalid backup IDs.");
  }
  const customSkills = normalizeCustomSkills(input.customSkills);
  const groupIdMap = new Map<string, string>();
  const seenGroups = new Set<string>();
  const groups: KeyframeGroup[] = Array.isArray(input.groups) ? input.groups.slice(0, 40).flatMap((group) => {
    if (!group || typeof group !== "object" || !validID(group.id)) return [];
    const id = preserveIds ? group.id : makeID();
    if (seenGroups.has(id)) return [];
    seenGroups.add(id);
    groupIdMap.set(group.id, id);
    return [{
      id,
      name: String(group.name || "Keyframe group").slice(0, 60),
      accent: /^#[\da-f]{6}$/i.test(group.accent) ? group.accent : groupAccents[0],
      x: clamp(Number(group.x) || 0, -100000, 100000),
      y: clamp(Number(group.y) || 0, -100000, 100000),
      ...(group.musicTrack ? { musicTrack: validMusicTrack(group.musicTrack) } : {}),
      ...(Array.isArray(group.beatMarkers) ? { beatMarkers: validBeatMarkers(group.beatMarkers) } : {}),
      ...(group.sharedScene3D ? { sharedScene3D: validScene(group.sharedScene3D) } : {}),
    }];
  }) : [];
  const idMap = new Map<string, string>(input.nodes.map((n) => [n.id, preserveIds ? n.id : makeID()]));
  if (idMap.size !== input.nodes.length || idMap.has(undefined as unknown as string)) throw new Error("Backup has invalid node IDs.");
  const sourceNodes = input.nodes.map((node) => ({ ...node }));
  upgradeLegacyKeyframes(sourceNodes, input.sequence, new Set(groupIdMap.keys()));
  const nodes: StoryNode[] = sourceNodes.map((n) => {
    const strokes: SketchStroke[] | null = Array.isArray(n.strokes)
      ? n.strokes
          .filter((stroke) => Array.isArray(stroke?.points) && stroke.points.length && stroke.points.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(Number.isFinite)))
          .map((stroke) => ({
            kind: (["freehand", "line", "rect", "arrow"].includes(stroke.kind) ? stroke.kind : "freehand") as StrokeKind,
            points: stroke.points,
            color: /^#[\da-f]{6}$/i.test(stroke.color) ? stroke.color : "#302942",
            size: clamp(Number(stroke.size) || 5, 1, 30),
          }))
      : null;
    const views: AssetView[] = Array.isArray(n.assetViews)
      ? n.assetViews.slice(0, 24).filter((v) => v && stillURL(v.media)).map((v) => ({ label: String(v.label || "Original").slice(0, 70), media: v.media }))
      : [];
    const imageEdits = normalizeImageEdits(n.imageEdits);
    const approvedImageEdits = normalizeImageEdits(n.approvedImageEdits);
    return makeNode({
      id: idMap.get(n.id),
      title: n.removed === true ? "Removed image" : String(n.title || "Untitled frame").slice(0, 90),
      ...(n.removed === true ? { removed: true } : {}),
      ...(n.keyframeLinksSeeded === true ? { keyframeLinksSeeded: true } : {}),
      kind: (Object.hasOwn(kinds, n.kind) ? n.kind : "reference") as NodeKind,
      format: (Object.hasOwn(formats, n.format) ? n.format : "image") as NodeFormat,
      groupId: n.groupId ? groupIdMap.get(n.groupId) : undefined,
      x: clamp(Number(n.x) || 0, -100000, 100000),
      y: clamp(Number(n.y) || 0, -100000, 100000),
      skills: validShotSkills(n.skills, customSkills),
      prompt: typeof n.prompt === "string" ? n.prompt : "",
      camera: cameras.includes(n.camera) ? n.camera : cameras[0],
      cameraMove: typeof n.cameraMove === "string" && cameraMoves.includes(n.cameraMove) ? n.cameraMove : undefined,
      transition: validTransition(n.transition),
      ratio: ratios.includes(n.ratio) ? n.ratio : "16:9",
      seconds: clamp(Number(n.seconds) || 2, 0.25, 30),
      media: safeMedia(n.media) ? n.media : "",
      html: typeof n.html === "string" ? n.html : "",
      htmlFrameIds: Array.isArray(n.htmlFrameIds) ? n.htmlFrameIds.map((id) => idMap.get(id) ?? "") : undefined,
      referenceRole: n.referenceRole && referenceRoles.includes(n.referenceRole) ? n.referenceRole : "Reference",
      ...(n.starred === true ? { starred: true } : {}),
      ...(n.starRole && referenceRoles.includes(n.starRole) ? { starRole: n.starRole } : {}),
      ...(isValidEdgePolicy(n.starPolicy) ? { starPolicy: n.starPolicy } : {}),
      approvedMedia: stillURL(n.approvedMedia),
      approvedImageEdits: stillURL(n.approvedMedia) && describeImageEdits(approvedImageEdits) ? approvedImageEdits : undefined,
      approvedMediaVersion: typeof n.approvedMediaVersion === "string" ? n.approvedMediaVersion : (stillURL(n.approvedMedia) ? computeMediaVersion(stillURL(n.approvedMedia)) : undefined),
      approvedClip: safeMedia(n.approvedClip) ? n.approvedClip : "",
      approvedClipVersion: typeof n.approvedClipVersion === "string" ? n.approvedClipVersion : undefined,
      sourceAssetVersions: n.sourceAssetVersions && typeof n.sourceAssetVersions === "object" ? { ...n.sourceAssetVersions } : undefined,
      audioDuration: typeof n.audioDuration === "number" && Number.isFinite(n.audioDuration) ? n.audioDuration : null,
      lastRunId: typeof n.lastRunId === "string" ? n.lastRunId : undefined,
      provenance: n.provenance && typeof n.provenance === "object" ? n.provenance : null,
      compositionMedia: stillURL(n.compositionMedia),
      imageEdits: stillURL(n.compositionMedia) && describeImageEdits(imageEdits) ? imageEdits : undefined,
      layers: validLayers(n.layers),
      marks: validMarks(n.marks),
      markupBase: stillURL(n.markupBase),
      markupMedia: stillURL(n.markupMedia),
      scene3D: validScene(n.scene3D),
      useSharedSet: n.useSharedSet === true ? true : undefined,
      blockoutMedia: stillURL(n.blockoutMedia),
      depthMedia: stillURL(n.depthMedia),
      normalMedia: stillURL(n.normalMedia),
      cameraCapture: stillURL(n.cameraCapture),
      htmlView: (n.htmlView === "blockout" ? "blockout" : "source") as HtmlView,
      assetViews: views,
      reviewFlags: validReviewFlags(n.reviewFlags),
      reviewedMedia: n.reviewedMedia === n.media && safeMedia(n.media) ? n.media : "",
      renderStats: validRenderStats(n.renderStats),
      previousMedia: safeMedia(n.previousMedia) ? n.previousMedia : "",
      videoMode: n.videoMode && videoModes.includes(n.videoMode) ? n.videoMode : "",
      inputMedia: safeMedia(n.inputMedia) ? n.inputMedia : "",
      sketchBase: safeMedia(n.sketchBase) ? n.sketchBase : "",
      strokes,
      htmlMode: htmlModes.includes(n.htmlMode) ? n.htmlMode : "motion",
      speechText: typeof n.speechText === "string" ? n.speechText.slice(0, 5000) : "",
      speechVoice: typeof n.speechVoice === "string" && n.speechVoice.trim() ? n.speechVoice.trim().slice(0, 60) : "nadine",
      audioMedia: safeAudio(n.audioMedia) ? n.audioMedia : "",
      ...(preserveIds && validID(n.job) ? { job: n.job, jobSeconds: Number(n.jobSeconds) || null } : {}),
      parent: idMap.get(n.parent) || "",
    });
  });
  for (const n of nodes) {
    const seen = new Set([n.id]);
    let parent = n.parent;
    while (parent) {
      if (seen.has(parent)) { n.parent = ""; break; }
      seen.add(parent); parent = nodes.find((item) => item.id === parent)?.parent || "";
    }
  }
  const sequence = [...new Set(input.sequence.map((id) => idMap.get(id)).filter((id): id is string => Boolean(id)))];
  const used = new Set<string>();
  const edges: StoryEdge[] = input.edges.flatMap((edge) => {
    const from = idMap.get(edge?.from), to = idMap.get(edge?.to), key = from + ":" + to;
    if (!from || !to || from === to || used.has(key)) return [];
    used.add(key);
    return [{
      from,
      to,
      role: edgeRoles.includes(edge.role) ? edge.role : "Reference",
      ...(isValidEdgePolicy(edge.policy) ? { policy: edge.policy } : {}),
      ...(edge.autoKeyframe === true ? { autoKeyframe: true } : {}),
      ...(typeof edge.selectedView === "string" && edge.selectedView.trim() ? { selectedView: edge.selectedView.trim().slice(0, 70) } : {}),
    }];
  });
  const project: StoryProject = {
    id: preserveIds && input.id ? input.id : makeID(),
    name: input.name.trim().slice(0, 90) || "Imported storyboard",
    plot: normalizePlot(input.plot),
    nodes,
    sequence,
    edges,
    groups,
    timelineGroupId: input.timelineGroupId ? groupIdMap.get(input.timelineGroupId) || "" : "",
    ...(input.musicTrack ? { musicTrack: validMusicTrack(input.musicTrack) } : {}),
    ...(Array.isArray(input.beatMarkers) ? { beatMarkers: validBeatMarkers(input.beatMarkers) } : {}),
    ...(customSkills.length ? { customSkills } : {}),
  };
  ensureProjectGroups(project);
  return project;
}

function validMarks(value: unknown): NodeMark[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 60).flatMap((rawMark) => {
    if (!rawMark || typeof rawMark !== "object") return [];
    const mark = rawMark as { type?: unknown; points?: unknown; note?: unknown };
    if (!["box", "brush"].includes(String(mark.type)) || !Array.isArray(mark.points)) return [];
    const points: Point2D[] = mark.points
      .slice(0, 2500)
      .filter((pt): pt is [number, number] => Array.isArray(pt) && pt.length === 2 && pt.every(Number.isFinite))
      .map((pt) => [clamp(pt[0], 0, 1), clamp(pt[1], 0, 1)]);
    return points.length >= 2 ? [{ type: mark.type as MarkType, points, note: String(mark.note || "").slice(0, 800) }] : [];
  });
}
function validLayers(value: unknown): NodeLayer[] {
  if (!Array.isArray(value)) return [];
  const blends: LayerBlendMode[] = ["source-over", "multiply", "screen", "overlay"];
  return value.slice(0, 32)
    .filter((layer): layer is NodeLayer => Boolean(layer && typeof layer === "object" && stillURL((layer as NodeLayer).media) && [layer.x, layer.y, layer.width].every(Number.isFinite)))
    .map((layer) => ({
      media: layer.media,
      title: String(layer.title || "Artwork").slice(0, 90),
      x: clamp(layer.x, 0, 0.99),
      y: clamp(layer.y, 0, 0.99),
      width: clamp(layer.width, 0.02, 1),
      ...(layer.rotation != null && Number.isFinite(Number(layer.rotation)) ? { rotation: clamp(Number(layer.rotation), -180, 180) } : {}),
      ...(layer.opacity != null && Number.isFinite(Number(layer.opacity)) ? { opacity: clamp(Number(layer.opacity), 0.05, 1) } : {}),
      ...(layer.blendMode && blends.includes(layer.blendMode) ? { blendMode: layer.blendMode } : {}),
    }));
}

function validRenderStats(value: unknown): RenderStats | null {
  if (!value || typeof value !== "object" || !Number.isFinite((value as RenderStats).attempts)) return null;
  const raw = value as Record<string, unknown>;
  return {
    attempts: Math.max(0, Number(raw.attempts) || 0),
    finished: Math.max(0, Number(raw.finished) || 0),
    seconds: Math.max(0, Number(raw.seconds) || 0),
    cost: Math.max(0, Number(raw.cost) || 0),
    costsReported: Math.max(0, Number(raw.costsReported) || 0),
  };
}

export function validReviewFlags(value: unknown, duration = 3600): ReviewFlag[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 16)
    .filter((flag): flag is { time: number; note: string } => Boolean(flag && typeof flag === "object" && Number.isFinite((flag as ReviewFlag).time) && typeof (flag as ReviewFlag).note === "string" && (flag as ReviewFlag).note.trim()))
    .map((flag) => ({ time: clamp(flag.time, 0, duration), note: flag.note.trim().slice(0, 400) }))
    .sort((a, b) => a.time - b.time);
}
