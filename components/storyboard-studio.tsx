"use client";

import { useEffect, useState } from "react";
import { useStore } from "zustand";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Film, FolderOpen, Images, Layers, X } from "lucide-react";
import { Button } from "./ui/button";
import { WorkspaceAccount } from "./workspace-account";
import type { mountStoryboard } from "@/lib/storyboard/controller";
import { createStoryboardStore, type SidebarTab } from "@/lib/storyboard/store";
import { ProjectOutline, ProjectSwitcher, StoryboardTimeline } from "./storyboard-navigation";
import { MediaGallery, PlotBoard } from "./storyboard-sidebar";
import { KeyboardShortcuts } from "./keyboard-shortcuts";
import { Icon, StoryboardGraph } from "./storyboard-graph";
import { SaveStatus, StoryboardToolbar } from "./storyboard-toolbar";
import "./storyboard.css";

export type StudioController = ReturnType<typeof mountStoryboard>;

type Store = ReturnType<typeof createStoryboardStore>;

export function StoryboardStudio() {
  const [store] = useState(createStoryboardStore);
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <StudioWorkspace store={store} />
    </QueryClientProvider>
  );
}

function StudioWorkspace({ store }: { store: Store }) {
  const queryClient = useQueryClient();
  const [studio, setStudio] = useState<StudioController>();
  const [startupError, setStartupError] = useState(false);

  const sidebarTab = useStore(store, (state) => state.sidebarTab);
  const leftOpen = useStore(store, (state) => state.ui.leftOpen);
  const rightOpen = useStore(store, (state) => state.ui.rightOpen);
  const apiConnected = useStore(store, (state) => state.ui.apiConnected);
  const hasSelected = useStore(store, (state) => Boolean(state.selected));
  const setSidebarTab = (tab: SidebarTab) => store.setState({ sidebarTab: tab });

  const openrouterConfig = useQuery({
    queryKey: ["openrouter-config"],
    queryFn: async ({ signal }) => {
      const response = await fetch("/api/openrouter", { cache: "no-store", signal });
      if (!response.ok) throw new Error("OpenRouter config unavailable");
      return response.json();
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });

  useEffect(() => {
    const onAuthChange = () => {
      void queryClient.invalidateQueries({ queryKey: ["openrouter-config"] });
    };
    window.addEventListener("frameby-auth-change", onAuthChange);
    return () => window.removeEventListener("frameby-auth-change", onAuthChange);
  }, [queryClient]);

  useEffect(() => {
    let cancelled = false;
    let controller: StudioController | undefined;
    void import("@/lib/storyboard/controller").then(async ({ mountStoryboard }) => {
      if (cancelled) return;
      controller = mountStoryboard(store);
      await controller.ready;
      if (!cancelled) setStudio(controller);
    }).catch(() => {
      if (!cancelled) setStartupError(true);
    });
    return () => {
      cancelled = true;
      controller?.dispose();
    };
  }, [store]);

  useEffect(() => {
    if (studio && openrouterConfig.data) {
      studio.applyRouterConfig(openrouterConfig.data);
    }
  }, [studio, openrouterConfig.data]);

  return (
    <>
      <div id="app">
        <header className="appbar">
          <div className="brand"><span className="brandmark"><Film className="ico" aria-hidden="true" /></span>frameby</div>
          <span className="divider" />
          <ProjectSwitcher store={store} />
          <div className="app-actions">
            <SaveStatus store={store} />
            <Button data-action="export" id="export-top" title="Export project" aria-label="Export project">
              <Icon name="download" /><span className="hide-mobile">Export</span>
            </Button>
            <Button
              variant="ghost"
              data-action="settings"
              id="settings-top"
              className={apiConnected ? "api-connected" : undefined}
              title="OpenRouter settings"
              aria-label="OpenRouter settings"
            >
              <Icon name="settings" />
            </Button>
            <WorkspaceAccount studio={studio} />
          </div>
        </header>
        <div id="workspace">
          {(leftOpen || rightOpen) && (
            <div className="drawer-backdrop" aria-hidden="true" onClick={() => studio?.closeDrawers()} />
          )}
          <aside className={`sidebar left${leftOpen ? " open" : ""}`} id="left-panel">
            <div className="panel-heading">
              <span id="workspace-title"><Icon name="grid" />Workspace</span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button className="icon sm" data-action="new-project" id="project-plus" title="New project" aria-label="New project">
                  <Icon name="plus" />
                </button>
                <button type="button" className="icon sm tablet-only" onClick={() => studio?.closeDrawers()} title="Close workspace panel" aria-label="Close workspace panel">
                  <X size={14} />
                </button>
              </div>
            </div>
            <div className="sidebar-tabs" role="tablist" aria-label="Sidebar views">
              <button type="button" role="tab" aria-selected={sidebarTab === "outline"} className={`sidebar-tab ${sidebarTab === "outline" ? "active" : ""}`} onClick={() => setSidebarTab("outline")}>
                <Layers className="ico" aria-hidden="true" />Outline
              </button>
              <button type="button" role="tab" aria-selected={sidebarTab === "gallery"} className={`sidebar-tab ${sidebarTab === "gallery" ? "active" : ""}`} onClick={() => setSidebarTab("gallery")}>
                <Images className="ico" aria-hidden="true" />Gallery
              </button>
              <button type="button" role="tab" aria-selected={sidebarTab === "plot"} className={`sidebar-tab ${sidebarTab === "plot" ? "active" : ""}`} onClick={() => setSidebarTab("plot")}>
                <BookOpen className="ico" aria-hidden="true" />Plot
              </button>
            </div>
            {sidebarTab === "outline" && <ProjectOutline store={store} />}
            {sidebarTab === "gallery" && <MediaGallery store={store} studio={studio} />}
            {sidebarTab === "plot" && <PlotBoard store={store} studio={studio} />}
            <div className="sidebar-foot">
              <button className="ghost" data-action="library"><FolderOpen className="ico" aria-hidden="true" />Reference library</button>
              <KeyboardShortcuts />
            </div>
          </aside>
          <main className="center">
            <StoryboardToolbar store={store} />
            <div id="viewport" tabIndex={0} aria-label="Storyboard canvas">
              <div id="world"><svg id="wires" aria-hidden="true" /><StoryboardGraph store={store} onAction={(action, id) => studio?.runAction(action, id)} /></div>
              <div id="canvas-help" className="canvas-chip canvas-help" />
              <canvas id="minimap" width={228} height={136} title="Click to navigate the canvas" aria-label="Canvas minimap" />
              {!studio && <p className="studio-loading" role="status">{startupError ? "Frameby could not start. Reload this page to try again." : "Opening storyboard…"}</p>}
            </div>
          </main>
          <aside id="quick-preview" aria-label="Quick preview" hidden />
          <aside className={`sidebar right${rightOpen ? " open" : ""}`} id="right-panel">
            <div className="panel-heading">
              <span id="inspector-title"><Icon name="inspector" />Inspector</span>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button className="icon sm" data-action="node-menu" id="inspector-menu" disabled={!hasSelected} title="Frame options" aria-label="Frame options">
                  <Icon name="more" />
                </button>
                <button type="button" className="icon sm mobile-only" onClick={() => studio?.closeDrawers()} title="Close inspector" aria-label="Close inspector">
                  <X size={14} />
                </button>
              </div>
            </div>
            <div id="inspector" />
          </aside>
        </div>
        <StoryboardTimeline store={store} />
      </div>
      <dialog id="dialog" />
      <div id="toast" className="toast" role="status" hidden />
      <input id="file-picker" type="file" hidden />
    </>
  );
}
