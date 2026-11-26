import type { ContactSheetLayout } from "./contact-sheet";
import { defaultTextModel } from "./openrouter";
import { createStore } from "zustand/vanilla";
import type { CollabPresence, CutSweepEntry, MusicTrack, NodeFormat, PlotBoard, ReviewComment, ShotTransition, StudioData } from "./types";

export type { PlotBoard, StudioData } from "./types";

export type CanvasCard = {
  id: string;
  title: string;
  kind: string;
  removed?: boolean;
  x: number;
  y: number;
  label: string;
  number: string;
  nextShotId?: string;
  renderState?: "generating" | "complete";
  onTimeline: boolean;
  badge: string;
  starred?: boolean;
  hasAudio?: boolean;
  htmlMode?: string;
  refCount?: number;
  refSummary?: string;
  variantCount?: number;
  branchCollapsed?: boolean;
  impactStatus?: "source" | "fresh" | "stale" | "blocked" | "dim" | "";
  impactBadge?: string;
  commentCount?: number;
  lockedBy?: { name: string; color: string } | null;
  agentSupplied?: boolean;
  visual: { image?: string; html?: string; icon?: string; alt?: string };
};

export type CanvasGroup = {
  id: string;
  name: string;
  accent: string;
  x: number;
  y: number;
  w: number;
  h: number;
  count: number;
  empty: boolean;
};

export type CanvasGraph = {
  cards: CanvasCard[];
  groups: CanvasGroup[];
  labels: { id: string; text: string; x: number; y: number; icon: string }[];
  source: string;
};

export type GalleryItem = {
  id: string;
  projectId: string;
  projectName: string;
  nodeId: string;
  title: string;
  badge: string;
  media: string;
  source: "project" | "library";
};

export type SidebarTab = "outline" | "gallery" | "plot";

export type BackgroundJob = {
  id: string;
  projectId: string;
  projectName: string;
  nodeId: string;
  nodeTitle: string;
  kind: string;
  status: string;
  startedAt: number;
};

export type AgentInboxItem = {
  nodeId: string;
  parentId: string;
  title: string;
  parentTitle: string;
  actor: string;
  model: string;
  declaredAt: string;
  thumbnail: string;
};

export type RemoteSyncNotice = {
  pending: boolean;
  source: "mcp" | "browser" | "render" | "review";
  newTakes: number;
  actor?: string;
  message: string;
};

export type InspectorTab = "shot" | "links" | "details";

export type UIState = {
  mode: "select" | "hand";
  canvasView: "graph" | "cards";
  inspectorTab: InspectorTab;
  linkFrom: string;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  batchCount: 1 | 3 | 5;
  saveState: string;
  apiConnected: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  pendingCount: number;
  impactLens: boolean;
  remoteSync: RemoteSyncNotice | null;
};

export type OutlineRow = { id: string; title: string; depth: number; number: string; icon: string; starred?: boolean };

export type OutlineView = {
  name: string;
  currentProject: string;
  projects: { id: string; name: string }[];
  frames: OutlineRow[];
  references: OutlineRow[];
  count: number;
};

export type TimelineView = {
  collapsed: boolean;
  groups: { id: string; name: string; accent: string; count: number }[];
  groupId: string;
  musicTrack: MusicTrack | null;
  beatMarkers: number[];
  cutSweep: CutSweepEntry[];
  batch: {
    missingRenders: number;
    missingVoiceovers: number;
    stale: number;
    activeRunning: number;
    activeDone: number;
    activeTotal: number;
  };
  clips: {
    id: string;
    isKeyframe: boolean;
    groupId: string;
    title: string;
    seconds: number;
    start: number;
    audioOverrun: number;
    audioDuration: number;
    number: string;
    ratio: string;
    cameraMove: string;
    transition: ShotTransition;
    speechText: string;
    hasAudio?: boolean;
    visual: CanvasCard["visual"];
    playback: CanvasCard["visual"] & { video?: string; audio?: string };
  }[];
};

export type StoryboardStoreState = {
  data: StudioData;
  graph: CanvasGraph;
  outline: OutlineView;
  timeline: TimelineView;
  gallery: GalleryItem[];
  plot: PlotBoard;
  jobs: BackgroundJob[];
  presence: CollabPresence[];
  reviewComments: ReviewComment[];
  agentInbox: AgentInboxItem[];
  sidebarTab: SidebarTab;
  exportMenu: { scope: string } | null;
  formatMenu: { title: string; description?: string; current?: NodeFormat; select: (format: NodeFormat) => void } | null;
  pdfMenu: { scope: string; select: (layout: ContactSheetLayout) => void; back: () => void } | null;
  ui: UIState;
  selected: string;
  multiSelection: string[];
};

export function createStoryboardStore() {
  return createStore<StoryboardStoreState>(() => ({
    data: {
      projects: [],
      assets: [],
      active: "",
      models: {
        image: "recraft/recraft-v4.1-flash-v2:free",
        text: defaultTextModel,
        video: "",
        speech: "heygen/heygen-voice-1-turbo:free",
        decider: defaultTextModel,
      },
      customSkills: [],
      providerAdapters: [],
    },
    graph: { cards: [], groups: [], labels: [], source: "" },
    outline: { name: "", currentProject: "", projects: [], frames: [], references: [], count: 0 },
    timeline: {
      collapsed: false,
      groups: [],
      groupId: "",
      musicTrack: null,
      beatMarkers: [],
      cutSweep: [],
      batch: { missingRenders: 0, missingVoiceovers: 0, stale: 0, activeRunning: 0, activeDone: 0, activeTotal: 0 },
      clips: [],
    },
    gallery: [],
    plot: { background: "", theme: "", motifs: "" },
    jobs: [],
    presence: [],
    reviewComments: [],
    agentInbox: [],
    sidebarTab: "outline",
    exportMenu: null,
    formatMenu: null,
    pdfMenu: null,
    ui: {
      mode: "select",
      canvasView: "graph",
      inspectorTab: "shot",
      linkFrom: "",
      zoom: 1,
      canUndo: false,
      canRedo: false,
      batchCount: 1,
      saveState: "",
      apiConnected: false,
      leftOpen: false,
      rightOpen: false,
      leftCollapsed: false,
      rightCollapsed: false,
      pendingCount: 0,
      impactLens: false,
      remoteSync: null,
    },
    selected: "",
    multiSelection: [],
  }));
}

export type StoryboardStore = ReturnType<typeof createStoryboardStore>;
