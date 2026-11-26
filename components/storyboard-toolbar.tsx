"use client";

import { useStore } from "zustand";
import { Eye, Sparkles } from "lucide-react";
import type { createStoryboardStore } from "@/lib/storyboard/store";
import { Icon } from "./storyboard-graph";
import { Button } from "./ui/button";

type Store = ReturnType<typeof createStoryboardStore>;

export function SaveStatus({ store }: { store: Store }) {
  const saveState = useStore(store, (state) => state.ui.saveState);
  if (saveState === "Workspace conflict") {
    return <button className="save-state control" type="button" data-action="resolve-save-conflict">Resolve save conflict</button>;
  }
  if (!saveState) return <span className="save-state" id="save-state" aria-live="polite" />;
  const saved = saveState.startsWith("Saved");
  return (
    <span
      className={`save-state ${saved ? "saved" : "saving"}`}
      id="save-state"
      role="status"
      aria-live="polite"
      title={saveState}
    >
      <Icon name={saved ? "check" : "clock"} />
      <span className="sr-only">{saveState}</span>
    </span>
  );
}

export function StoryboardToolbar({ store, ready }: { store: Store; ready: boolean }) {
  const mode = useStore(store, (state) => state.ui.mode);
  const canUndo = useStore(store, (state) => state.ui.canUndo);
  const canRedo = useStore(store, (state) => state.ui.canRedo);
  const canvasView = useStore(store, (state) => state.ui.canvasView);
  const impactLens = useStore(store, (state) => state.ui.impactLens);
  const leftOpen = useStore(store, (state) => state.ui.leftOpen);
  const rightOpen = useStore(store, (state) => state.ui.rightOpen);
  const leftCollapsed = useStore(store, (state) => state.ui.leftCollapsed);
  const rightCollapsed = useStore(store, (state) => state.ui.rightCollapsed);
  const timelineCollapsed = useStore(store, (state) => state.timeline.collapsed);
  const zenActive = leftCollapsed && rightCollapsed && timelineCollapsed;
  return (
    <div className="toolbar" id="toolbar" aria-label="Canvas toolbar" inert={!ready}>
      <button
        type="button"
        className={`icon tablet-only${leftOpen ? " active" : ""}`}
        data-action="toggle-left"
        title="Workspace panel (W)"
        aria-label="Workspace panel"
        aria-expanded={leftOpen}
      >
        <Icon name="menu" />
      </button>
      <div className="tool-segment" role="group" aria-label="Pointer tool">
        <button
          type="button"
          className={`icon sm${mode === "select" ? " active" : ""}`}
          data-action="select"
          title="Select (V)"
          aria-label="Select"
        >
          <Icon name="select" />
        </button>
        <button
          type="button"
          className={`icon sm${mode === "hand" ? " active" : ""}`}
          data-action="hand"
          title="Pan (H)"
          aria-label="Pan"
        >
          <Icon name="hand" />
        </button>
      </div>
      <i className="divider" />
      <button type="button" data-action="add" className="control toolbar-primary-add" title="Add node (N)" aria-label="Add node">
        <Icon name="plus" />
        <span className="button-label">Add node</span>
      </button>
      <button type="button" className="icon" data-action="add-group" title="New keyframe group" aria-label="New keyframe group">
        <Icon name="frame" />
      </button>
      <button
        type="button"
        className="icon"
        data-action="tidy-layout"
        title="Align keyframes horizontally and variants vertically down (A)"
        aria-label="Align layout"
      >
        <Icon name="align" />
      </button>
      <i className="divider" />
      <button type="button" className="icon" data-action="undo" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!canUndo}>
        <Icon name="undo" />
      </button>
      <button type="button" className="icon" data-action="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!canRedo}>
        <Icon name="redo" />
      </button>

      <div className="right-tools">
        {canvasView === "graph" && (
          <button
            type="button"
            className={`icon${impactLens ? " active" : ""}`}
            data-action="toggle-impact-lens"
            aria-label="Reference Impact Lens"
            aria-pressed={impactLens}
            title="Highlight shots that depend on a reference"
          >
            {impactLens ? <Sparkles size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
          </button>
        )}
        <button
          type="button"
          className={`icon${canvasView === "cards" ? " active" : ""}`}
          data-action="toggle-canvas-view"
          title={canvasView === "cards" ? "Switch to canvas map" : "Switch to frame list"}
          aria-label={canvasView === "cards" ? "Switch to canvas map" : "Switch to frame list"}
          aria-pressed={canvasView === "cards"}
        >
          <Icon name={canvasView === "cards" ? "map" : "cards"} />
        </button>
        {canvasView === "graph" && (
          <button type="button" className="icon" data-action="fit" title="Fit all nodes (F)" aria-label="Fit all nodes">
            <Icon name="fit" />
          </button>
        )}
        <button
          type="button"
          className={`icon desktop-only${zenActive ? " active" : ""}`}
          data-action="toggle-zen"
          title="Focus mode — toggle all panels (\)"
          aria-label="Toggle all panels"
          aria-pressed={zenActive}
        >
          <Icon name="zen" />
        </button>
        <button
          type="button"
          className={`icon tablet-only toolbar-drawer${rightOpen ? " active" : ""}`}
          data-action="toggle-inspector"
          title="Inspector (I)"
          aria-label="Inspector"
          aria-expanded={rightOpen}
        >
          <Icon name="inspector" />
        </button>
      </div>
    </div>
  );
}

export function CanvasZoomControls({ store, ready }: { store: Store; ready: boolean }) {
  const zoom = useStore(store, (state) => state.ui.zoom);

  return (
    <div className="minimap-zoom" role="group" aria-label="Canvas zoom" inert={!ready}>
      <button type="button" className="icon sm" data-action="zoom-out" title="Zoom out (-)" aria-label="Zoom out">
        <Icon name="minus" />
      </button>
      <button type="button" className="zoom-number" data-action="fit" title="Fit canvas (F)">
        {Math.round(zoom * 100)}%
      </button>
      <button type="button" className="icon sm" data-action="zoom-in" title="Zoom in (+)" aria-label="Zoom in">
        <Icon name="plus" />
      </button>
    </div>
  );
}

export function BulkSelectionBar({ store }: { store: Store }) {
  const selection = useStore(store, (state) => state.multiSelection);
  if (selection.length < 2) return null;
  return (
    <div className="bulk-selection" role="group" aria-label="Bulk selection actions">
      <strong role="status">{selection.length} selected</strong>
      <Button type="button" data-action="bulk-duplicate-group"><Icon name="copy" /> Duplicate into a group</Button>
      <Button type="button" className="danger" data-action="bulk-delete" aria-label="Delete selected nodes"><Icon name="trash" /> Delete</Button>
    </div>
  );
}
