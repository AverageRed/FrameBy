"use client";

import { useStore } from "zustand";
import type { createStoryboardStore } from "@/lib/storyboard/store";
import { Icon } from "./storyboard-graph";

type Store = ReturnType<typeof createStoryboardStore>;

export function SaveStatus({ store }: { store: Store }) {
  const saveState = useStore(store, (state) => state.ui.saveState);
  if (!saveState) return <span className="save-state" id="save-state" aria-live="polite" />;
  return (
    <span className="save-state" id="save-state" aria-live="polite" title={saveState}>
      <Icon name={saveState === "Saved locally" ? "check" : "clock"} />
      <span>{saveState}</span>
    </span>
  );
}

export function StoryboardToolbar({ store }: { store: Store }) {
  const mode = useStore(store, (state) => state.ui.mode);
  const linkFrom = useStore(store, (state) => state.ui.linkFrom);
  const zoom = useStore(store, (state) => state.ui.zoom);
  const canUndo = useStore(store, (state) => state.ui.canUndo);
  const canRedo = useStore(store, (state) => state.ui.canRedo);
  const leftOpen = useStore(store, (state) => state.ui.leftOpen);
  const rightOpen = useStore(store, (state) => state.ui.rightOpen);

  return (
    <div className="toolbar" id="toolbar" aria-label="Canvas toolbar">
      <button
        type="button"
        className={`icon tablet-only${leftOpen ? " active" : ""}`}
        data-action="toggle-left"
        title="Workspace panel"
        aria-label="Workspace panel"
        aria-expanded={leftOpen}
      >
        <Icon name="menu" />
      </button>
      <button
        type="button"
        className={`icon${mode === "select" && !linkFrom ? " active" : ""}`}
        data-action="select"
        title="Select"
        aria-label="Select"
      >
        <Icon name="select" />
      </button>
      <button
        type="button"
        className={`icon${mode === "hand" ? " active" : ""}`}
        data-action="hand"
        title="Pan"
        aria-label="Pan"
      >
        <Icon name="hand" />
      </button>
      <button
        type="button"
        className={`icon${linkFrom ? " active" : ""}`}
        data-action="link"
        title="Connect reference"
        aria-label="Connect reference"
      >
        <Icon name="link" />
      </button>
      <i className="divider" />
      <button type="button" data-action="add" className="control" title="Add node" aria-label="Add node">
        <Icon name="plus" />
        <span className="button-label">Add node</span>
      </button>
      <button
        type="button"
        data-action="html-reel"
        className="control"
        title="Generate animated HTML motion clip from keyframes"
        aria-label="Generate animated HTML motion clip from keyframes"
      >
        <Icon name="motion" />
        <span className="button-label">HTML motion</span>
      </button>
      <button type="button" className="icon" data-action="undo" title="Undo" aria-label="Undo" disabled={!canUndo}>
        <Icon name="undo" />
      </button>
      <button type="button" className="icon" data-action="redo" title="Redo" aria-label="Redo" disabled={!canRedo}>
        <Icon name="redo" />
      </button>
      <div className="right-tools">
        <button type="button" className="icon" data-action="zoom-out" title="Zoom out" aria-label="Zoom out">
          <Icon name="minus" />
        </button>
        <button type="button" className="zoom-number" data-action="fit" id="zoom-label" title="Fit canvas">
          {Math.round(zoom * 100)}%
        </button>
        <button type="button" className="icon" data-action="zoom-in" title="Zoom in" aria-label="Zoom in">
          <Icon name="plus" />
        </button>
        <button type="button" className="icon" data-action="fit" title="Fit all nodes" aria-label="Fit all nodes">
          <Icon name="fit" />
        </button>
        <button
          type="button"
          className={`icon mobile-only${rightOpen ? " active" : ""}`}
          data-action="toggle-inspector"
          title="Inspector"
          aria-label="Inspector"
          aria-expanded={rightOpen}
        >
          <Icon name="inspector" />
        </button>
      </div>
    </div>
  );
}
