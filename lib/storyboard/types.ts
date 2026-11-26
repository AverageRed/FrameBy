import type { ImageEdits } from "./image-edits";
export type NodeKind = "keyframe" | "variant" | "reference";
export type NodeFormat = "image" | "sketch" | "html" | "video";
export type HtmlMode = "motion" | "static";
export type HtmlView = "blockout" | "source" | "";
export type StrokeKind = "freehand" | "line" | "rect" | "arrow";
export type SceneObjectShape = "box" | "person" | "sphere";
export type MarkType = "box" | "brush";
export type Point2D = [number, number];
export type EdgePolicy = "required" | "preferred" | "context";
export type RenderMode = "image" | "sketch" | "video" | "speech" | "html" | "html-motion" | "logo" | "refine";
export type TransitionKind = "cut" | "crossfade" | "fade-black";
export type LayerBlendMode = "source-over" | "multiply" | "screen" | "overlay";
export type ShotTransition = {
  kind: TransitionKind;
  duration: number;
};
export type MusicTrack = {
  title: string;
  media: string;
  volume: number;
  duckVolume: number;
  offset?: number;
};
export type CustomSkill = {
  id: string;
  label: string;
  guidance: string;
  scope?: "project" | "studio";
};
export type ProviderAdapterKind = "openrouter" | "mock" | "comfyui" | "fal" | "replicate" | "elevenlabs" | "custom";
export type ProviderAdapterConfig = {
  id: string;
  kind: ProviderAdapterKind;
  name: string;
  baseUrl?: string;
  apiKeyEnv?: string;
  enabled: boolean;
  models?: {
    image?: ImageModelCatalogEntry[];
    video?: VideoModelCatalogEntry[];
    voices?: string[];
  };
  workflowJson?: Record<string, unknown>;
};
export type CutSweepEntry = {
  fromId: string;
  toId: string;
  status: "pass" | "warn" | "issue";
  summary: string;
  hasContinuityEdge: boolean;
  checkedAt: string;
};
export type ReviewCommentStatus = "comment" | "approved" | "changes_requested";
export type ReviewComment = {
  id: string;
  shareToken: string;
  projectId: string;
  nodeId: string;
  authorName: string;
  body: string;
  pinX?: number | null;
  pinY?: number | null;
  status: ReviewCommentStatus;
  resolved: boolean;
  createdAt: string;
};
export type ReviewShare = {
  token: string;
  projectId: string;
  groupId: string | null;
  label: string;
  createdAt: string;
  revokedAt: string | null;
  unresolvedCount?: number;
};
export type CollabPresence = {
  clientId: string;
  name: string;
  color: string;
  x?: number;
  y?: number;
  selectedNodeId?: string;
  editingNodeId?: string;
  updatedAt: number;
};
export type CustomTemplateRecord = {
  id: string;
  name: string;
  description: string;
  category: string;
  cover: string | null;
  project: StoryProject;
  createdAt: string;
  updatedAt: string;
};
export type RenderRunStatus =
  | "queued"
  | "preparing_prompt"
  | "submitting"
  | "running"
  | "submission_status_unknown"
  | "succeeded"
  | "failed"
  | "blocked"
  | "cancelled"
  | "cancel_requested";
export type RenderInputDisposition = "attached" | "text_only" | "omitted" | "blocked";
export type CatalogCapabilityStatus = "known" | "unknown";

export type TakeProvenance = {
  kind: "frameby_render" | "agent_supplied" | "user_upload";
  actor?: string;
  tool?: string;
  model?: string;
  prompt?: string;
  notes?: string;
  declaredAt: string;
  verified: boolean;
};

export type PlotBoard = {
  background: string;
  theme: string;
  motifs: string;
};

export type SketchStroke = {
  kind: StrokeKind;
  points: Point2D[];
  color: string;
  size: number;
};

