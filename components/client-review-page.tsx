"use client";

import { FramebyLogo } from "@/components/frameby-logo";
import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from "react";
import { CheckCircle2, AlertTriangle, MessageSquare, Play, Pause, SkipBack, SkipForward, Volume2, VolumeX } from "lucide-react";
import type { MusicTrack, ReviewComment, ReviewCommentStatus, ShotTransition } from "@/lib/storyboard/types";

type ReviewShot = {
  id: string;
  number: string;
  title: string;
  camera: string;
  cameraMove: string;
  transition: ShotTransition;
  ratio: string;
  seconds: number;
  prompt: string;
  speechText: string;
  image: string;
  video: string;
  html: string;
  audio: string;
};

type ReviewPayload = {
  ok: boolean;
  error?: string;
  share?: {
    token: string;
    label: string;
    groupId: string | null;
    groupName: string | null;
    projectId: string;
    projectName: string;
    theme: string;
    musicTrack: MusicTrack | null;
  };
  shots?: ReviewShot[];
  comments?: ReviewComment[];
};

export function ClientReviewPage({ shareToken }: { shareToken: string }) {
  const [data, setData] = useState<ReviewPayload | null>(null);
  const [loadedToken, setLoadedToken] = useState<string | null>(null);
  const loading = loadedToken !== shareToken;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [authorName, setAuthorName] = useState("Client reviewer");
  const [body, setBody] = useState("");
  const [pin, setPin] = useState<{ x: number; y: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const voiceRef = useRef<HTMLAudioElement>(null);
  const musicRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/reviews/${encodeURIComponent(shareToken)}`, { cache: "no-store" })
      .then((res) => res.json())
      .then((json: ReviewPayload) => { if (active) setData(json); })
      .catch(() => { if (active) setData({ ok: false, error: "Could not load review." }); })
      .finally(() => { if (active) setLoadedToken(shareToken); });
    return () => { active = false; };
  }, [shareToken]);

  const shots = data?.shots ?? [];
  const shot = shots[index];
  const comments = data?.comments ?? [];
  const shotComments = shot ? comments.filter((c) => c.nodeId === shot.id) : [];

  useEffect(() => {
    if (!playing || !shot) return;
    const voice = voiceRef.current;
    const music = musicRef.current;
    if (voice && shot.audio) {
      voice.currentTime = 0;
      void voice.play().catch(() => {});
    }
    if (music && data?.share?.musicTrack?.media) {
      music.volume = shot.audio ? (data.share.musicTrack.duckVolume ?? 0.12) : (data.share.musicTrack.volume ?? 0.35);
      void music.play().catch(() => {});
    }
    const timer = window.setTimeout(() => {
      if (index + 1 < shots.length) setIndex((prev) => prev + 1);
      else setPlaying(false);
    }, Math.max(0.5, shot.seconds) * 1000);
    return () => {
      window.clearTimeout(timer);
      voice?.pause();
    };
  }, [playing, index, shot, shots.length, data?.share?.musicTrack]);

  useEffect(() => {
    if (!playing) musicRef.current?.pause();
  }, [playing]);

  async function submitComment(status: ReviewCommentStatus, event?: FormEvent) {
    event?.preventDefault();
    if (!shot || submitting) return;
    if (status === "comment" && !body.trim()) return;
    setSubmitting(true);
    setFeedback("");
    try {
      const res = await fetch(`/api/reviews/${encodeURIComponent(shareToken)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nodeId: shot.id,
          authorName: authorName.trim() || "Client reviewer",
          body: body.trim(),
          pinX: pin?.x ?? null,
          pinY: pin?.y ?? null,
          status,
        }),
      });
      const json = (await res.json()) as { ok: boolean; comment?: ReviewComment; error?: string };
      if (!res.ok || !json.ok || !json.comment) throw new Error(json.error || "Failed to post feedback.");
      setData((prev) => prev ? { ...prev, comments: [...(prev.comments ?? []), json.comment!] } : prev);
      setBody("");
      setPin(null);
      setFeedback(status === "approved" ? "Marked shot approved." : status === "changes_requested" ? "Requested changes on shot." : "Comment pinned.");
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : "Could not send feedback.");
    } finally {
      setSubmitting(false);
    }
  }

  function onStageClick(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    setPin({
      x: Number(((event.clientX - rect.left) / rect.width).toFixed(3)),
      y: Number(((event.clientY - rect.top) / rect.height).toFixed(3)),
    });
  }

  if (loading) {
    return <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", background: "#101016", color: "#e5e3f1" }}>Loading review…</main>;
  }
  if (!data?.ok || !data.share || !shots.length) {
    return (
      <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", background: "#101016", color: "#e5e3f1", padding: 24 }}>
        <div style={{ maxWidth: 420, textAlign: "center" }}>
          <h1 style={{ fontSize: 20, marginBottom: 8 }}>Review link unavailable</h1>
          <p style={{ color: "#9b97b0", fontSize: 14 }}>{data?.error || "This review link has been revoked or contains no shots."}</p>
        </div>
      </main>
    );
  }

  return (
    <div style={{ minHeight: "100dvh", background: "#0f0f15", color: "#f1effa", fontFamily: "system-ui, -apple-system, sans-serif", display: "grid", gridTemplateRows: "auto 1fr" }}>
      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 20px", borderBottom: "1px solid #262535", background: "#15151e", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <FramebyLogo />
          <strong>{data.share.projectName}</strong>
          {data.share.groupName && <span style={{ fontSize: 12, color: "#b4a2ff", background: "#232036", padding: "2px 8px", borderRadius: 99 }}>{data.share.groupName}</span>}
          <span style={{ fontSize: 12, color: "#8e8aa5" }}>· {data.share.label}</span>
        </div>
        <span style={{ fontSize: 12, color: "#8e8aa5" }}>Read-only client review</span>
      </header>

      <div className="review-layout">
        <section className="review-stage" style={{ padding: 20 }}>
          <div style={{ display: "grid", placeItems: "center" }}>
            <div
              onClick={onStageClick}
              title="Click anywhere on the frame to pin a comment location"
              style={{
                position: "relative",
                width: "min(860px, 100%)",
                aspectRatio: shot.ratio.replace(":", " / "),
                background: "#09090e",
                borderRadius: 12,
                border: "1px solid #2c2b3d",
                overflow: "hidden",
                cursor: "crosshair",
                display: "grid",
                placeItems: "center",
              }}
            >
              {shot.video ? (
                <video src={shot.video} controls={false} muted={muted} autoPlay={playing} playsInline style={{ width: "100%", height: "100%", objectFit: "contain" }} />
              ) : shot.html ? (
                <iframe sandbox="" title={shot.title} srcDoc={shot.html} style={{ width: "100%", height: "100%", border: 0, pointerEvents: "none" }} />
              ) : shot.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={shot.image} alt={shot.title} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
              ) : (
                <span style={{ color: "#8e8aa5" }}>{shot.title}</span>
              )}
              {shotComments.map((c, idx) =>
                c.pinX != null && c.pinY != null ? (
                  <span
                    key={c.id}
                    title={`${c.authorName}: ${c.body}`}
                    style={{
                      position: "absolute",
                      left: `${c.pinX * 100}%`,
                      top: `${c.pinY * 100}%`,
                      transform: "translate(-50%, -50%)",
                      width: 24,
                      height: 24,
                      borderRadius: "50%",
                      background: c.resolved ? "#34d399" : c.status === "changes_requested" ? "#f87171" : "#b4a2ff",
                      color: "#111",
                      fontSize: 11,
                      fontWeight: 700,
                      display: "grid",
                      placeItems: "center",
                      border: "2px solid #fff",
                    }}
                  >
                    {idx + 1}
                  </span>
                ) : null,
              )}
              {pin && (
                <span
                  style={{
                    position: "absolute",
                    left: `${pin.x * 100}%`,
                    top: `${pin.y * 100}%`,
                    transform: "translate(-50%, -50%)",
                    width: 18,
                    height: 18,
                    borderRadius: "50%",
                    border: "2px solid #fde047",
                    background: "rgba(253,224,71,0.35)",
                  }}
                />
              )}
              {shot.speechText && (
                <div style={{ position: "absolute", left: 16, right: 16, bottom: 14, textAlign: "center", pointerEvents: "none" }}>
                  <span style={{ background: "rgba(10,10,16,0.78)", padding: "4px 12px", borderRadius: 6, fontSize: 13 }}>{shot.speechText}</span>
                </div>
              )}
            </div>
          </div>

          <div className="review-controls" style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center" }}>
            <button type="button" aria-label="Previous shot" title="Previous shot" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} style={btnStyle}><SkipBack size={15} /></button>
            <button type="button" aria-label={playing ? "Pause" : "Play animatic"} title={playing ? "Pause" : "Play animatic"} onClick={() => setPlaying((p) => !p)} style={{ ...btnStyle, background: "#b4a2ff", color: "#141022", borderColor: "#b4a2ff" }}>
              {playing ? <Pause size={15} /> : <Play size={15} />} {playing ? "Pause" : <>Play<span className="review-play-label"> animatic</span></>}
            </button>
            <button type="button" aria-label="Next shot" title="Next shot" onClick={() => setIndex((i) => Math.min(shots.length - 1, i + 1))} disabled={index >= shots.length - 1} style={btnStyle}><SkipForward size={15} /></button>
            <button type="button" aria-label={muted ? "Unmute" : "Mute"} title={muted ? "Unmute" : "Mute"} onClick={() => setMuted((m) => !m)} style={btnStyle}>{muted ? <VolumeX size={15} /> : <Volume2 size={15} />}</button>
            <span className="review-position" style={{ fontSize: 13, color: "#9b97b0", marginLeft: 8 }}>{shot.number} / {shots.length} · {shot.title} ({shot.seconds}s)</span>
          </div>

          <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
            {shots.map((item, i) => {
              const unresolved = comments.filter((c) => c.nodeId === item.id && !c.resolved).length;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => { setIndex(i); setPin(null); }}
                  style={{
                    minWidth: 136,
                    padding: 8,
                    borderRadius: 8,
                    border: i === index ? "1.5px solid #b4a2ff" : "1px solid #2b293a",
                    background: i === index ? "#1e1c2e" : "#151520",
                    color: "#f1effa",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#9b97b0" }}>
                    <span>{item.number} · {item.seconds}s</span>
                    {unresolved > 0 && <span style={{ color: "#fbbf24" }}>{unresolved} note{unresolved === 1 ? "" : "s"}</span>}
                  </div>
                  <div style={{ fontSize: 12, fontWeight: 600, marginTop: 3, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{item.title}</div>
                </button>
              );
            })}
          </div>
          {shot.audio && <audio ref={voiceRef} src={shot.audio} muted={muted} preload="auto" />}
          {data.share.musicTrack?.media && <audio ref={musicRef} src={data.share.musicTrack.media} muted={muted} loop preload="auto" />}
        </section>

        <aside className="review-feedback" style={{ background: "#14141d", padding: 16, display: "grid", gridTemplateRows: "auto 1fr auto", gap: 12 }}>
          <div>
            <h2 style={{ fontSize: 15, margin: "0 0 4px" }}>Shot {shot.number}: {shot.title}</h2>
            <p style={{ margin: 0, fontSize: 12, color: "#9b97b0" }}>{shot.camera} · {shot.ratio} · {shot.seconds}s</p>
            <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
              <button type="button" disabled={submitting} onClick={() => void submitComment("approved")} style={{ ...btnStyle, flex: 1, justifyContent: "center", borderColor: "#34d39966", color: "#6ee7b7" }}>
                <CheckCircle2 size={14} /> Approve
              </button>
              <button type="button" disabled={submitting} onClick={() => void submitComment("changes_requested")} style={{ ...btnStyle, flex: 1, justifyContent: "center", borderColor: "#f8717166", color: "#fca5a5" }}>
                <AlertTriangle size={14} /> Needs changes
              </button>
            </div>
          </div>

          <div style={{ overflowY: "auto", display: "grid", gap: 8, alignContent: "start" }}>
            {shotComments.length === 0 && (
              <p style={{ fontSize: 12, color: "#7f7b96" }}>No comments on this shot yet. Click the frame to pin a location, or type feedback below.</p>
            )}
            {shotComments.map((c, idx) => (
              <article key={c.id} style={{ background: "#1c1b29", border: "1px solid #2d2b3f", borderRadius: 8, padding: 10 }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "#a5a0bf", marginBottom: 4 }}>
                  <strong>{c.pinX != null ? `#${idx + 1} · ` : ""}{c.authorName}</strong>
                  <span>{c.status === "approved" ? "Approved" : c.status === "changes_requested" ? "Needs changes" : c.resolved ? "Resolved" : "Open"}</span>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: "#eae7f8" }}>{c.body}</p>
              </article>
            ))}
          </div>

          <form onSubmit={(e) => void submitComment("comment", e)} style={{ display: "grid", gap: 8 }}>
            <input
              aria-label="Your name"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="Your name"
              style={inputStyle}
            />
            <textarea
              aria-label="Frame feedback"
              rows={3}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={pin ? `Pinned at (${Math.round(pin.x * 100)}%, ${Math.round(pin.y * 100)}%) — add note…` : "Add frame feedback…"}
              style={inputStyle}
            />
            <button type="submit" disabled={submitting || !body.trim()} style={{ ...btnStyle, justifyContent: "center", background: "#b4a2ff", color: "#141022", borderColor: "#b4a2ff" }}>
              <MessageSquare size={14} /> {submitting ? "Posting…" : pin ? "Post pinned comment" : "Post comment"}
            </button>
            {feedback && <p role="status" aria-live="polite" style={{ margin: 0, fontSize: 12, color: "#c4b5fd" }}>{feedback}</p>}
          </form>
        </aside>
      </div>
    </div>
  );
}

const btnStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "7px 12px",
  borderRadius: 8,
  border: "1px solid #35334a",
  background: "#1e1d2b",
  color: "#f1effa",
  fontSize: 13,
  fontWeight: 600,
  cursor: "pointer",
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "8px 10px",
  borderRadius: 7,
  border: "1px solid #343248",
  background: "#191825",
  color: "#f1effa",
  fontSize: 13,
};
