"use client";

import { useEffect, useState } from "react";
import { Icon } from "./storyboard-graph";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const shortcuts = [
  ["Select / Pan tool", "V / H"],
  ["Pan canvas", "Space + drag"],
  ["Toggle nodes in selection", "Shift + click / Shift + Enter"],
  ["Select nodes in a box", "Shift + drag"],
  ["Select all in board or active group", "Ctrl / ⌘ + A"],
  ["Zoom in / out / reset", "+ / - / 0"],
  ["Fit canvas", "F"],
  ["Add node menu", "N"],
  ["New keyframe / reference", "K / R"],
  ["New variant", "B"],
  ["Generate / complete", "G"],
  ["Connect reference", "L"],
  ["Duplicate node", "D"],
  ["Toggle node selection", "Ctrl / ⌘ / Shift + click"],
  ["Quick preview / options", "Alt / Option + click or P / M"],
  ["Prev / next shot", "← / →"],
  ["Toggle workspace / inspector", "W / I"],
  ["Toggle timeline / focus mode", "T / \\"],
  ["Tidy horizontal & vertical layout", "A"],
  ["Outline / Gallery / Plot", "1 / 2 / 3"],
  ["Undo / Redo", "Ctrl / ⌘ + Z / Y"],
  ["Delete selected nodes", "Delete / ⌫"],
  ["Toggle shortcuts", "?"],
];

export function KeyboardShortcuts({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const toggle = () => setOpen((value) => !value);
    window.addEventListener("frameby-shortcuts", toggle);
    return () => window.removeEventListener("frameby-shortcuts", toggle);
  }, []);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className={`icon${className ? ` ${className}` : ""}`} id="shortcuts-button" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)">
          <Icon name="keyboard" />
        </button>
      </PopoverTrigger>
      <PopoverContent onKeyDown={(event) => { if (event.key === "?") { event.preventDefault(); setOpen(false); } }} side="top" align="start" className="shortcuts-popover" aria-labelledby="shortcuts-title">
        <h2 id="shortcuts-title">Canvas shortcuts</h2>
        <dl>
          {shortcuts.map(([action, keys]) => (
            <div key={action}><dt>{action}</dt><dd><kbd>{keys}</kbd></dd></div>
          ))}
        </dl>
        <p className="tiny">Drag a reference or variant by its header. Drag a group header to move its shots together. Drag from an output port onto a node, or click the port and then the target. Click a wire to edit or disconnect it. Paste an image on the canvas to add a reference.</p>
      </PopoverContent>
    </Popover>
  );
}
