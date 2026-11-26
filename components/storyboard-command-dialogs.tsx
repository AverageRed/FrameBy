"use client";

import { useEffect, useState, type KeyboardEvent } from "react";
import { useStore } from "zustand";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./ui/dialog";
import { contactSheetLayouts } from "@/lib/storyboard/contact-sheet";
import { formats } from "@/lib/storyboard/guidance";
import type { NodeFormat } from "@/lib/storyboard/types";
import { Icon } from "./storyboard-graph";
import type { StoryboardStore } from "@/lib/storyboard/store";

const exports = [
  { group: "Playback", actions: [
    ["exp-animatic", "video", "Animatic video", "H.264 MP4 with mixed audio. Browser recording fallback."],
    ["exp-gif", "image", "Animated GIF", "Looping storyboard preview"],
    ["exp-slideshow", "play", "Interactive HTML slideshow", "Portable slideshow with captions and audio"],
    ["exp-html-motion", "motion", "HTML motion reel", "Export an HTML motion composition"],
  ] },
  { group: "Editorial", actions: [
    ["exp-edl", "frame", "CMX 3600 cut list (.edl)", "24 fps edit decisions"],
    ["exp-otio", "frame", "OpenTimelineIO project (.otio)", "Edit list and portable media in a ZIP"],
    ["exp-fcpxml", "frame", "Final Cut Pro XML (.fcpxml)", "Edit list and portable media in a ZIP"],
    ["exp-audio", "mic", "Voiceover audio bundle", "Generated and uploaded narration"],
    ["exp-srt", "mic", "SubRip captions (.srt)", "Timed voiceover scripts"],
    ["exp-vtt", "mic", "WebVTT captions (.vtt)", "Timed web captions"],
  ] },
  { group: "Production files", actions: [
    ["exp-sheet", "frame", "Storyboard PDF", "Detailed, compact, or pitch-deck layouts"],
    ["exp-shot-csv", "download", "Shot list (.csv)", "Spreadsheet with shot timings and notes"],
    ["exp-shot-md", "download", "Shot list (.md)", "Markdown table with shot timings and notes"],
    ["exp-folder", "folderExport", "Save to local folder", "Organized assets and context"],
    ["exp-zip", "download", "Asset bundle (.zip)", "Media and project manifest"],
    ["exp-json", "download", "Project backup (.frameby.json)", "Full portable project"],
  ] },
];

const formatHints: Record<NodeFormat, string> = {
  image: "Write a prompt or upload an image",
  sketch: "Draw on the canvas or generate a storyboard sketch",
  html: "Compose a shot with HTML and CSS",
  video: "Upload a clip or generate motion with a video model",
};

const commands = [
  { id: "add-key", label: "Add keyframe", icon: "plus" },
  { id: "add-group", label: "Add keyframe group", icon: "plus" },
  { id: "add-ref", label: "Add reference", icon: "image" },
  { id: "batch-missing-renders", label: "Batch render queue", icon: "spark" },
  { id: "undo", label: "Undo", icon: "undo" },
  { id: "redo", label: "Redo", icon: "redo" },
  { id: "fit", label: "Fit canvas to board", icon: "frame" },
  { id: "toggle-impact-lens", label: "Toggle Reference Impact Lens", icon: "link" },
  { id: "compare-cut", label: "Compare adjacent cut", icon: "link" },
  { id: "compare-groups", label: "Compare two keyframe groups", icon: "frame" },
  { id: "cut-sweep", label: "Check cuts for continuity", icon: "link" },
  { id: "music-bed", label: "Configure background music", icon: "volume" },
  { id: "export", label: "Export storyboard", icon: "folderExport" },
  { id: "settings", label: "Provider and workspace settings", icon: "settings" },
];

type RunAction = (action: string) => void;

