"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw, SkipBack, SkipForward, Volume2, VolumeX, X } from "lucide-react";
import type { TimelineView } from "@/lib/storyboard/store";
import { Icon } from "./storyboard-graph";
import { Button } from "./ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "./ui/context-menu";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "./ui/popover";

type Clip = TimelineView["clips"][number];

export function StoryboardPlayback({ clips }: { clips: Clip[] }) {
  const [queue, setQueue] = useState<Clip[] | null>(null);

  return (
    <Popover open={queue !== null} onOpenChange={(open) => setQueue(open && clips.length ? clips : null)}>
      <PopoverTrigger asChild>
        <Button className="play" disabled={!clips.length} aria-label="Play storyboard">
          <Icon name="play" /><span>Play storyboard</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="playback-popover" side="top" align="end" aria-labelledby="playback-title">
        {queue && <PlaybackPlayer clips={queue} />}
      </PopoverContent>
    </Popover>
  );
}

function PlaybackPlayer({ clips }: { clips: Clip[] }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [ended, setEnded] = useState(false);
  const [restart, setRestart] = useState(0);
  const [menuContainer, setMenuContainer] = useState<HTMLDivElement | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const remaining = useRef<{ shot: string; duration: number } | null>(null);
  const clip = clips[index];
  const shot = `${index}:${restart}`;

  useEffect(() => {
    const element = video.current;
    const voice = audio.current;
    if (!playing) {
      element?.pause();
      voice?.pause();
      return;
    }

    void element?.play().catch(() => {});
    if (voice) {
      voice.currentTime = 0;
      void voice.play().catch(() => {});
    }
    const start = performance.now();
    const duration = remaining.current?.shot === shot ? remaining.current.duration : clip.seconds * 1000;
    let advanced = false;
    const timer = window.setTimeout(() => {
      advanced = true;
      remaining.current = null;
      if (index < clips.length - 1) {
        setIndex(index + 1);
      } else {
        setEnded(true);
        setPlaying(false);
      }
    }, duration);

    return () => {
      window.clearTimeout(timer);
      if (!advanced) remaining.current = { shot, duration: Math.max(0, duration - (performance.now() - start)) };
    };
  }, [clip, clips.length, index, playing, shot]);

  function seek(next: number) {
    if (next === index) return;
    setIndex(next);
    setEnded(false);
  }

  function replay() {
    setRestart((value) => value + 1);
    setIndex(0);
    setEnded(false);
    setPlaying(true);
  }

  function toggle() {
    if (ended) replay();
    else setPlaying(!playing);
  }

  const nextDisabled = index === clips.length - 1;
  const transportLabel = playing ? "Pause" : ended ? "Replay" : "Play";
  const transportIcon = playing ? "pause" : "play";

  return (
    <div ref={setMenuContainer}>
      <div className="playback-head">
        <h2 id="playback-title">Storyboard playback</h2>
        <PopoverClose asChild>
          <Button variant="ghost" aria-label="Close playback"><X size={16} /></Button>
        </PopoverClose>
      </div>
      <ContextMenu modal={false}>
        <ContextMenuTrigger asChild>
          <div className="playback-preview" tabIndex={0} aria-label="Playback preview. Open the context menu for playback controls.">
            <div className="player" key={shot}>
              {clip.playback.video ? <video ref={video} src={clip.playback.video} controls muted={muted} playsInline preload="metadata" />
                : clip.playback.html ? <iframe sandbox="" title={clip.title} tabIndex={-1} referrerPolicy="no-referrer" srcDoc={clip.playback.html} />
                  : clip.playback.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={clip.playback.image} alt={clip.title} draggable={false} />
                  ) : <span className="playback-placeholder">{clip.title}</span>}
              {clip.playback.audio && <audio ref={audio} src={clip.playback.audio} muted={muted} preload="auto" />}
            </div>
            <div className="playback-controls">
              <span className="tiny grow truncate" aria-live="polite">{String(index + 1).padStart(2, "0")} / {clips.length} · {clip.title}</span>
              <Button variant="ghost" aria-label={muted ? "Unmute audio" : "Mute audio"} onClick={() => setMuted(!muted)}>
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
          <ContextMenuItem onSelect={() => setMuted(!muted)}>{muted ? <Volume2 size={15} /> : <VolumeX size={15} />}{muted ? "Unmute audio" : "Mute audio"}</ContextMenuItem>
          <ContextMenuItem disabled={nextDisabled} onSelect={() => seek(index + 1)}><SkipForward size={15} />Next shot</ContextMenuItem>
          {!ended && <ContextMenuItem onSelect={replay}><RotateCcw size={15} />Replay from start</ContextMenuItem>}
        </ContextMenuContent>
      </ContextMenu>
    </div>
  );
}
