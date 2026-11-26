"use client";

import { FramebyLogo, FramebyWordmark } from "@/components/frameby-logo";
import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "zustand";
import { QueryClient, QueryClientProvider, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, ChevronDown, ChevronUp, Copy, FolderOpen, Images, Layers, Loader2, RefreshCw, Share2, X } from "lucide-react";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";
import { WorkspaceAccount } from "./workspace-account";
import type { mountStoryboard } from "@/lib/storyboard/controller";
import { createStoryboardStore, type SidebarTab } from "@/lib/storyboard/store";
import { ProjectOutline, ProjectSwitcher, StoryboardTimeline } from "./storyboard-navigation";
import { MediaGallery, PlotBoard } from "./storyboard-sidebar";
import { StoryboardCommandDialogs } from "./storyboard-command-dialogs";
import { KeyboardShortcuts } from "./keyboard-shortcuts";
import { Icon, StoryboardGraph } from "./storyboard-graph";
import { PipelineIcon } from "./landing/pipeline-icons";
import { BulkSelectionBar, CanvasZoomControls, SaveStatus, StoryboardToolbar } from "./storyboard-toolbar";
import "./storyboard.css";

export type StudioController = ReturnType<typeof mountStoryboard>;

type Store = ReturnType<typeof createStoryboardStore>;

export function StoryboardStudio({ projectId }: { projectId: string }) {
  const [store] = useState(createStoryboardStore);
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <StudioWorkspace store={store} projectId={projectId} />
    </QueryClientProvider>
  );
}

