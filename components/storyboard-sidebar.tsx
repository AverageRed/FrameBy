"use client";

import { useState } from "react";
import { useStore } from "zustand";
import type { createStoryboardStore, GalleryItem, PlotBoard as PlotBoardData } from "@/lib/storyboard/store";
import type { StudioController } from "./storyboard-studio";

type Store = ReturnType<typeof createStoryboardStore>;

export function MediaGallery({ store, studio }: { store: Store; studio?: StudioController }) {
  const [scope, setScope] = useState<"project" | "global">("project");
  const gallery = useStore(store, (state) => state.gallery);
  const currentProject = useStore(store, (state) => state.outline.currentProject);

  const items = scope === "project"
    ? gallery.filter((item) => item.projectId === currentProject)
    : gallery;

  function handleFocus(item: GalleryItem) {
    if (!studio) return;
    if (item.projectId === currentProject && item.nodeId) {
      studio.focusNode(item.nodeId);
    } else {
      studio.addGalleryReference(item);
    }
  }

  return (
    <div className="sidebar-body gallery-panel" id="media-gallery">
      <div className="gallery-scope" role="tablist" aria-label="Gallery scope">
        <button
          type="button"
          role="tab"
          aria-selected={scope === "project"}
          className={scope === "project" ? "active" : ""}
          onClick={() => setScope("project")}
        >
          Project
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={scope === "global"}
          className={scope === "global" ? "active" : ""}
          onClick={() => setScope("global")}
        >
          Global
        </button>
      </div>
      {items.length ? (
        <div className="gallery-grid">
          {items.map((item) => (
            <div key={item.id} className="gallery-card">
              <button
                type="button"
                className="gallery-thumb"
                title={item.projectId === currentProject && item.nodeId ? `Focus ${item.title}` : `Add ${item.title} as reference`}
                onClick={() => handleFocus(item)}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.media} alt={item.title} draggable={false} />
              </button>
              <div className="gallery-meta">
                <span className="gallery-title" title={item.title}>{item.title}</span>
                <span className="gallery-sub" title={item.projectName}>
                  {item.source === "library" ? "Library" : item.projectName}{item.badge ? ` · ${item.badge}` : ""}
                </span>
                <div className="gallery-actions">
                  {item.projectId === currentProject && item.nodeId && (
                    <button type="button" onClick={() => studio?.focusNode(item.nodeId)}>Focus</button>
                  )}
                  <button type="button" onClick={() => studio?.addGalleryReference(item)}>Use ref</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="tiny" style={{ padding: 5 }}>
          {scope === "project"
            ? "Generate or upload images in this project to see them here."
            : "No saved images across projects yet."}
        </p>
      )}
    </div>
  );
}

export function PlotBoard({ store, studio }: { store: Store; studio?: StudioController }) {
  const plot = useStore(store, (state) => state.plot);
  const projectName = useStore(store, (state) => state.outline.name);

  function update(field: keyof PlotBoardData, value: string) {
    studio?.updatePlot({ [field]: value });
  }

  return (
    <div className="sidebar-body plot-board" id="plot-board">
      <div className="sidebar-section">
        <span className="section-title">Plot board</span>
        <span className="tiny truncate" style={{ maxWidth: 110 }}>{projectName}</span>
      </div>
      <p className="plot-hint">
        Set the story background and visual theme for this project. All generated shots and variants follow this context.
      </p>
      <label className="plot-field">
        <span className="field-label">Story background</span>
        <textarea
          value={plot.background}
          maxLength={4000}
          placeholder="Premise, world, characters, and overall arc…"
          onChange={(event) => update("background", event.target.value)}
        />
      </label>
      <label className="plot-field">
        <span className="field-label">Visual theme &amp; style</span>
        <textarea
          value={plot.theme}
          maxLength={2000}
          placeholder="Color palette, lighting, cinematography, era, art direction…"
          onChange={(event) => update("theme", event.target.value)}
        />
      </label>
      <label className="plot-field">
        <span className="field-label">Key motifs &amp; continuity</span>
        <textarea
          value={plot.motifs}
          maxLength={2000}
          placeholder="Recurring props, costumes, mood, rules…"
          onChange={(event) => update("motifs", event.target.value)}
        />
      </label>
    </div>
  );
}