export type SceneCamera = {
  yaw: number;
  pitch: number;
  distance: number;
  fov: number;
  lensMm?: number;
  targetX?: number;
  targetY?: number;
  targetZ?: number;
};

export type SceneObjectPose = {
  rotY?: number;
  armL?: number;
  armR?: number;
  legSpread?: number;
  lean?: number;
};

export type SceneObject = {
  label: string;
  shape: SceneObjectShape;
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: string;
  pose?: SceneObjectPose;
};

export type Scene3D = {
  camera: SceneCamera;
  objects: SceneObject[];
};

export type NodeLayer = {
  title: string;
  media: string;
  x: number;
  y: number;
  width: number;
  rotation?: number;
  opacity?: number;
  blendMode?: LayerBlendMode;
};

export type NodeMark = {
  type: MarkType;
  points: Point2D[];
  note: string;
};

export type AssetView = {
  label: string;
  media: string;
};

export type ReviewFlag = {
  time: number;
  note: string;
};

export type RenderStats = {
  attempts: number;
  finished: number;
  seconds: number;
  cost: number;
  costsReported: number;
};

export type KeyframeGroup = {
  id: string;
  name: string;
  accent: string;
  x: number;
  y: number;
  musicTrack?: MusicTrack | null;
  beatMarkers?: number[];
  sharedScene3D?: Scene3D | null;
};

export type StoryNode = {
  id: string;
  title: string;
  kind: NodeKind;
  removed?: boolean;
  keyframeLinksSeeded?: boolean;
  format: NodeFormat;
  htmlMode: HtmlMode;
  htmlFrameIds?: string[];
  groupId?: string;
  x: number;
  y: number;
  prompt: string;
  camera: string;
  cameraMove?: string;
  transition?: ShotTransition;
  ratio: string;
  seconds: number;
  media: string;
  html: string;
  speechText: string;
  speechVoice: string;
  audioMedia: string;
  parent: string;
  referenceRole?: string;
  starred?: boolean;
  starRole?: string;
  starPolicy?: EdgePolicy;
  videoMode?: string;
  skills?: string[];
  approvedMedia?: string;
  approvedMediaVersion?: string;
  approvedClip?: string;
  approvedClipVersion?: string;
  sourceAssetVersions?: Record<string, string>;
  audioDuration?: number | null;
  lastRunId?: string;
  provenance?: TakeProvenance | null;
  compositionMedia?: string;
  imageEdits?: ImageEdits;
  approvedImageEdits?: ImageEdits;
  layers?: NodeLayer[];
  marks?: NodeMark[];
  markupBase?: string;
  markupMedia?: string;
  scene3D?: Scene3D | null;
  useSharedSet?: boolean;
  blockoutMedia?: string;
  depthMedia?: string;
  normalMedia?: string;
  cameraCapture?: string;
  htmlView?: HtmlView;
  assetViews?: AssetView[];
  reviewFlags?: ReviewFlag[];
  reviewedMedia?: string;
  renderStats?: RenderStats | null;
  previousMedia?: string;
  inputMedia?: string;
  sketchBase?: string;
  strokes?: SketchStroke[] | null;
  job?: string | null;
  jobSeconds?: number | null;
};

export type StoryEdge = {
  from: string;
  to: string;
  role: string;
  policy?: EdgePolicy;
  selectedView?: string;
  autoKeyframe?: boolean;
};

export type StoryProject = {
  id: string;
  name: string;
  plot?: PlotBoard;
  nodes: StoryNode[];
  sequence: string[];
  edges: StoryEdge[];
  groups?: KeyframeGroup[];
  timelineGroupId?: string;
  musicTrack?: MusicTrack | null;
  beatMarkers?: number[];
  customSkills?: CustomSkill[];
};

export type LibraryAsset = {
  id: string;
  title: string;
  media: string;
  mediaVersion?: string;
  referenceRole: string;
  prompt: string;
  camera: string;
  ratio: string;
  views?: AssetView[];
};