function StudioWorkspace({ store, projectId }: { store: Store; projectId: string }) {
  const router = useRouter();
  const studioRoot = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const [studio, setStudio] = useState<StudioController>();
  const [startupError, setStartupError] = useState<string>();
  const [exitError, setExitError] = useState("");

  const sidebarTab = useStore(store, (state) => state.sidebarTab);
  const leftOpen = useStore(store, (state) => state.ui.leftOpen);
  const rightOpen = useStore(store, (state) => state.ui.rightOpen);
  const leftCollapsed = useStore(store, (state) => state.ui.leftCollapsed);
  const rightCollapsed = useStore(store, (state) => state.ui.rightCollapsed);
  const timelineCollapsed = useStore(store, (state) => state.timeline.collapsed);
  const canvasView = useStore(store, (state) => state.ui.canvasView);
  const graph = useStore(store, (state) => state.graph);
  const outline = useStore(store, (state) => state.outline);
  const jobs = useStore(store, (state) => state.jobs);
  const presence = useStore(store, (state) => state.presence);
  const agentInbox = useStore(store, (state) => state.agentInbox);
  const remoteSync = useStore(store, (state) => state.ui.remoteSync);
  const selected = useStore(store, (state) => state.selected);
  const [mcpTab, setMcpTab] = useState<"inbox" | "connect">("inbox");
  const [minimapOpen, setMinimapOpen] = useState(false);
  const [mcpClient, setMcpClient] = useState<"claude" | "codex" | "cursor" | "antigravity">("claude");
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const hasSelected = Boolean(selected);
  const multiSelection = useStore(store, (state) => state.multiSelection);
  const setSidebarTab = (tab: SidebarTab) => store.setState({ sidebarTab: tab });

  const orderedCards = useMemo(() => {
    const byId = new Map(graph.cards.map((card) => [card.id, card]));
    const seen = new Set<string>();
    const cards = [];
    for (const row of [...outline.frames, ...outline.references]) {
      const card = byId.get(row.id);
      if (card && !seen.has(card.id)) { cards.push(card); seen.add(card.id); }
    }
    for (const card of graph.cards) if (!seen.has(card.id)) cards.push(card);
    return cards;
  }, [graph.cards, outline.frames, outline.references]);

  function openCard(id: string, event: ReactMouseEvent<HTMLButtonElement>) {
    if (event.altKey) { event.preventDefault(); studio?.quickPreview(id); return; }
    if (event.shiftKey || event.ctrlKey || event.metaKey) { event.preventDefault(); studio?.toggleNodeSelection(id); return; }
    studio?.focusNode(id);
    studio?.setDrawer("right", true);
  }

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
      if (cancelled || !studioRoot.current) return;
      controller = mountStoryboard(store, studioRoot.current, {
        projectId,
        onProjectChange(id) {
          window.history.replaceState(null, "", `/projects/${encodeURIComponent(id)}`);
        },
      });
      await controller.ready;
      if (!cancelled) setStudio(controller);
    }).catch((error: unknown) => {
      if (!cancelled) setStartupError(error instanceof Error ? error.message : "Frameby could not start.");
    });
    return () => {
      cancelled = true;
      controller?.dispose();
    };
  }, [store, projectId]);

  useEffect(() => {
    if (studio && openrouterConfig.data) {
      studio.applyRouterConfig(openrouterConfig.data);
    }
  }, [studio, openrouterConfig.data]);

  useEffect(() => {
    if (!minimapOpen || !studio) return;
    const frame = requestAnimationFrame(() => studio.runAction("redraw-map"));
    return () => cancelAnimationFrame(frame);
  }, [minimapOpen, studio]);

  const appClasses = [
    canvasView === "cards" ? "cards-mode" : "",
    timelineCollapsed ? "timeline-collapsed" : "",
  ].filter(Boolean).join(" ") || undefined;

  const workspaceClasses = [
    leftCollapsed ? "left-collapsed" : "",
    rightCollapsed ? "right-collapsed" : "",
  ].filter(Boolean).join(" ") || undefined;

  return (
    <div ref={studioRoot} className="studio-root">
      <div id="app" className={appClasses}>
        <header className="appbar">
          <Link href="/projects" className="brand" aria-label="Frameby dashboard" onNavigate={(event) => {
            if (!studio) return;
            event.preventDefault();
            setExitError("");
            void studio.flush().then(() => router.push("/projects")).catch(() => {
              setExitError("Could not save this project. Retry before leaving.");
            });
          }}><FramebyLogo className="brandmark" /><FramebyWordmark className="editor-wordmark" /></Link>
          <span className="divider" />
          <ProjectSwitcher store={store} />
          <SaveStatus store={store} />
          <div className="app-actions">
            {presence.length > 0 && (
              <div className="presence-avatars" title={`${presence.length} active collaborator${presence.length === 1 ? "" : "s"}`}>
                {presence.slice(0, 4).map((peer) => (
                  <span key={peer.clientId} className="presence-dot" style={{ background: peer.color }} title={peer.name}>
                    {peer.name.slice(0, 1).toUpperCase()}
                  </span>
                ))}
              </div>
            )}
            {remoteSync?.pending && (
              <button
                type="button"
                className="sync-pill"
                data-action="apply-remote-sync"
                title="Merge incoming agent or collaborator updates without losing unsaved edits"
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>{remoteSync.message}</span>
              </button>
            )}
            {jobs.length > 0 && (
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" className="jobs-pill" aria-label={`${jobs.length} background generation jobs running`}>
                    <Loader2 className="ico spin" aria-hidden="true" />
                    <span>{jobs.length} running</span>
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="jobs-popover">
                  <h2>Background generations</h2>
                  <div className="jobs-list">
                    {jobs.map((job) => (
                      <button
                        key={job.id}
                        type="button"
                        className="job-row"
                        onClick={() => studio?.jumpToJob(job.projectId, job.nodeId)}
                      >
                        <div className="job-meta">
                          <strong className="truncate">{job.nodeTitle}</strong>
                          <span className="tiny truncate">{job.projectName} · {job.status}</span>
                        </div>
                        <span className="tag">{job.kind}</span>
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
            )}
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" className={agentInbox.length ? "mcp-trigger has-inbox" : "mcp-trigger"} title="MCP & Agents setup and take inbox" aria-label="MCP and Agents">
                  <PipelineIcon name="MCP" width={16} height={16} aria-hidden="true" />
                  {agentInbox.length > 0 && <span>{agentInbox.length}</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="mcp-popover">
                <div className="mcp-popover-head">
                  <h2>MCP &amp; Agents</h2>
                  <div className="mcp-tabs" role="tablist">
                    <button type="button" role="tab" aria-selected={mcpTab === "inbox"} className={mcpTab === "inbox" ? "active" : ""} onClick={() => setMcpTab("inbox")}>
                      Inbox ({agentInbox.length})
                    </button>
                    <button type="button" role="tab" aria-selected={mcpTab === "connect"} className={mcpTab === "connect" ? "active" : ""} onClick={() => setMcpTab("connect")}>
                      Connect
                    </button>
                  </div>
                </div>
                {mcpTab === "inbox" ? (
                  <div className="mcp-inbox-list">
                    {agentInbox.length === 0 ? (
                      <p className="tiny">No unreviewed agent-supplied takes. Any variant saved via MCP <code>save_shot</code> or <code>attach_external_take</code> appears here for 1-click sign-off.</p>
                    ) : (
                      agentInbox.map((item) => (
                        <article key={item.nodeId} className="mcp-inbox-row">
                          {item.thumbnail && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={item.thumbnail} alt="" className="mcp-inbox-thumb" />
                          )}
                          <div className="mcp-inbox-meta">
                            <strong className="truncate">{item.title}</strong>
                            <span className="tiny truncate">{item.actor} · {item.model || "external"}</span>
                            <div className="mcp-inbox-actions">
                              <button type="button" className="control" data-action="agent-approve" data-id={item.nodeId}>Approve</button>
                              <button type="button" className="control" data-action="agent-compare" data-id={item.parentId || item.nodeId}>Compare</button>
                              <button type="button" className="control danger" data-action="agent-reject" data-id={item.nodeId}>Reject</button>
                            </div>
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="mcp-connect-panel">
                    <p className="tiny">Endpoint: <code>{typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "/api/mcp"}</code> · Live sync active</p>
                    <div className="mcp-client-pills">
                      {(["claude", "codex", "cursor", "antigravity"] as const).map((client) => (
                        <button key={client} type="button" className={mcpClient === client ? "active" : ""} onClick={() => { setMcpClient(client); setCopiedSnippet(false); }}>
                          {client === "claude" ? "Claude" : client === "codex" ? "Codex" : client === "cursor" ? "Cursor" : "Antigravity"}
                        </button>
                      ))}
                    </div>
                    {(() => {
                      const endpoint = typeof window !== "undefined" ? `${window.location.origin}/api/mcp` : "http://localhost:3000/api/mcp";
                      const snippet = mcpClient === "codex"
                        ? `[mcp_servers.frameby]\nurl = "${endpoint}"\nbearer_token_env_var = "FRAMEBY_MCP_TOKEN"`
                        : JSON.stringify({
                            mcpServers: {
                              frameby: {
                                url: endpoint,
                                headers: { Authorization: "Bearer ${FRAMEBY_MCP_TOKEN}" },
                              },
                            },
                          }, null, 2);
                      return (
                        <>
                          <pre className="mcp-snippet">{snippet}</pre>
                          <Button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard?.writeText(snippet).then(() => {
                                setCopiedSnippet(true);
                                setTimeout(() => setCopiedSnippet(false), 1800);
                              });
                            }}
                          >
                            {copiedSnippet ? <><Check size={14} /> Copied</> : <><Copy size={14} /> Copy config</>}
                          </Button>
                          <p className="tiny mcp-token-note">
                            Where the token comes from: it is the value of <code>FRAMEBY_MCP_TOKEN</code> (read) or <code>FRAMEBY_MCP_WRITE_TOKEN</code> (write) in Frameby&apos;s <code>.env.local</code>. Your agent needs the same value in its environment. Generate one with <code>openssl rand -hex 32</code>, then restart Frameby. <Link href="/docs/mcp">Setup guide</Link>
                          </p>
                        </>
                      );
                    })()}
                  </div>
                )}
              </PopoverContent>
            </Popover>
            <Button variant="outline" data-action="share-review" disabled={!studio} title="Share read-only client review link" aria-label="Share client review">
              <Share2 size={15} aria-hidden="true" /><span className="hide-mobile">Share</span>
            </Button>
            <Button data-action="export" disabled={!studio} id="export-top" className="app-export-btn" title="Choose what to export: video, PDF, edit list, or project files" aria-label="Export project">
              <Icon name="download" /><span className="hide-mobile">Export</span>
            </Button>
            <Link href="/docs" className="icon" title="Documentation" aria-label="Documentation"><BookOpen size={15} aria-hidden="true" /></Link>
            <WorkspaceAccount studio={studio} />
          </div>
        </header>
        <div id="workspace" className={workspaceClasses}>
          <div className={`drawer-backdrop${leftOpen || rightOpen ? " visible" : ""}`} aria-hidden="true" onClick={() => studio?.closeDrawers()} />
          {leftCollapsed && <button type="button" className="panel-rail panel-rail-left desktop-only" data-action="toggle-left-desktop" title="Expand workspace (W)" aria-label="Expand workspace"><Icon name="sidebarLeft" /></button>}
          {rightCollapsed && <button type="button" className="panel-rail panel-rail-right desktop-only" data-action="toggle-inspector-desktop" title="Expand inspector (I)" aria-label="Expand inspector"><Icon name="inspector" /></button>}
          <aside className={`sidebar left${leftOpen ? " open" : ""}`} id="left-panel" inert={!studio} aria-hidden={leftCollapsed || undefined}>
            <div className="panel-heading">
              <button type="button" id="workspace-title" className="panel-title" data-action="toggle-left-panel" title="Collapse workspace sidebar (W)" aria-label="Toggle workspace sidebar">
                <Icon name="grid" />Workspace
              </button>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button className="icon sm" data-action="new-project" id="project-plus" title="New project" aria-label="New project">
                  <Icon name="plus" />
                </button>
                <button type="button" className="icon sm tablet-only" onClick={() => studio?.closeDrawers()} title="Close workspace panel" aria-label="Close workspace panel">
                  <X size={14} />
                </button>
                <button type="button" className="icon sm desktop-only" data-action="toggle-left-desktop" title="Collapse workspace sidebar (W)" aria-label="Collapse workspace sidebar">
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
              <button className="ghost" data-action="library" title="Approved stills saved from any project, ready to reuse as references"><FolderOpen className="ico" aria-hidden="true" />Reference library</button>
              <KeyboardShortcuts />
            </div>
          </aside>
          <main className="center">
            <StoryboardToolbar store={store} ready={Boolean(studio)} />
            <div id="viewport" tabIndex={0} aria-label={canvasView === "cards" ? "Storyboard frames" : "Storyboard canvas"}>
              <div id="world"><svg id="wires" aria-hidden="true" /><StoryboardGraph store={store} onAction={(action, id) => studio?.runAction(action, id)} /></div>
              <div id="canvas-help" className="canvas-chip canvas-help" hidden />
              <div className={`minimap-wrap${minimapOpen ? "" : " collapsed"}`}>
                <div className="minimap-head">
                  <span className="minimap-label">{minimapOpen ? "Map · tap to navigate" : "Map"}</span>
                  <button type="button" className="minimap-toggle" aria-label={minimapOpen ? "Collapse minimap" : "Expand minimap"} aria-expanded={minimapOpen} onClick={() => setMinimapOpen((open) => !open)}>
                    {minimapOpen ? <ChevronDown size={13} aria-hidden="true" /> : <ChevronUp size={13} aria-hidden="true" />}
                  </button>
                </div>
                <canvas id="minimap" width={228} height={136} aria-label="Canvas minimap" title={minimapOpen ? "Click to navigate the canvas" : undefined} />
                <CanvasZoomControls store={store} ready={Boolean(studio)} />
              </div>
              {canvasView === "cards" && (
                <div className="card-list" role="list" aria-label="Storyboard frames">
                  <div className="card-list-head">
                    <strong>Frames</strong><span className="tiny">{orderedCards.length} · tap to edit</span>
                  </div>
                  {orderedCards.map((card) => (
                    <button key={card.id} type="button" role="listitem" data-review-render={card.id} data-multi-selected={multiSelection.includes(card.id) || undefined} data-render-state={card.renderState} aria-busy={card.renderState === "generating" || undefined} className={`story-card${selected === card.id || multiSelection.includes(card.id) ? " selected" : ""}`} onClick={(event) => openCard(card.id, event)}>
                      <span className="story-card-thumb">
                        {card.visual.image
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={card.visual.image} alt="" draggable={false} />
                          : <Icon name={card.visual.icon ?? "image"} />}
                      </span>
                      <span className="story-card-body">
                        <span className="story-card-head">
                          <span className={`tag ${card.kind}`}>{card.label}</span>
                          {card.starred && <span className="tag star-tag" title="Universal reference — automatically connected to new shots" aria-label="Universal reference"><Icon name="star" /></span>}
                          <span className="num">{card.number}</span>
                        </span>
                        <strong className="truncate">{card.title}</strong>
                        <span className="tiny story-card-meta">
                          {card.htmlMode === "motion" ? "Motion · " : ""}{(card.renderState === "complete" ? "Ready" : card.badge) || (card.kind === "variant" ? "Alternate take" : "Frame")}
                        </span>
                      </span>
                      <span className="story-card-arrow" aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
              )}
              {studio && !graph.cards.length && (
                <div className="canvas-empty">
                  <Icon name="frame" />
                  <strong>Start your storyboard</strong>
                  <p className="tiny">Add a keyframe to sketch the first beat, or attach a reference image to guide the style.</p>
                  <div className="canvas-empty-actions">
                    <Button data-action="add-quick-key"><Icon name="plus" />Add keyframe</Button>
                    <Button variant="outline" className="ghost" data-action="add-ref"><Icon name="upload" />Add reference</Button>
                  </div>
                </div>
              )}
              {!studio && <p className="studio-loading" role="status">{startupError ?? "Opening storyboard…"}</p>}
            </div>
            <BulkSelectionBar store={store} />
          </main>
          <aside id="quick-preview" aria-label="Quick preview" hidden />
          <aside className={`sidebar right${rightOpen ? " open" : ""}`} id="right-panel" inert={!studio} aria-hidden={rightCollapsed || undefined}>
            <div className="panel-heading">
              <button type="button" id="inspector-title" className="panel-title" data-action="toggle-inspector-panel" title="Collapse inspector (I)" aria-label="Toggle inspector">
                <Icon name="inspector" />Inspector
              </button>
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button className="icon sm" data-action="node-menu" id="inspector-menu" disabled={!hasSelected} title="Frame options" aria-label="Frame options">
                  <Icon name="more" />
                </button>
                <button type="button" className="icon sm tablet-only" onClick={() => studio?.closeDrawers()} title="Close inspector" aria-label="Close inspector">
                  <X size={14} />
                </button>
                <button type="button" className="icon sm desktop-only" data-action="toggle-inspector-desktop" title="Collapse inspector sidebar (I)" aria-label="Collapse inspector sidebar">
                  <X size={14} />
                </button>
              </div>
            </div>
            <div id="inspector" />
          </aside>
        </div>
        <StoryboardTimeline store={store} ready={Boolean(studio)} />
      </div>
      <StoryboardCommandDialogs store={store} run={studio?.runAction} />
      <dialog id="dialog" />
      {exitError && <p className="toast error" role="alert">{exitError}</p>}
      <div id="toast" className="toast" role="status" hidden />
      <input id="file-picker" type="file" hidden />
    </div>
  );
}
