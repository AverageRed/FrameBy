"use client";

import { useEffect, useState } from "react";

type Waveform = { duration: number; peaks: number[] };
const cached = new Map<string, Promise<Waveform | null>>();
let decoding: Promise<unknown> = Promise.resolve();

async function decode(src: string): Promise<Waveform | null> {
  const context = new OfflineAudioContext(1, 1, 24_000);
  const response = await fetch(src);
  if (!response.ok || Number(response.headers.get("Content-Length")) > 32 * 1024 * 1024) return null;
  const data = await response.arrayBuffer();
  if (data.byteLength > 32 * 1024 * 1024) return null;
  const audio = await context.decodeAudioData(data);
  const peaks = Array.from({ length: 120 }, () => 0);
  for (let channel = 0; channel < audio.numberOfChannels; channel++) {
    const samples = audio.getChannelData(channel);
    for (let i = 0; i < samples.length; i++) {
      const bin = Math.min(peaks.length - 1, Math.floor(i / samples.length * peaks.length));
      peaks[bin] = Math.max(peaks[bin], Math.abs(samples[i]));
    }
  }
  return { duration: audio.duration, peaks };
}

function load(src: string) {
  const previous = cached.get(src);
  if (previous) return previous;
  const next = decoding.then(() => decode(src)).catch(() => null);
  decoding = next;
  cached.set(src, next);
  if (cached.size > 48) cached.delete(cached.keys().next().value!);
  return next;
}

export function StoryboardWaveform({ src, seconds, bars = 24 }: { src: string; seconds?: number; bars?: number }) {
  const [view, setView] = useState<{ src: string; waveform: Waveform | null }>();
  useEffect(() => {
    let active = true;
    void load(src).then((waveform) => { if (active) setView({ src, waveform }); });
    return () => { active = false; };
  }, [src]);
  const waveform = view?.src === src ? view.waveform : undefined;
  if (!waveform) return null;
  const length = Math.min(1, waveform.duration / (seconds || waveform.duration));
  const factor = waveform.peaks.length / bars;
  const peaks = Array.from({ length: bars }, (_, index) => Math.max(...waveform.peaks.slice(Math.floor(index * factor), Math.floor((index + 1) * factor))));
  return <div className="clip-waveform" aria-hidden="true" style={{ width: `${100 * length}%` }}>
    {peaks.map((peak, index) => <i key={index} style={{ height: `${Math.max(9, peak * 100)}%` }}
      className={seconds && (index + 1) / bars * waveform.duration > seconds + 0.05 ? "overrun" : undefined} />)}
  </div>;
}