export type StudioModels = {
  image: string;
  text: string;
  video: string;
  speech: string;
  decider: string;
  [key: string]: string;
};

export type StudioData = {
  projects: StoryProject[];
  assets: LibraryAsset[];
  active: string;
  models: StudioModels;
  modelOverrides?: Record<string, boolean>;
  timelineCollapsed?: boolean;
  batchBudgetUsd?: number | null;
  batchConcurrency?: number;
  customSkills?: CustomSkill[];
  providerAdapters?: ProviderAdapterConfig[];
};

export type RouterConfig = {
  baseUrl?: string;
  compatible?: boolean;
  available?: boolean;
  mockAvailable?: boolean;
  models?: Partial<StudioModels>;
};

export type ImageModelCatalogEntry = {
  id: string;
  name?: string;
  canonical_slug?: string;
  supported_parameters?: {
    input_references?: { max?: number };
    seed?: boolean;
    mask?: boolean;
  };
  supported_aspect_ratios?: string[];
  pricing?: {
    image?: string | number;
    request?: string | number;
  };
};

export type VideoModelCatalogEntry = {
  id: string;
  name?: string;
  canonical_slug?: string;
  supported_frame_images?: string[];
  supported_durations?: number[];
  supported_aspect_ratios?: string[];
  supported_resolutions?: string[];
  supported_parameters?: {
    input_references?: { max?: number };
    seed?: boolean;
    combine_frames_and_references?: boolean;
  };
  pricing?: {
    per_second?: string | number;
    request?: string | number;
    video?: string | number;
  };
};

export type ModelCatalogSnapshot = {
  imageModels: ImageModelCatalogEntry[];
  videoModels: VideoModelCatalogEntry[];
  fetchedAt?: string;
  source: "live" | "cache" | "builtin" | "mock";
};

export type RenderInputItem = {
  sourceNodeId: string;
  sourceTitle: string;
  role: string;
  policy: EdgePolicy;
  disposition: RenderInputDisposition;
  slot: string;
  thumbnail: string;
  assetVersion: string;
  selectedView?: string;
  inferred?: boolean;
  reason: string;
};

export type RenderConflictAction = {
  kind: "switch_model" | "change_video_mode" | "relax_policy" | "edit_link" | "attach_media";
  label: string;
  modelId?: string;
  videoMode?: string;
  edgeKey?: string;
  policy?: EdgePolicy;
  nodeId?: string;
};

export type RenderConflict = {
  code: string;
  severity: "error" | "warning";
  message: string;
  sourceNodeId?: string;
  edgeKey?: string;
  actions: RenderConflictAction[];
};

export type RenderCostEstimate = {
  promptPrepUsd: number | null;
  renderUsd: number | null;
  totalUsd: number | null;
  currency: "USD";
  unknownReason?: string;
  label: string;
};

export type PreparedPromptInfo = {
  prompt: string;
  preparedAt: string;
  shotRevision: string;
  textModel: string;
  stale: boolean;
  reportedCostUsd?: number | null;
};

