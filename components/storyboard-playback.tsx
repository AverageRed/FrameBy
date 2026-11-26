"use client";

import { useEffect, useRef, useState } from "react";
import { Captions, Maximize2, Minimize2, Repeat, RotateCcw, Shield, SkipBack, SkipForward, Volume2, VolumeX, X } from "lucide-react";
import { timecode } from "@/lib/storyboard/timecode";
import type { TimelineView } from "@/lib/storyboard/store";
import type { MusicTrack } from "@/lib/storyboard/types";
import { Icon } from "./storyboard-graph";
import { Button } from "./ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "./ui/context-menu";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "./ui/popover";

type Clip = TimelineView["clips"][number];
const SPEEDS = [0.5, 1, 1.25, 1.5, 2] as const;
type SafeZoneMode = "off" | "16:9" | "9:16";

function cameraMoveClass(move?: string): string {
  const slug = String(move || "").toLowerCase().replace(/[^a-z]+/g, "-");
  return slug && slug !== "static" ? `mv-${slug}` : "";
}

export function StoryboardPlayback({
  clips,
  selected,
  musicTrack,
}: {
  clips: Clip[];
  selected: string;
  musicTrack?: MusicTrack | null;
}) {
  const [queue, setQueue] = useState<{ clips: Clip[]; start: number } | null>(null);
  const [theater, setTheater] = useState(false);

  return (
    <>
      <Popover
        open={queue !== null && !theater}
        onOpenChange={(open) => {
          if (open && clips.length) {
            setTheater(false);
            setQueue({ clips, start: Math.max(0, clips.findIndex((clip) => clip.id === selected)) });
          } else if (!theater) {
            setQueue(null);
          }
        }}
      >
        <PopoverTrigger asChild>
          <Button className="play" disabled={!clips.length} aria-label="Play storyboard">
            <Icon name="play" /><span>Play storyboard</span>
          </Button>
        </PopoverTrigger>
        <PopoverContent
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.target as HTMLElement | null)?.querySelector<HTMLElement>(".playback-preview")?.focus();
          }}
          className="playback-popover"
          side="top"
          align="end"
          aria-labelledby="playback-title"
        >
          {queue && !theater && (
            <PlaybackPlayer
              clips={queue.clips}
              start={queue.start}
              musicTrack={musicTrack ?? null}
              theater={false}
              onToggleTheater={() => setTheater(true)}
              onClose={() => { setTheater(false); setQueue(null); }}
            />
          )}
        </PopoverContent>
      </Popover>

      {queue && theater && (
        <div className="theater-overlay" role="dialog" aria-modal="true" aria-label="Director presentation theater">
          <div className="theater-shell">
            <PlaybackPlayer
              clips={queue.clips}
              start={queue.start}
              musicTrack={musicTrack ?? null}
              theater
              onToggleTheater={() => setTheater(false)}
              onClose={() => { setTheater(false); setQueue(null); }}
            />
          </div>
        </div>
      )}
    </>
  );
}

