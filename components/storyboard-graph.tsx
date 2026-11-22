"use client";

import { useStore } from "zustand";
import type { createStoryboardStore } from "@/lib/storyboard/store";
import { icons } from "@/lib/storyboard/icons";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "./ui/context-menu";

export function Icon({ name }: { name: string }) {
  const markup = (icons as Record<string, string>)[name] ?? icons.image;
  return <svg className="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round" dangerouslySetInnerHTML={{ __html: markup }} />;
}

export function StoryboardGraph({
  store,
  onAction,
}: {
  store: ReturnType<typeof createStoryboardStore>;
  onAction?: (action: string, nodeId: string) => void;
}) {
  const graph = useStore(store, (state) => state.graph);
  const selected = useStore(store, (state) => state.selected);

  return (
    <div id="nodes">
      {graph.labels.map(({ text, x, y, icon }) => (
        <div key={text} className={icon === "fork" ? "graph-label alt" : "graph-label"} style={{ left: x, top: y }}>
          <Icon name={icon} />{text}
        </div>
      ))}
      {graph.cards.map((card) => (
        <ContextMenu key={card.id}>
          <ContextMenuTrigger asChild>
            <article className={`node ${card.kind}${selected === card.id ? " selected" : ""}${graph.source === card.id ? " source" : ""}`}
              data-node={card.id} tabIndex={0} aria-label={card.title} style={{ left: card.x, top: card.y }}>
              <div className="node-head">
                <span className={`tag ${card.kind}`}>{card.label}</span>
                <span className="node-id">
                  {card.number}
                  {card.htmlMode === "motion" && card.visual.html && <span className="tag motion-tag" title="Animated HTML motion clip">Motion</span>}
                  {card.hasAudio && <span className="tag audio-tag" title="Has voiceover audio"><Icon name="volume" /></span>}
                  {card.badge && <span className={card.badge === "Working…" ? "tag" : "tag approved"} title={card.badge === "Working…" ? undefined : "Approved take is pinned"}>{card.badge}</span>}
                </span>
              </div>
              <div className="node-visual">
                {card.visual.html ? <iframe sandbox="" title="HTML composition preview" tabIndex={-1} referrerPolicy="no-referrer" srcDoc={card.visual.html} />
                  : card.visual.image ? (
                    // Data URLs and imported images form part of the portable storyboard.
                    // eslint-disable-next-line @next/next/no-img-element
                    <img draggable={false} src={card.visual.image} alt={card.visual.alt ?? card.title} />
                  ) : <Icon name={card.visual.icon ?? "image"} />}
              </div>
              <div className="node-foot">
                <span className="truncate">{card.title}</span>
                <button type="button" className="icon sm" data-action="node-menu" data-id={card.id} title="Frame options" aria-label="Frame options"><Icon name="more" /></button>
              </div>
              <button type="button" className="port in" data-action="target" data-id={card.id} title="Reference input" aria-label="Reference input" />
              <button type="button" className="port out" data-action="source" data-id={card.id} title="Drag or click to connect as a reference" aria-label="Connect as a reference" />
            </article>
          </ContextMenuTrigger>
          <ContextMenuContent>
            <ContextMenuItem onSelect={() => onAction?.("variant", card.id)}>
              <Icon name="fork" />New variant
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onAction?.("batch-3", card.id)}>
              <Icon name="spark" />Generate 3x variants
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onAction?.("batch-5", card.id)}>
              <Icon name="spark" />Generate 5x variants
            </ContextMenuItem>
            <div className="studio-context-sep" />
            <ContextMenuItem onSelect={() => onAction?.("generate", card.id)}>
              <Icon name="spark" />Generate / complete
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onAction?.("html-motion", card.id)}>
              <Icon name="motion" />Generate HTML motion clip
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onAction?.("generate-speech", card.id)}>
              <Icon name="mic" />Generate voiceover
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onAction?.("compare-takes", card.id)}>
              <Icon name="image" />Compare takes
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onAction?.("link", card.id)}>
              <Icon name="link" />Connect reference
            </ContextMenuItem>
            <ContextMenuItem onSelect={() => onAction?.("duplicate", card.id)}>
              <Icon name="copy" />Duplicate
            </ContextMenuItem>
            {card.visual.image && (
              <ContextMenuItem onSelect={() => onAction?.("studio", card.id)}>
                <Icon name="pencil" />Open full screen
              </ContextMenuItem>
            )}
            <div className="studio-context-sep" />
            <ContextMenuItem onSelect={() => onAction?.("delete", card.id)}>
              <Icon name="trash" />Delete
            </ContextMenuItem>
          </ContextMenuContent>
        </ContextMenu>
      ))}
      {graph.gaps.map(({ id, x, y }) => (
        <button key={id} type="button" className="add-gap" style={{ left: x, top: y }} data-action="inbetween" data-id={id} title="Insert in-between" aria-label="Insert in-between"><Icon name="plus" /></button>
      ))}
    </div>
  );
}
