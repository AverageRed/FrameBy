"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, Clapperboard, Maximize, Mic, Minus, Plus } from "lucide-react";
import { htmlMediaTokens } from "@/lib/storyboard/render-planner";
import { roleColor } from "@/lib/storyboard/guidance";
import type { StoryNode, StoryProject } from "@/lib/storyboard/types";
import { Button } from "./ui/button";

const cardWidth = 210;
function cardHeight(node: StoryNode) {
  const [width, height] = node.ratio.split(":").map(Number);
  return 48 + (width && height ? Math.min(345, 196 * height / width) : 110);
}
const padding = 34;

function resolvePreviewHtml(node: StoryNode, board: StoryProject): string {
  const tokens = htmlMediaTokens(board, node);
  const resolved = node.html.replace(/\{\{([A-Z0-9_]+)\}\}/g, (match, key: string) => {
    const url = tokens[key];
    return url ? url.replace(/[&"<]/g, (character) => ({ "&": "&amp;", '"': "&quot;", "<": "&lt;" })[character]!) : match;
  });
  return `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: https: http:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">` + resolved;
}

export function TemplateCanvas({ board, actions }: { board: StoryProject; actions?: ReactNode }) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const positioned = useMemo(() => {
    const placed: StoryNode[] = [];
    for (const node of [...board.nodes].sort((a, b) => a.y - b.y)) {
      const overlapping = placed.filter((other) => Math.abs(other.x - node.x) < cardWidth + 18);
      const y = Math.max(node.y, ...overlapping.map((other) => other.y + cardHeight(other) + 28));
      placed.push({ ...node, y });
    }
    return placed;
  }, [board.nodes]);
  const left = Math.min(...positioned.map((node) => node.x));
  const top = Math.min(...positioned.map((node) => node.y));
  const width = Math.max(...positioned.map((node) => node.x)) - left + cardWidth + padding * 2;
  const height = Math.max(...positioned.map((node) => node.y + cardHeight(node))) - top + padding * 2;
  const scale = fit * zoom;
  const nodes = useMemo(() => new Map(positioned.map((node) => [node.id, node])), [positioned]);

  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      setFit(Math.min(1.15, element.clientWidth / width, element.clientHeight / height));
    });
    observer.observe(element);
    function wheel(event: WheelEvent) {
      event.preventDefault();
      setZoom((value) => Math.max(0.35, Math.min(6, value * Math.exp(-event.deltaY / 550))));
    }
    element.addEventListener("wheel", wheel, { passive: false });
    return () => {
      observer.disconnect();
      element.removeEventListener("wheel", wheel);
    };
  }, [width, height]);

  return (
    <>
      <div
        className="template-canvas"
        ref={viewport}
        tabIndex={0}
        aria-label="Storyboard preview. Drag or use arrow keys to pan. Scroll to zoom."
        onKeyDown={(event) => {
          const delta = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[event.key];
          if (!delta) return;
          event.preventDefault();
          setPan((value) => ({ x: value.x + delta[0], y: value.y + delta[1] }));
        }}
        onPointerDown={(event) => {
          if (event.button !== 0 || drag.current) return;
          const element = event.currentTarget;
          drag.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
          element.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start) return;
          setPan({ x: start.panX + event.clientX - start.x, y: start.panY + event.clientY - start.y });
        }}
        onLostPointerCapture={() => { drag.current = null; }}
      >
        <div
          className="template-canvas-space"
          style={{ width: width * scale, height: height * scale, transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))` }}
        >
          <div className="template-canvas-world" style={{ width, height, transform: `scale(${scale})` }}>
            <svg width={width} height={height} aria-hidden="true">
              {board.edges.map((edge) => {
                const source = nodes.get(edge.from);
                const target = nodes.get(edge.to);
                if (!source || !target) return null;
                const isVariantBranch = target.parent === source.id;
                const isRefDrop = source.kind === "reference" && source.y + cardHeight(source) < target.y;
                const vertical = isVariantBranch || isRefDrop || (Math.abs(source.x - target.x) < 130 && target.y > source.y);
                const x1 = source.x - left + padding + (vertical ? cardWidth / 2 : cardWidth);
                const y1 = source.y - top + padding + (vertical ? cardHeight(source) : cardHeight(source) / 2);
                const x2 = target.x - left + padding + (vertical ? cardWidth / 2 : 0);
                const y2 = target.y - top + padding + (vertical ? 0 : cardHeight(target) / 2);
                const middleX = (x1 + x2) / 2;
                const middleY = (y1 + y2) / 2;
                const path = vertical
                  ? `M ${x1} ${y1} C ${x1} ${middleY}, ${x2} ${middleY}, ${x2} ${y2}`
                  : `M ${x1} ${y1} C ${middleX} ${y1}, ${middleX} ${y2}, ${x2} ${y2}`;
                const stroke = roleColor[edge.role] || "var(--violet)";
                return (
                  <path
                    key={`${edge.from}:${edge.to}`}
                    d={path}
                    style={{ stroke }}
                    strokeDasharray={isVariantBranch ? "5 4" : undefined}
                    strokeOpacity={isRefDrop ? 0.72 : 0.9}
                  >
                    <title>{edge.role}</title>
                  </path>
                );
              })}
            </svg>
            {positioned.map((node) => {
              const imageSrc = node.approvedMedia || node.media;
              const isHtml = node.format === "html" && Boolean(node.html);
              const badge = node.kind === "reference"
                ? (node.referenceRole || "Reference")
                : isHtml
                  ? "HTML Motion"
                  : node.kind;
              return (
                <article
                  className={`template-canvas-node template-node-${node.kind}`}
                  key={node.id}
                  style={{ left: node.x - left + padding, top: node.y - top + padding, width: cardWidth, height: cardHeight(node) }}
                >
                  <div className="template-node-meta">
                    <span className="template-node-role">{badge}</span>
                    <div className="template-node-flags">
                      {node.approvedMedia && <span className="template-node-pill" title="Approved still"><Check size={10} /></span>}
                      {node.speechText && <span className="template-node-pill" title="Includes voiceover script"><Mic size={10} /></span>}
                      {isHtml && <span className="template-node-pill" title="Animated HTML motion clip"><Clapperboard size={10} /></span>}
                    </div>
                  </div>
                  {isHtml ? (
                    <div className="template-node-html"><iframe
                      className="template-node-iframe"
                      sandbox=""
                      title={node.title}
                      tabIndex={-1}
                      referrerPolicy="no-referrer"
                      srcDoc={resolvePreviewHtml(node, board)}
                    /></div>
                  ) : imageSrc ? (
                    // Template artwork is served from the bundled storyboard files.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imageSrc} alt="" draggable={false} />
                  ) : (
                    <p>{node.prompt || "Add your reference image here."}</p>
                  )}
                  <strong className="truncate">{node.title}</strong>
                </article>
              );
            })}
          </div>
        </div>
      </div>
      <div className="template-canvas-footer">
        <div className="template-canvas-tools">
          <Button type="button" aria-label="Zoom out" disabled={zoom <= 0.35} onClick={() => setZoom((value) => Math.max(0.35, value / 1.25))}><Minus size={14} /></Button>
          <output aria-label="Canvas zoom">{Math.round(scale * 100)}%</output>
          <Button type="button" aria-label="Zoom in" disabled={zoom >= 6} onClick={() => setZoom((value) => Math.min(6, value * 1.25))}><Plus size={14} /></Button>
          <Button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}><Maximize size={14} /> Fit</Button>
        </div>
        {actions && <div className="template-canvas-actions">{actions}</div>}
      </div>
    </>
  );
}