export function StoryboardCommandDialogs({ store, run }: { store: StoryboardStore; run?: RunAction }) {
  const exportMenu = useStore(store, (state) => state.exportMenu);
  const formatMenu = useStore(store, (state) => state.formatMenu);
  const pdfMenu = useStore(store, (state) => state.pdfMenu);
  const [palette, setPalette] = useState(false);
  const [query, setQuery] = useState("");
  const [choice, setChoice] = useState(0);
  const results = commands.filter((command) => command.label.toLowerCase().includes(query.trim().toLowerCase()));
  const selected = Math.min(choice, results.length - 1);

  useEffect(() => {
    function shortcut(event: globalThis.KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "k" || event.defaultPrevented) return;
      const { exportMenu, formatMenu, pdfMenu } = store.getState();
      if (document.querySelector("#dialog[open]") || exportMenu || formatMenu || pdfMenu || !run) return;
      event.preventDefault();
      setQuery("");
      setChoice(0);
      setPalette((open) => !open);
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [run, store]);

  function choose(action: string) {
    setPalette(false);
    store.setState({ exportMenu: null });
    // Let Radix finish restoring focus before opening another modal or file picker.
    requestAnimationFrame(() => run?.(action));
  }

  function navigate(event: KeyboardEvent<HTMLInputElement>) {
    if (!results.length) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setChoice((selected + (event.key === "ArrowDown" ? 1 : results.length - 1)) % results.length);
    }
    if (event.key === "Enter") {
      event.preventDefault();
      choose(results[selected].id);
    }
  }

  useEffect(() => {
    if (palette && selected >= 0) document.getElementById("studio-command-" + results[selected].id)?.scrollIntoView({ block: "nearest" });
  });

  return <>
    <Dialog open={palette} onOpenChange={setPalette}>
      <DialogContent className="studio-command-dialog" closeLabel="Close command palette">
        <DialogTitle>Command palette</DialogTitle>
        <DialogDescription>Search storyboard commands.</DialogDescription>
        <input aria-label="Search commands" type="search" value={query} autoComplete="off"
          onChange={(event) => { setQuery(event.currentTarget.value); setChoice(0); }} onKeyDown={navigate} />
        <ul className="studio-command-list">
          {results.map((command, index) => <li key={command.id}>
            <button type="button" id={"studio-command-" + command.id} className={index === selected ? "active" : ""}
              onClick={() => choose(command.id)}><Icon name={command.icon} />{command.label}</button>
          </li>)}
          {results.length === 0 && <li className="hint">No commands found.</li>}
        </ul>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(exportMenu)} onOpenChange={(open) => { if (!open) store.setState({ exportMenu: null }); }}>
      <DialogContent className="studio-command-dialog studio-export-dialog" closeLabel="Close export options">
        <DialogTitle>Export &amp; deliver</DialogTitle>
        <DialogDescription>{exportMenu?.scope}</DialogDescription>
        <p className="hint studio-export-lede">Video and PDF are for review. Edit lists, captions, and project files are for post-production.</p>
        <div className="studio-export-groups">
          {exports.map(({ group, actions }) => <section key={group}>
            <h3>{group}</h3>
            <ul className="studio-command-list">
              {actions.map(([action, icon, label, hint]) => <li key={action}>
                <button type="button" onClick={() => choose(action)}>
                  <Icon name={icon} /><span>{label}<small>{hint}</small></span>
                </button>
              </li>)}
            </ul>
          </section>)}
        </div>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(formatMenu)} onOpenChange={(open) => { if (!open) store.setState({ formatMenu: null }); }}>
      <DialogContent className="studio-command-dialog" closeLabel="Close format options">
        <DialogTitle>{formatMenu?.title}</DialogTitle>
        <DialogDescription>{formatMenu?.description || "Choose a format for this frame."}</DialogDescription>
        <ul className="studio-command-list">
          {(Object.keys(formats) as NodeFormat[]).map((format) => {
            const [label, icon] = formats[format];
            return <li key={format}>
              <button type="button" onClick={() => {
                store.setState({ formatMenu: null });
                requestAnimationFrame(() => formatMenu?.select(format));
              }}>
                <Icon name={icon} /><span>{label}<small>{formatHints[format]}{formatMenu?.current === format ? " · Current format" : ""}</small></span>
              </button>
            </li>;
          })}
        </ul>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(pdfMenu)} onOpenChange={(open) => { if (!open) store.setState({ pdfMenu: null }); }}>
      <DialogContent className="studio-command-dialog" closeLabel="Close PDF layout">
        <DialogTitle>Storyboard PDF layout</DialogTitle>
        <DialogDescription>{pdfMenu?.scope}</DialogDescription>
        <form onSubmit={(event) => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get("layout");
          const layout = contactSheetLayouts.find((option) => option.id === value);
          if (layout) {
            store.setState({ pdfMenu: null });
            pdfMenu?.select(layout);
          }
        }}>
          <fieldset className="pdf-layouts">
            <legend className="sr-only">Page layout</legend>
            {contactSheetLayouts.map((layout) => <label key={layout.id}>
              <input type="radio" name="layout" value={layout.id} defaultChecked={layout.id === "compact"} />
              <span><strong>{layout.title}</strong><small>{layout.description}</small></span>
            </label>)}
          </fieldset>
          <div className="studio-dialog-actions">
            <button type="button" onClick={() => { store.setState({ pdfMenu: null }); pdfMenu?.back(); }}>Back</button>
            <button type="submit">Download PDF</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  </>;
}
