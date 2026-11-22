"use client";

import { Icon } from "./storyboard-graph";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

const shortcuts = [
  ["Select / Pan tool", "V / H"],
  ["Pan canvas", "Space + drag"],
  ["Zoom in / out / reset", "+ / - / 0"],
  ["Fit canvas", "F"],
  ["Add node menu", "N"],
  ["New keyframe / reference", "K / R"],
  ["New variant", "B"],
  ["Generate / complete", "G"],
  ["Connect reference", "L"],
  ["Duplicate node", "D"],
  ["Quick preview / options", "P / M"],
  ["Prev / next shot", "← / →"],
  ["Toggle timeline", "T"],
  ["Outline / Gallery / Plot", "1 / 2 / 3"],
  ["Undo / Redo", "Ctrl / ⌘ + Z / Y"],
  ["Delete selected node", "Delete / ⌫"],
  ["Toggle shortcuts", "?"],
];

export function KeyboardShortcuts() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="ghost" id="shortcuts-button">
          <Icon name="keyboard" />Keyboard shortcuts
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="shortcuts-popover" aria-labelledby="shortcuts-title">
        <h2 id="shortcuts-title">Canvas shortcuts</h2>
        <dl>
          {shortcuts.map(([action, keys]) => (
            <div key={action}><dt>{action}</dt><dd><kbd>{keys}</kbd></dd></div>
          ))}
        </dl>
        <p className="tiny">Drag a node by its header. Drag from an output port onto a node, or click the port and then the target. Click a wire to edit or disconnect it. Paste an image on the canvas to add a reference.</p>
      </PopoverContent>
    </Popover>
  );
}
