import { createStore } from "zustand/vanilla";

export type CanvasCard = {
  id: string;
  title: string;
  kind: string;
  x: number;
  y: number;
  label: string;
  number: string;
  badge: string;
  hasAudio?: boolean;
  htmlMode?: string;
  visual: { image?: string; html?: string; icon?: string; alt?: string };
};

export type CanvasGraph = {
  cards: CanvasCard[];
  labels: { text: string; x: number; y: number; icon: string }[];
  gaps: { id: string; x: number; y: number }[];
  source: string;
};

export type PlotBoard = {
  background: string;
  theme: string;
  motifs: string;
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

export type UIState = {
  mode: "select" | "hand";
  linkFrom: string;
  zoom: number;
  canUndo: boolean;
  canRedo: boolean;
  batchCount: 1 | 3 | 5;
  saveState: string;
  apiConnected: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  pendingCount: number;
};

export function createStoryboardStore() {
  return createStore(() => ({
    data: {
      projects: [],
      assets: [],
      active: "",
      models: {
        image: "recraft/recraft-v4.1-flash-v2:free",
        text: "nvidia/nemotron-3.5-super-vl:free",
        video: "",
        speech: "heygen/heygen-voice-1-turbo:free",
        decider: "perplexity/pplx-decider-v1.3:free",
      },
    },
    graph: { cards: [], labels: [], gaps: [], source: "" } as CanvasGraph,
    outline: { name: "", currentProject: "", projects: [], frames: [], references: [], count: 0 } as OutlineView,
    timeline: { collapsed: false, clips: [] } as TimelineView,
    gallery: [] as GalleryItem[],
    plot: { background: "", theme: "", motifs: "" } as PlotBoard,
    sidebarTab: "outline" as SidebarTab,
    ui: {
      mode: "select",
      linkFrom: "",
      zoom: 1,
      canUndo: false,
      canRedo: false,
      batchCount: 1,
      saveState: "",
      apiConnected: false,
      leftOpen: false,
      rightOpen: false,
      pendingCount: 0,
    } as UIState,
    selected: "",
  }));
}

export type OutlineView = {
  name: string;
  currentProject: string;
  projects: { id: string; name: string }[];
  frames: OutlineRow[];
  references: OutlineRow[];
  count: number;
};

export type OutlineRow = { id: string; title: string; depth: number; number: string; icon: string };

export type TimelineView = {
  collapsed: boolean;
  clips: {
    id: string;
    title: string;
    seconds: number;
    number: string;
    hasAudio?: boolean;
    visual: CanvasCard["visual"];
    playback: CanvasCard["visual"] & { video?: string; audio?: string };
  }[];
};
