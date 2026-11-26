"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useStore } from "zustand";
import { Columns2, Flag, Music2, ShieldCheck, SlidersHorizontal } from "lucide-react";
import { timecode } from "@/lib/storyboard/timecode";
import type { createStoryboardStore, OutlineRow } from "@/lib/storyboard/store";
import { Icon } from "./storyboard-graph";
import { StoryboardWaveform } from "./storyboard-waveform";
import { StoryboardPlayback } from "./storyboard-playback";
import { Button } from "./ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

type Store = ReturnType<typeof createStoryboardStore>;
type TimelineClip = ReturnType<Store["getState"]>["timeline"]["clips"][number];

const PX_PER_SEC = 44;

function clipWidth(seconds: number): number {
  return Math.max(110, Math.min(360, Math.round(64 + PX_PER_SEC * seconds)));
}

export function ProjectSwitcher({ store }: { store: Store }) {
  const name = useStore(store, (state) => state.outline.name);
  const projects = useStore(store, (state) => state.outline.projects);
  const currentProject = useStore(store, (state) => state.outline.currentProject);
  const [open, setOpen] = useState(false);

  return <Popover open={open} onOpenChange={setOpen}>
    <PopoverTrigger asChild>
      <button type="button" id="project-label" className="project-label" title="Switch project" disabled={!currentProject}>
        <span className="truncate">{name}</span><Icon name="chevron" />
      </button>
    </PopoverTrigger>
    <PopoverContent menu align="start" sideOffset={6} className="projects-popover">
      <div className="studio-menu" role="menu" aria-label="Projects">
        {projects.map((project) => {
          const current = project.id === currentProject;
          return <button key={project.id} type="button" role="menuitemradio" aria-checked={current}
            data-action="switch" data-id={project.id} onClick={() => setOpen(false)}>
            <Icon name="folder" /><span className="grow truncate">{project.name}</span>
          </button>;
        })}
      </div>
      <div className="projects-menu-rule" />
      <div className="studio-menu" role="menu" aria-label="Project actions">
        <button type="button" role="menuitem" data-action="new-project" onClick={() => setOpen(false)}>
          <Icon name="plus" /><span>New project</span>
        </button>
        <button type="button" role="menuitem" data-action="rename" onClick={() => setOpen(false)}>
          <Icon name="pencil" /><span>Rename current project</span>
        </button>
        <button type="button" role="menuitem" data-action="save-template" onClick={() => setOpen(false)}>
          <Icon name="frame" /><span>Save as template</span>
        </button>
        <button type="button" role="menuitem" data-action="import" onClick={() => setOpen(false)}>
          <Icon name="upload" /><span>Import project</span>
        </button>
      </div>
    </PopoverContent>
  </Popover>;
}

export function ProjectOutline({ store }: { store: Store }) {
  const outline = useStore(store, (state) => state.outline);
  const selected = useStore(store, (state) => state.selected);
  const multiSelection = useStore(store, (state) => state.multiSelection);

  function row(item: OutlineRow) {
    const active = item.id === selected || multiSelection.includes(item.id);
    return <button key={item.id} type="button" className={`outline-row ${active ? "current " : ""}${item.depth ? "child" : ""}`}
      data-multi-selected={multiSelection.includes(item.id) || undefined} aria-pressed={active} style={{ paddingLeft: 8 + Math.min(4, item.depth) * 13 }} data-action="focus" data-id={item.id}>
      <Icon name={item.icon} /><span className="grow truncate">{item.title}</span>
      {item.starred && <span className="tag star-tag" title="Universal reference — automatically connected to new shots" aria-label="Universal reference"><Icon name="star" /></span>}
      <span className="num">{item.number}</span>
    </button>;
  }

  return <div className="sidebar-body" id="outline">
    <div className="sidebar-section"><span className="section-title">Storyboard</span><span className="tiny">{outline.count}</span></div>
    {outline.frames.length ? outline.frames.map(row) : (
      <div className="outline-empty">
        <p className="tiny">Add a keyframe to start your storyboard.</p>
        <button type="button" className="control" data-action="add-key"><Icon name="plus" />Add keyframe</button>
      </div>
    )}
    {outline.references.length > 0 && <>
      <div className="sidebar-rule" />
      <div className="sidebar-section" title="Reference nodes that stay off the timeline — avatars, backgrounds, products, and logos you can connect to any shot.">
        <span className="section-title">References</span><span className="tiny">{outline.references.length}</span>
      </div>
      {outline.references.map(row)}
    </>}
  </div>;
}