export type RenderPlan = {
  planVersion: number;
  shotRevision: string;
  projectId: string;
  nodeId: string;
  nodeTitle: string;
  mode: RenderMode;
  models: {
    text: string;
    renderer: string;
    decider?: string;
  };
  textModelInputs: {
    needed: boolean;
    reason: string;
    model: string;
    stills: {
      sourceNodeId: string;
      title: string;
      role: string;
      thumbnail: string;
      assetVersion: string;
      selectedView?: string;
    }[];
    markups: boolean;
    plotIncluded: boolean;
    skillsCount: number;
    promptPreview: string;
  };
  rendererInputs: {
    model: string;
    endpoint: string;
    capabilityStatus: CatalogCapabilityStatus;
    inputReferencesMax: number | null;
    editMode: "true_mask" | "marked_image_instructions" | "none";
    editModeNote?: string;
    videoMode?: string;
    effectiveVideoStrategy?: "frames" | "references" | "prompt_only";
    items: RenderInputItem[];
    summaryMessage: string;
  };
  output: {
    requestedRatio: string;
    effectiveRatio: string;
    ratioChanged: boolean;
    requestedSeconds: number;
    effectiveSeconds: number | null;
    durationChanged: boolean;
    requestedResolution?: string | null;
    effectiveResolution?: string | null;
    speechDurationOverrun?: {
      audioSeconds: number;
      shotSeconds: number;
      overrunSeconds: number;
    } | null;
    htmlBindings?: {
      tokensFound: string[];
      resolved: string[];
      missing: string[];
      valid: boolean;
    } | null;
  };
  cost: RenderCostEstimate;
  conflicts: RenderConflict[];
  blocked: boolean;
  preparedPrompt: PreparedPromptInfo | null;
  normalizedPayload: Record<string, unknown>;
  assetVersions: Record<string, string>;
  staleReferences: {
    sourceNodeId: string;
    sourceTitle: string;
    role: string;
    usedVersion: string;
    currentVersion: string;
  }[];
};

export type RenderTransformation = {
  sourceNodeId?: string;
  slot: string;
  kind: "resize" | "reencode" | "crop" | "composite" | "audio_transcode";
  from?: string;
  to?: string;
  note: string;
};

export type RenderReceiptAttachment = {
  sourceNodeId?: string;
  title?: string;
  role: string;
  slot: string;
  assetVersion?: string;
  assetId?: string;
  selectedView?: string;
  mediaUrl?: string;
};

export type RenderReceipt = {
  runId: string;
  status: RenderRunStatus;
  createdAt: string;
  updatedAt: string;
  completedAt?: string | null;
  sent: {
    provider: string;
    model: string;
    textModel?: string;
    endpoint: string;
    prompt: string;
    attachments: RenderReceiptAttachment[];
    transformations: RenderTransformation[];
    settings: Record<string, unknown>;
    seed?: number | null;
  };
  confirmed: {
    provider?: string | null;
    model?: string | null;
    requestId?: string | null;
    providerJobId?: string | null;
    reportedCostUsd?: number | null;
    promptPrepCostUsd?: number | null;
    reviewCostUsd?: number | null;
    totalReportedCostUsd?: number | null;
    durationSeconds?: number | null;
    mediaType?: string | null;
    error?: string | null;
    rawStatus?: string | null;
    providerCharged: boolean;
  };
  diffFromParent?: {
    parentRunId: string;
    changes: { field: string; before: unknown; after: unknown }[];
  } | null;
  provenance?: TakeProvenance | null;
};

export type RenderRunAttempt = {
  attempt: number;
  startedAt: string;
  finishedAt?: string;
  status: string;
  requestId?: string | null;
  providerJobId?: string | null;
  error?: string | null;
};

export type RenderRunRecord = {
  id: string;
  idempotencyKey: string | null;
  projectId: string;
  nodeId: string;
  shotRevision: string;
  mode: RenderMode;
  status: RenderRunStatus;
  provider: string;
  model: string;
  providerJobId: string | null;
  providerRequestId: string | null;
  plan: RenderPlan;
  frozenManifest: Record<string, unknown>;
  requestPayload: Record<string, unknown>;
  receipt: RenderReceipt;
  resultAssetId: string | null;
  resultMediaUrl: string | null;
  resultHtml: string | null;
  resultNodeId: string | null;
  landedAsCandidate: boolean;
  parentRunId: string | null;
  forkDiff: { parentRunId: string; changes: { field: string; before: unknown; after: unknown }[] } | null;
  provenance: TakeProvenance | null;
  estimatedCostUsd: number | null;
  reportedCostUsd: number | null;
  promptPrepCostUsd: number | null;
  errorMessage: string | null;
  attempts: RenderRunAttempt[];
  createdAt: string;
  updatedAt: string;
};
