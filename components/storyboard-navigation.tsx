"use client";

import { Fragment } from "react";
import { useStore } from "zustand";
import type { createStoryboardStore, OutlineRow } from "@/lib/storyboard/store";
import { Icon } from "./storyboard-graph";
import { StoryboardPlayback } from "./storyboard-playback";
import { Button } from "./ui/button";

type Store = ReturnType<typeof createStoryboardStore>;

export function ProjectSwitcher({ store }: { store: Store }) {
  const name = useStore(store, (state) => state.outline.name);
  return <button type="button" id="project-label" className="project-label" data-action="projects" title="Switch project">
    <span className="truncate">{name}</span><Icon name="chevron" />
  </button>;
}

export function ProjectOutline({ store }: { store: Store }) {
  const outline = useStore(store, (state) => state.outline);
  const selected = useStore(store, (state) => state.selected);

  function row(item: OutlineRow) {
    return <button key={item.id} type="button" className={`outline-row ${item.id === selected ? "current " : ""}${item.depth ? "child" : ""}`}
      style={{ paddingLeft: 8 + Math.min(4, item.depth) * 13 }} data-action="focus" data-id={item.id}>
      <Icon name={item.icon} /><span className="grow truncate">{item.title}</span><span className="num">{item.number}</span>
    </button>;
  }

  return <div className="sidebar-body" id="outline">
    <div className="sidebar-section"><span className="section-title">Projects</span></div>
    {outline.projects.map((item) => <button key={item.id} type="button" className={`project-row ${item.id === outline.currentProject ? "current" : ""}`} data-action="switch" data-id={item.id}>
      <Icon name="folder" /><span className="truncate">{item.name}</span>
    </button>)}
    <div className="sidebar-rule" />
    <div className="sidebar-section"><span className="section-title">Storyboard</span><span className="tiny">{outline.count}</span></div>
    {outline.frames.length ? outline.frames.map(row) : <p className="tiny" style={{ padding: 5 }}>Add a keyframe to start.</p>}
    {outline.references.length > 0 && <>
      <div className="sidebar-rule" /><div className="sidebar-section"><span className="section-title">References</span></div>
      {outline.references.map(row)}
    </>}
  </div>;
}

export function StoryboardTimeline({ store }: { store: Store }) {
  const { clips, collapsed } = useStore(store, (state) => state.timeline);
  const selected = useStore(store, (state) => state.selected);
  const duration = clips.reduce((sum, clip) => sum + clip.seconds, 0);

  return <section id="timeline" aria-label="Storyboard timeline">
    <div className="time-head" id="time-head">
      <button type="button" className="timeline-toggle" data-action="toggle-timeline" id="timeline-toggle"
        aria-expanded={!collapsed} aria-controls="time-body" title={collapsed ? "Expand timeline" : "Collapse timeline"}>
        <Icon name="chevron" /><strong>Storyboard timeline</strong>
      </button>
      <span id="shot-count" className="tiny">{clips.length} {clips.length === 1 ? "shot" : "shots"} · {Number(duration.toFixed(2))}s</span>
      <span className="grow" />
      <StoryboardPlayback clips={clips} />
      <Button variant="ghost" data-action="html-reel" aria-label="Generate HTML motion reel" title="Generate HTML motion reel"><Icon name="motion" /></Button>
      <Button variant="ghost" data-action="compare-cut" aria-label="Compare cut" title="Compare cut"><Icon name="link" /></Button>
      <Button variant="ghost" data-action="animatic" aria-label="Export animatic" title="Export animatic"><Icon name="video" /></Button>
    </div>
    <div className="time-body" id="time-body" hidden={collapsed}>
      {clips.map((clip, index) => <Fragment key={clip.id}>
        {index > 0 && <button type="button" className="time-insert" data-action="inbetween" data-id={clips[index - 1].id}
          title="Insert in-between" aria-label="Insert in-between"><Icon name="plus" /></button>}
        <button type="button" className={`clip ${selected === clip.id ? "active" : ""}`} data-action="focus" data-id={clip.id}>
          <div className="node-visual media">{clip.visual.image
            // Data URLs and imported images form part of the portable storyboard.
            // eslint-disable-next-line @next/next/no-img-element
            ? <img draggable={false} src={clip.visual.image} alt={clip.visual.alt ?? clip.title} />
            : <Icon name={clip.visual.icon ?? "code"} />}</div>
          <div className="clip-name"><b>{clip.number}</b><span className="truncate grow">{clip.title}</span>{clip.hasAudio && <Icon name="volume" />}</div>
        </button>
      </Fragment>)}
      <button type="button" className="time-add" data-action="add-key"><Icon name="plus" /><span>Keyframe</span></button>
    </div>
  </section>;
}