export function StoryboardTimeline({ store, ready }: { store: Store; ready: boolean }) {
  const { clips, collapsed, groups, groupId, batch, musicTrack, beatMarkers, cutSweep } = useStore(store, (state) => state.timeline);
  const selected = useStore(store, (state) => state.selected);
  const multiSelection = useStore(store, (state) => state.multiSelection);
  const selectedClip = clips.find((clip) => clip.id === selected);
  const peers = selectedClip ? clips.filter((clip) => clip.groupId === selectedClip.groupId) : [];
  const selectedIndex = peers.findIndex((clip) => clip.id === selected);
  const duration = clips.reduce((sum, clip) => sum + clip.seconds, 0);
  const [activeShot, setActiveShot] = useState(-1);
  const [groupOpen, setGroupOpen] = useState(false);
  const [batchOpen, setBatchOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [showBeatRuler, setShowBeatRuler] = useState(false);
  const [trimState, setTrimState] = useState<{ id: string; seconds: number } | null>(null);
  const currentGroup = groups.find((group) => group.id === groupId);
  const draggingClip = useRef<TimelineClip | null>(null);
  const clipRefs = useRef<(HTMLDivElement | null)[]>([]);
  const batchQueueCount = batch.missingRenders + batch.missingVoiceovers + batch.stale;

  useEffect(() => {
    const onShot = (event: Event) => {
      const index = (event as CustomEvent<number>).detail;
      setActiveShot(index);
      if (!collapsed && index >= 0) clipRefs.current[index]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
    };
    window.addEventListener("frameby-playback-shot", onShot);
    return () => window.removeEventListener("frameby-playback-shot", onShot);
  }, [collapsed]);

  function startTrim(event: React.PointerEvent<HTMLSpanElement>, clip: TimelineClip) {
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const initialSeconds = clip.seconds;
    let latestSeconds = initialSeconds;

    const snapToBeat = (rawSeconds: number) => {
      const proposedEnd = clip.start + rawSeconds;
      for (const beat of beatMarkers) {
        if (Math.abs(beat - proposedEnd) <= 0.16 && beat - clip.start >= 0.25) {
          return Number((beat - clip.start).toFixed(2));
        }
      }
      return Math.round(rawSeconds * 4) / 4;
    };

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const next = Math.max(0.25, Math.min(30, snapToBeat(initialSeconds + dx / PX_PER_SEC)));
      latestSeconds = next;
      setTrimState({ id: clip.id, seconds: next });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      setTrimState(null);
      if (Math.abs(latestSeconds - initialSeconds) >= 0.01) {
        window.dispatchEvent(new CustomEvent("frameby-trim-clip", { detail: { id: clip.id, seconds: latestSeconds } }));
      }
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  }

  const sweepByPair = new Map(cutSweep.map((entry) => [`${entry.fromId}:${entry.toId}`, entry]));
  const showAudioLanes = !collapsed && (beatMarkers.length > 0 || Boolean(musicTrack?.media) || showBeatRuler);

  return <section id="timeline" aria-label="Storyboard timeline" inert={!ready}>
    <div className="time-head" id="time-head">
      <button type="button" className="timeline-toggle" data-action="toggle-timeline" id="timeline-toggle"
        aria-label="Storyboard timeline" aria-expanded={!collapsed} aria-controls="time-body" title={collapsed ? "Expand timeline" : "Collapse timeline"}>
        <Icon name="chevron" /><strong>Timeline</strong>
      </button>
      <span id="shot-count" className="tiny">{clips.length} {clips.length === 1 ? "shot" : "shots"} · {Number(duration.toFixed(2))}s</span>
      {groups.length > 0 && <Popover open={groupOpen} onOpenChange={setGroupOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="group-select" aria-label="Timeline keyframe group" title="Limit the timeline, playback, and exports to one keyframe group">
            <span className="truncate">{currentGroup ? `${currentGroup.name} · ${currentGroup.count}` : "All groups"}</span>
            <Icon name="chevron" />
          </button>
        </PopoverTrigger>
        <PopoverContent menu align="start" sideOffset={6} className="timeline-group-popover">
          <div className="studio-menu" role="menu" aria-label="Timeline keyframe group">
            <button type="button" role="menuitemradio" aria-checked={!groupId} data-action="timeline-group" data-id=""
              onClick={() => setGroupOpen(false)}>All groups</button>
            {groups.map((group) => <button key={group.id} type="button" role="menuitemradio" aria-checked={groupId === group.id}
              data-action="timeline-group" data-id={group.id} onClick={() => setGroupOpen(false)}>
              {group.name} · {group.count}
            </button>)}
          </div>
        </PopoverContent>
      </Popover>}
      {selectedClip && !collapsed && <div className="node-actions" aria-label="Reorder selected shot">
        <button type="button" className="icon sm" data-action="reorder-prev" data-id={selected} disabled={selectedIndex <= 0} title="Move selected shot earlier" aria-label="Move selected shot earlier">←</button>
        <button type="button" className="icon sm" data-action="reorder-next" data-id={selected} disabled={selectedIndex >= peers.length - 1} title="Move selected shot later" aria-label="Move selected shot later">→</button>
      </div>}
      {selectedClip && selectedClip.audioOverrun > 0.05 && <Button variant="ghost" data-action="fit-voiceover" data-id={selectedClip.id}
        aria-label="Fit selected shot to voiceover" title="Fit selected shot to voiceover"><Icon name="mic" />Fit to VO</Button>}
      <span className="grow" />
      <StoryboardPlayback clips={clips} selected={selected} musicTrack={musicTrack} />
      <Popover open={batchOpen} onOpenChange={setBatchOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className={batch.activeRunning > 0 ? "batch-trigger running" : "batch-trigger"}
            aria-label="Batch render queue" title={currentGroup ? `Batch render queue for ${currentGroup.name}` : "Batch render queue"}>
            <Icon name="spark" />
            <span className="hide-mobile">
              {batch.activeRunning > 0
                ? `Queue ${batch.activeDone}/${batch.activeTotal}`
                : batchQueueCount > 0
                  ? `Batch (${batchQueueCount})`
                  : "Batch"}
            </span>
          </Button>
        </PopoverTrigger>
        <PopoverContent menu align="end" sideOffset={6} className="batch-menu-popover">
          <div className="studio-menu" role="menu" aria-label="Batch render queue">
            {batch.activeTotal > 0 && (
              <button type="button" role="menuitem" data-action="batch-open-active" onClick={() => setBatchOpen(false)}>
                <Icon name="spark" />
                <span className="grow">Active queue ({batch.activeDone}/{batch.activeTotal})</span>
              </button>
            )}
            <button type="button" role="menuitem" data-action="batch-missing-renders" onClick={() => setBatchOpen(false)}>
              <Icon name="image" />
              <span className="grow">Render missing shots</span>
              <span className="tiny">{batch.missingRenders}</span>
            </button>
            <button type="button" role="menuitem" data-action="batch-missing-voiceovers" onClick={() => setBatchOpen(false)}>
              <Icon name="mic" />
              <span className="grow">Generate missing voiceovers</span>
              <span className="tiny">{batch.missingVoiceovers}</span>
            </button>
            <button type="button" role="menuitem" data-action="batch-stale" onClick={() => setBatchOpen(false)}>
              <Icon name="link" />
              <span className="grow">Rerender stale shots</span>
              <span className="tiny">{batch.stale}</span>
            </button>
          </div>
        </PopoverContent>
      </Popover>
      <Button variant="ghost" data-action="compare-cut" aria-label="Compare cut" title="Compare adjacent cut"><Icon name="link" /></Button>
      <Popover open={toolsOpen} onOpenChange={setToolsOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" className="timeline-tools-trigger" aria-label="Timeline tools" title="Continuity sweep, music bed, A/B cuts, beat markers, HTML reel">
            <SlidersHorizontal size={14} aria-hidden="true" /><span className="hide-mobile">Tools</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent menu align="end" sideOffset={6} className="timeline-tools-popover">
          <div className="studio-menu" role="menu" aria-label="Timeline tools">
            <button type="button" role="menuitem" data-action="cut-sweep" onClick={() => setToolsOpen(false)}>
              <ShieldCheck size={14} className="ico" /><span className="grow">Check cuts for continuity</span>
            </button>
            <button type="button" role="menuitem" data-action="music-bed" onClick={() => setToolsOpen(false)}>
              <Music2 size={14} className="ico" /><span className="grow">{musicTrack ? `Music: ${musicTrack.title}` : "Background music bed"}</span>
            </button>
            {groups.length >= 2 && (
              <button type="button" role="menuitem" data-action="compare-groups" onClick={() => setToolsOpen(false)}>
                <Columns2 size={14} className="ico" /><span className="grow">Compare groups A/B</span>
              </button>
            )}
            <button type="button" role="menuitem" data-action="html-reel" onClick={() => setToolsOpen(false)}>
              <Icon name="motion" /><span className="grow">HTML motion reel</span>
            </button>
            <button type="button" role="menuitem" data-action="animatic" onClick={() => setToolsOpen(false)}>
              <Icon name="video" /><span className="grow">Quick export animatic</span>
            </button>
            <div className="projects-menu-rule" />
            <button type="button" role="menuitemcheckbox" aria-checked={showBeatRuler || beatMarkers.length > 0} onClick={() => { setShowBeatRuler((v) => !v); setToolsOpen(false); }}>
              <Flag size={14} className="ico" /><span className="grow">{showBeatRuler ? "Hide beat marker ruler" : "Show beat marker ruler"}</span>
            </button>
          </div>
        </PopoverContent>
      </Popover>
      <Button variant="ghost" data-action="export" aria-label="Export slideshow, GIF, or folder" title="Export slideshow, GIF, or folder"><Icon name="folderExport" /></Button>
    </div>
    <div className="time-body" id="time-body" aria-hidden={collapsed} inert={collapsed ? true : undefined}>
      <div className="timeline-track-stack">
        <div className="timeline-clips-row">
          {clips.map((clip, index) => {
            const liveSeconds = trimState?.id === clip.id ? trimState.seconds : clip.seconds;
            const prev = index > 0 ? clips[index - 1] : null;
            const cutKey = prev ? `${prev.id}:${clip.id}` : "";
            const cutCheck = cutKey ? sweepByPair.get(cutKey) : undefined;
            return <Fragment key={clip.id}>
              {prev && prev.groupId === clip.groupId && (
                <div className="time-gap">
                  <button type="button" className="time-insert" data-action="insert-key" data-id={prev.id}
                    title="Insert keyframe" aria-label="Insert keyframe"><Icon name="plus" /></button>
                  {cutCheck && (
                    <button
                      type="button"
                      className={`cut-pill cut-${cutCheck.status}`}
                      data-action="inspect-cut-pair"
                      data-id={cutKey}
                      title={`${cutCheck.summary} · Click to inspect cut or wire continuity`}
                    >
                      {cutCheck.status === "pass" ? "✓" : cutCheck.status === "warn" ? "!" : "✕"}
                    </button>
                  )}
                </div>
              )}
              <div
                ref={(element) => { clipRefs.current[index] = element; }}
                className={`clip-wrap${trimState?.id === clip.id ? " trimming" : ""}`}
                style={{ width: clipWidth(liveSeconds) }}
              >
                <button
                  draggable
                  onDragStart={(event) => { draggingClip.current = clip; event.dataTransfer.setData("text/plain", clip.id); event.dataTransfer.effectAllowed = "move"; }}
                  onDragEnd={() => { draggingClip.current = null; }}
                  onDragOver={(event) => { if (draggingClip.current?.groupId === clip.groupId && draggingClip.current.id !== clip.id) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; } }}
                  onDrop={(event) => {
                    const from = draggingClip.current;
                    if (from?.groupId !== clip.groupId) return;
                    event.preventDefault();
                    draggingClip.current = null;
                    window.dispatchEvent(new CustomEvent("frameby-reorder-shot", { detail: { from: from.id, to: clip.id } }));
                  }}
                  type="button"
                  aria-pressed={selected === clip.id || multiSelection.includes(clip.id)}
                  className={`clip ${selected === clip.id || multiSelection.includes(clip.id) ? "active" : ""}${activeShot === index ? " playing" : ""}`}
                  data-action="focus"
                  data-id={clip.id}
                  data-multi-selected={multiSelection.includes(clip.id) || undefined}
                >
                  <div className="node-visual media">
                    {clip.visual.html ? <iframe sandbox="" title={`${clip.title} motion preview`} tabIndex={-1} referrerPolicy="no-referrer" srcDoc={clip.visual.html} />
                      : clip.visual.image
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img draggable={false} src={clip.visual.image} alt={clip.visual.alt ?? clip.title} />
                      : <Icon name={clip.visual.icon ?? "code"} />}
                    {clip.transition?.kind && clip.transition.kind !== "cut" && (
                      <span className="clip-trans-tag" title={`Transition: ${clip.transition.kind} (${clip.transition.duration}s)`}>
                        {clip.transition.kind === "crossfade" ? "XF" : "FB"}
                      </span>
                    )}
                  </div>
                  <div className="clip-name"><b>{clip.number}</b><span className="truncate grow">{clip.title}</span>{clip.hasAudio && <Icon name="volume" />}</div>
                  <div className="clip-timing">
                    <span>{timecode(clip.start)}</span>
                    <span>{liveSeconds}s</span>
                    {clip.audioOverrun > 0.05 && <span className="clip-overrun" title={`Voiceover overruns shot by ${clip.audioOverrun.toFixed(2)}s`}>VO +{clip.audioOverrun.toFixed(1)}s</span>}
                  </div>
                  {clip.playback.audio && <StoryboardWaveform src={clip.playback.audio} seconds={liveSeconds} />}
                </button>
                <span
                  role="separator"
                  aria-orientation="vertical"
                  aria-label={`Trim duration of ${clip.title}`}
                  title="Drag right edge to trim duration (snaps to beat markers)"
                  className="clip-trim-handle"
                  onPointerDown={(event) => startTrim(event, clip)}
                />
              </div>
              {clip.isKeyframe && index === clips.length - 1 && <button type="button" className="time-next-key" data-action="add-next-key" data-id={clip.id}
                title={`Add keyframe after ${clip.title}`} aria-label={`Add keyframe after ${clip.title}`}>
                <Icon name="plus" /><span>Next shot</span>
              </button>}
            </Fragment>;
          })}
          {!clips.some((clip) => clip.isKeyframe) && <button type="button" className="time-add" data-action="add-key"><Icon name="plus" /><span>Keyframe</span></button>}
        </div>

        {showAudioLanes && (
          <div className="timeline-audio-lanes">
            <div
              className="beat-ruler"
              title="Click to drop a beat marker (or press M during playback). Clips snap to beat markers when trimming."
              onClick={(event) => {
                if (!duration) return;
                const rect = event.currentTarget.getBoundingClientRect();
                const ratio = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
                const sec = Number((ratio * duration).toFixed(2));
                window.dispatchEvent(new CustomEvent("frameby-toggle-beat-marker", { detail: { time: sec } }));
              }}
            >
              <span className="lane-label"><Flag size={11} /> Beats ({beatMarkers.length})</span>
              {duration > 0 && beatMarkers.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  className="beat-pin"
                  style={{ left: `${Math.min(99, (sec / duration) * 100)}%` }}
                  title={`Beat at ${sec}s · click to remove`}
                  onClick={(event) => {
                    event.stopPropagation();
                    window.dispatchEvent(new CustomEvent("frameby-toggle-beat-marker", { detail: { time: sec, remove: true } }));
                  }}
                />
              ))}
            </div>
            {musicTrack?.media && (
              <button type="button" className="music-lane" data-action="music-bed" title="Configure background music bed and voiceover ducking">
                <span className="lane-label"><Music2 size={11} /> {musicTrack.title}</span>
                <span className="music-waveform"><StoryboardWaveform src={musicTrack.media} bars={48} /></span>
                <span className="tiny">Vol {Math.round(musicTrack.volume * 100)}% · Duck {Math.round(musicTrack.duckVolume * 100)}% under VO</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
    <div className="timeline-fade" aria-hidden="true" />
  </section>;
}