function PlaybackPlayer({
  clips,
  start,
  musicTrack,
  theater,
  onToggleTheater,
  onClose,
}: {
  clips: Clip[];
  start: number;
  musicTrack: MusicTrack | null;
  theater: boolean;
  onToggleTheater: () => void;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(start);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [offset, setOffset] = useState(0);
  const [seekVersion, setSeekVersion] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [loop, setLoop] = useState(false);
  const [captions, setCaptions] = useState(true);
  const [safeZone, setSafeZone] = useState<SafeZoneMode>(() => (clips[start]?.ratio === "9:16" ? "9:16" : "off"));
  const [menuContainer, setMenuContainer] = useState<HTMLDivElement | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const music = useRef<HTMLAudioElement>(null);
  const position = useRef(0);
  const clip = clips[index] ?? clips[0];
  const shot = `${index}:${seekVersion}`;
  const starts = clips.map((item) => item.start);
  const duration = starts[clips.length - 1] + clips[clips.length - 1].seconds;

  useEffect(() => {
    window.dispatchEvent(new CustomEvent("frameby-playback-shot", { detail: index }));
  }, [index]);

  useEffect(() => () => {
    window.dispatchEvent(new CustomEvent("frameby-playback-shot", { detail: -1 }));
  }, []);

  // Automatic music ducking under shot voiceover
  useEffect(() => {
    const musicEl = music.current;
    if (!musicEl || !musicTrack?.media) return;
    const baseVol = musicTrack.volume ?? 0.35;
    const duckVol = musicTrack.duckVolume ?? 0.12;
    const updateDuck = () => {
      const vo = audio.current;
      const voActive = Boolean(playing && clip.playback.audio && vo && !vo.paused && !vo.ended);
      musicEl.volume = muted ? 0 : voActive ? duckVol : baseVol;
    };
    musicEl.playbackRate = speed;
    const vo = audio.current;
    vo?.addEventListener("play", updateDuck);
    vo?.addEventListener("pause", updateDuck);
    vo?.addEventListener("ended", updateDuck);
    updateDuck();
    if (playing) {
      const targetTime = Math.max(0, (musicTrack.offset ?? 0) + starts[index] + position.current);
      if (Number.isFinite(musicEl.duration) && musicEl.duration > 0) {
        const wrapped = targetTime % musicEl.duration;
        if (Math.abs(musicEl.currentTime - wrapped) > 0.35) musicEl.currentTime = wrapped;
      }
      void musicEl.play().catch(() => {});
    } else {
      musicEl.pause();
    }
    return () => {
      vo?.removeEventListener("play", updateDuck);
      vo?.removeEventListener("pause", updateDuck);
      vo?.removeEventListener("ended", updateDuck);
    };
  }, [clip.playback.audio, index, musicTrack, muted, playing, speed, starts]);

  useEffect(() => {
    const elements = [video.current, audio.current].filter((element) => element !== null);
    const align = (element: HTMLMediaElement) => {
      element.playbackRate = speed;
      const target = Math.min(position.current, Number.isFinite(element.duration) ? element.duration : Infinity);
      if (Math.abs(element.currentTime - target) > 0.1) element.currentTime = target;
    };
    for (const element of elements) {
      align(element);
      if (playing) void element.play().catch(() => {});
      else element.pause();
    }
    if (!playing) return;
    const initial = position.current;
    const startAt = performance.now();
    const elapsed = () => Math.min(clip.seconds, initial + ((performance.now() - startAt) / 1000) * speed);
    const pulse = window.setInterval(() => {
      position.current = elapsed();
      setOffset(position.current);
    }, 50);
    const timer = window.setTimeout(() => {
      if (index < clips.length - 1) {
        position.current = 0;
        setOffset(0);
        setIndex(index + 1);
      } else if (loop) {
        position.current = 0;
        setOffset(0);
        setIndex(0);
        setSeekVersion((v) => v + 1);
      } else {
        position.current = clip.seconds;
        setOffset(clip.seconds);
        setEnded(true);
        setPlaying(false);
      }
    }, Math.max(0, (clip.seconds - initial) / speed) * 1000);
    return () => {
      window.clearTimeout(timer);
      window.clearInterval(pulse);
      for (const element of elements) element.pause();
    };
  }, [clip.seconds, clips.length, index, loop, playing, shot, speed]);

  function seek(next: number, nextOffset = 0) {
    position.current = nextOffset;
    setOffset(nextOffset);
    setIndex(next);
    setSeekVersion((value) => value + 1);
    setEnded(false);
  }

  function scrub(value: number) {
    const next = starts.findLastIndex((startAt) => startAt <= value);
    seek(Math.max(0, next), value - starts[Math.max(0, next)]);
  }

  function replay() {
    seek(0);
    setPlaying(true);
  }

  function toggle() {
    if (ended) replay();
    else setPlaying(!playing);
  }

  function cycleSpeed() {
    const idx = SPEEDS.indexOf(speed as (typeof SPEEDS)[number]);
    setSpeed(SPEEDS[(idx + 1) % SPEEDS.length]);
  }

  function cycleSafeZone() {
    setSafeZone((current) => (current === "off" ? "16:9" : current === "16:9" ? "9:16" : "off"));
  }

  const nextDisabled = index === clips.length - 1;
  const transportLabel = playing ? "Pause" : ended ? "Replay" : "Play";
  const transportIcon = playing ? "pause" : "play";
  const transKind = clip.transition?.kind || "cut";
  const transDur = clip.transition?.duration || 0.4;
  const moveCls = cameraMoveClass(clip.cameraMove);

  return (
    <div
      ref={setMenuContainer}
      className={theater ? "playback-theater-body" : undefined}
      onKeyDown={(event) => {
        if (event.altKey || event.ctrlKey || event.metaKey || (event.target as HTMLElement).closest("input,video,[role=menu]")) return;
        const lower = event.key.toLowerCase();
        if (event.key === "Escape" && theater) { event.preventDefault(); onToggleTheater(); return; }
        if (event.code === "Space" && !(event.target as HTMLElement).closest("button")) { event.preventDefault(); if (!event.repeat) toggle(); }
        if (event.key === "ArrowLeft" && index > 0) { event.preventDefault(); seek(index - 1); }
        if (event.key === "ArrowRight" && !nextDisabled) { event.preventDefault(); seek(index + 1); }
        if (lower === "j") { event.preventDefault(); scrub(Math.max(0, starts[index] + offset - 1)); }
        if (lower === "k" && !event.repeat) { event.preventDefault(); toggle(); }
        if (lower === "l") {
          event.preventDefault();
          if (!playing) setPlaying(true);
          else cycleSpeed();
        }
        if (lower === "c" && !event.repeat) { event.preventDefault(); setCaptions((v) => !v); }
        if (lower === "m" && !event.repeat) {
          event.preventDefault();
          if (event.shiftKey) setMuted((value) => !value);
          else {
            const currentSec = Number((starts[index] + position.current).toFixed(2));
            window.dispatchEvent(new CustomEvent("frameby-toggle-beat-marker", { detail: { time: currentSec } }));
          }
        }
      }}
    >
      <div className="playback-head">
        <h2 id="playback-title">{theater ? "Director presentation" : "Storyboard playback"}</h2>
        <div className="playback-dots" role="group" aria-label="Shot progress">
          {clips.map((item, dot) => (
            <button
              key={item.id}
              type="button"
              className={dot === index ? "active" : ""}
              aria-label={`Go to shot ${dot + 1}`}
              aria-current={dot === index ? "step" : undefined}
              onClick={() => seek(dot)}
            />
          ))}
        </div>
        <Button variant="ghost" aria-label={theater ? "Exit theater mode" : "Fullscreen theater mode"} title={theater ? "Exit theater mode (Esc)" : "Fullscreen theater mode"} onClick={onToggleTheater}>
          {theater ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
        </Button>
        {theater ? (
          <Button variant="ghost" aria-label="Close playback" onClick={onClose}><X size={16} /></Button>
        ) : (
          <PopoverClose asChild>
            <Button variant="ghost" aria-label="Close playback"><X size={16} /></Button>
          </PopoverClose>
        )}
      </div>
      <ContextMenu modal={false}>
        <ContextMenuTrigger asChild>
          <div className="playback-preview" tabIndex={0} aria-label="Playback preview. Open the context menu for playback controls.">
            <div
              className={`player${transKind !== "cut" ? ` trans-${transKind}` : ""}${theater ? " theater-stage" : ""}`}
              key={shot}
              style={{
                "--trans-dur": `${transDur}s`,
                "--shot-dur": `${Math.max(0.5, clip.seconds / speed)}s`,
              } as React.CSSProperties}
            >
              {clip.playback.video ? (
                <video ref={video} src={clip.playback.video} muted={muted} playsInline preload="metadata" />
              ) : clip.playback.html ? (
                <iframe sandbox="" title={clip.title} tabIndex={-1} referrerPolicy="no-referrer" srcDoc={clip.playback.html} />
              ) : clip.playback.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={clip.playback.image} alt={clip.title} draggable={false} className={moveCls || undefined} />
              ) : (
                <span className="playback-placeholder">{clip.title}</span>
              )}
              {safeZone !== "off" && (
                <div className={`safe-zone-overlay safe-${safeZone.replace(":", "-")}`} aria-label={`${safeZone} safe area guide`}>
                  {safeZone === "16:9" ? (
                    <>
                      <div className="safe-action-box" />
                      <div className="safe-title-box"><span>16:9 Title Safe</span></div>
                    </>
                  ) : (
                    <>
                      <div className="safe-reels-top">Top UI / Notch</div>
                      <div className="safe-reels-right">Likes / CTA</div>
                      <div className="safe-reels-bottom">Reels / TikTok Caption Zone</div>
                    </>
                  )}
                </div>
              )}
              {captions && clip.speechText?.trim() && (
                <div className="playback-captions" aria-live="polite">
                  <span>{clip.speechText.trim()}</span>
                </div>
              )}
              {clip.playback.audio && <audio ref={audio} src={clip.playback.audio} muted={muted} preload="auto" />}
              {musicTrack?.media && <audio ref={music} src={musicTrack.media} muted={muted} loop preload="auto" />}
            </div>
            <label className="playback-scrub">
              <input
                type="range"
                min={0}
                max={duration}
                step="any"
                value={starts[index] + offset}
                aria-label="Storyboard position"
                aria-valuetext={timecode(starts[index] + offset)}
                onChange={(event) => scrub(event.target.valueAsNumber)}
              />
              <output>{timecode(starts[index] + offset)} / {timecode(duration)}</output>
            </label>
            <div className="playback-controls">
              <span className="tiny grow truncate" aria-live="polite">
                {String(index + 1).padStart(2, "0")} / {clips.length} · {clip.title}
                {clip.cameraMove && clip.cameraMove !== "Static" ? ` · ${clip.cameraMove}` : ""}
              </span>
              <Button variant="ghost" aria-label="Playback speed" title="Cycle playback speed (L)" onClick={cycleSpeed}>
                <span className="tiny">{speed}x</span>
              </Button>
              <Button variant="ghost" aria-pressed={loop} className={loop ? "active" : undefined} aria-label="Loop playback" title="Loop playback" onClick={() => setLoop((v) => !v)}>
                <Repeat size={14} />
              </Button>
              <Button variant="ghost" aria-pressed={captions} className={captions ? "active" : undefined} aria-label="Toggle captions" title="Toggle live captions (C)" onClick={() => setCaptions((v) => !v)}>
                <Captions size={15} />
              </Button>
              <Button variant="ghost" aria-pressed={safeZone !== "off"} className={safeZone !== "off" ? "active" : undefined} aria-label="Toggle safe-zone guides" title={`Safe-zone guide: ${safeZone}`} onClick={cycleSafeZone}>
                <Shield size={14} /><span className="tiny">{safeZone === "off" ? "Safe" : safeZone}</span>
              </Button>
              <Button variant="ghost" aria-label="Export slideshow or GIF" title="Export slideshow, GIF, or folder" onClick={() => window.dispatchEvent(new CustomEvent("frameby-export-modal"))}>
                <Icon name="folderExport" />
              </Button>
              <Button variant="ghost" aria-label={muted ? "Unmute audio" : "Mute audio"} title="Mute / unmute (Shift+M)" onClick={() => setMuted(!muted)}>
                {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </Button>
              <Button variant="ghost" aria-label="Previous shot" disabled={index === 0} onClick={() => seek(index - 1)}><SkipBack size={15} /></Button>
              <Button aria-label={transportLabel} onClick={toggle}><Icon name={transportIcon} />{transportLabel}</Button>
              <Button variant="ghost" aria-label="Next shot" disabled={nextDisabled} onClick={() => seek(index + 1)}><SkipForward size={15} /></Button>
            </div>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent container={menuContainer}>
          <ContextMenuItem disabled={index === 0} onSelect={() => seek(index - 1)}><SkipBack size={15} />Previous shot</ContextMenuItem>
          <ContextMenuItem onSelect={toggle}><Icon name={transportIcon} />{transportLabel}</ContextMenuItem>
          <ContextMenuItem onSelect={cycleSpeed}>Speed ({speed}x)</ContextMenuItem>
          <ContextMenuItem onSelect={() => setLoop((v) => !v)}><Repeat size={15} />{loop ? "Disable loop" : "Loop playback"}</ContextMenuItem>
          <ContextMenuItem onSelect={() => setCaptions((v) => !v)}><Captions size={15} />{captions ? "Hide captions" : "Show captions"}</ContextMenuItem>
          <ContextMenuItem onSelect={cycleSafeZone}><Shield size={15} />Safe zone ({safeZone})</ContextMenuItem>
          <ContextMenuItem onSelect={onToggleTheater}>{theater ? <Minimize2 size={15} /> : <Maximize2 size={15} />}{theater ? "Exit theater" : "Theater mode"}</ContextMenuItem>
          <ContextMenuItem onSelect={() => setMuted(!muted)}>{muted ? <Volume2 size={15} /> : <VolumeX size={15} />}{muted ? "Unmute audio" : "Mute audio"}</ContextMenuItem>
          <ContextMenuItem disabled={nextDisabled} onSelect={() => seek(index + 1)}><SkipForward size={15} />Next shot</ContextMenuItem>
          {!ended && <ContextMenuItem onSelect={replay}><RotateCcw size={15} />Replay from start</ContextMenuItem>}
        </ContextMenuContent>
      </ContextMenu>
    </div>
  );
}
