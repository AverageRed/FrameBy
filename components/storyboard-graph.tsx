"use client";

import { useStore } from "zustand";
import { Fragment, useState, type CSSProperties } from "react";
import { NEXT_SHOT_FULL_WIDTH, NEXT_SHOT_WIRE_LENGTH } from "@/lib/storyboard/keyframe-groups";
import { wirePath } from "@/lib/storyboard/wire-routing";
import { BookmarkPlus, ChevronDown, ChevronRight, GitBranch, Link2, MessageSquare, Share2 } from "lucide-react";
import type { createStoryboardStore } from "@/lib/storyboard/store";
import { icons } from "@/lib/storyboard/icons";
import { Popover, PopoverContent, PopoverTrigger } from "./ui/popover";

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
  const multiSelection = useStore(store, (state) => state.multiSelection);
  const presence = useStore(store, (state) => state.presence);
  const cardsById = new Map(graph.cards.map((card) => [card.id, card]));

  const [openGroupMenu, setOpenGroupMenu] = useState<string>("");

  return (
    <div id="nodes">
      {graph.groups.map((group) => (
        <section key={group.id} className={`group-box${group.empty ? " empty" : ""}`} data-group={group.id}
          style={{ left: group.x, top: group.y, width: group.w, height: group.h, "--group-accent": group.accent } as CSSProperties}
          aria-label={`${group.name} keyframe group`}>
          <header className="group-head">
            <span className="group-dot" />
            <strong className="group-name" title={group.name}>{group.name}</strong>
            <span className="group-count">{group.count}</span>
            <span className="grow" />
            <button type="button" className="icon sm" data-action="group-add" data-id={group.id} title={`Add keyframe to ${group.name}`} aria-label={`Add keyframe to ${group.name}`}><Icon name="plus" /></button>
            <Popover open={openGroupMenu === group.id} onOpenChange={(open) => setOpenGroupMenu(open ? group.id : "")}>
              <PopoverTrigger asChild>
                <button type="button" className="icon sm" title={`Group actions for ${group.name}`} aria-label={`Group actions for ${group.name}`}><Icon name="more" /></button>
              </PopoverTrigger>
              <PopoverContent menu align="end" sideOffset={6} className="group-actions-popover">
                <div className="studio-menu" role="menu" aria-label={`${group.name} actions`}>
                  <button type="button" role="menuitem" data-action="group-batch" data-id={group.id} onClick={() => setOpenGroupMenu("")}>
                    <Icon name="spark" /><span>Batch render group</span>
                  </button>
                  <button type="button" role="menuitem" data-action="group-fork" data-id={group.id} onClick={() => setOpenGroupMenu("")}>
                    <GitBranch size={14} className="ico" /><span>Fork as alternate cut</span>
                  </button>
                  <button type="button" role="menuitem" data-action="group-review" data-id={group.id} onClick={() => setOpenGroupMenu("")}>
                    <Share2 size={14} className="ico" /><span>Share client review link</span>
                  </button>
                  <button type="button" role="menuitem" data-action="group-template" data-id={group.id} onClick={() => setOpenGroupMenu("")}>
                    <BookmarkPlus size={14} className="ico" /><span>Save as template</span>
                  </button>
                  <div className="projects-menu-rule" />
                  <button type="button" role="menuitem" data-action="group-menu" data-id={group.id} onClick={() => setOpenGroupMenu("")}>
                    <Icon name="pencil" /><span>Rename &amp; accent</span>
                  </button>
                </div>
              </PopoverContent>
            </Popover>
          </header>
        </section>
      ))}
      {graph.labels.map(({ id, text, x, y, icon }) => (
        <div key={id} className={icon === "fork" ? "graph-label alt" : "graph-label"} style={{ left: x, top: y }}>
          <Icon name={icon} />{text}
        </div>
      ))}
      {graph.cards.map((card) => (
        <article
          key={card.id}
          onContextMenu={(event) => { event.preventDefault(); onAction?.("node-menu", card.id); }}
          className={`node ${card.kind}${selected === card.id || multiSelection.includes(card.id) ? " selected" : ""}${graph.source === card.id ? " source" : ""}${card.impactStatus ? ` impact-${card.impactStatus}` : ""}`}
          data-node={card.id}
          data-removed={card.removed || undefined}
          data-multi-selected={multiSelection.includes(card.id) || undefined}
          data-render-state={card.renderState}
          aria-busy={card.renderState === "generating" || undefined}
          tabIndex={0}
          aria-label={card.title}
          style={{ left: card.x, top: card.y }}
        >
          {card.impactBadge && <span className="node-impact-pill">{card.impactBadge}</span>}
          {card.lockedBy && (
            <span className="node-lock-pill" style={{ background: card.lockedBy.color }}>
              {card.lockedBy.name} editing
            </span>
          )}
          <div className="node-head">
            <span className={`tag ${card.kind}`}>{card.label}</span>
            <div className="node-actions">
              <span className="node-id">
                {card.number}
                {card.starred && <span className="tag star-tag" title="Universal reference — automatically connected to new shots" aria-label="Universal reference"><Icon name="star" /></span>}
                {Boolean(card.refCount) && (
                  <span className="tag ref-count-tag" title={card.refSummary || `${card.refCount} linked reference${card.refCount === 1 ? "" : "s"} — hover card to preview wires`}>
                    <Link2 size={10} />{card.refCount}
                  </span>
                )}
                {card.htmlMode === "motion" && card.visual.html && <span className="tag motion-tag" title="Animated HTML motion clip">Motion</span>}
                {card.hasAudio && <span className="tag audio-tag" title="Has voiceover audio"><Icon name="volume" /></span>}
                {card.agentSupplied && <span className="tag agent-tag" title="Agent-supplied candidate take">Agent</span>}
                {Boolean(card.commentCount) && (
                  <span className="tag comment-tag" title={`${card.commentCount} unresolved client review comment${card.commentCount === 1 ? "" : "s"}`}>
                    <MessageSquare size={10} />{card.commentCount}
                  </span>
                )}
                {card.renderState === "complete" && <span className="tag render-complete-badge">Ready</span>}
                {card.badge && <span className={card.badge === "Working…" ? "tag" : "tag approved"} title={card.badge === "Working…" ? undefined : "Approved take is pinned"}>{card.badge}</span>}
              </span>
            </div>
          </div>
          <div className="node-visual">
            {card.removed ? <span className="node-removed-label">Removed image</span>
              : card.visual.html ? <iframe sandbox="" title="HTML composition preview" tabIndex={-1} referrerPolicy="no-referrer" srcDoc={card.visual.html} />
              : card.visual.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img draggable={false} src={card.visual.image} alt={card.visual.alt ?? card.title} />
              ) : <Icon name={card.visual.icon ?? "image"} />}
          </div>
          <div className="node-foot">
            {!card.removed && <span className="truncate" title={card.title}>{card.title}</span>}
            {card.onTimeline && card.kind === "keyframe" && card.nextShotId && (
              <button type="button" className="icon sm graph-add-after" data-action="add-next-key" data-id={card.id}
                aria-label={`Add keyframe after ${card.title}`} title="Add keyframe after this shot"><Icon name="plus" /></button>
            )}
            {!card.removed && <button type="button" className="icon sm" data-action="node-menu" data-id={card.id} title="Frame options" aria-label="Frame options"><Icon name="more" /></button>}
          </div>
          {Boolean(card.variantCount) && (
            <button
              type="button"
              className={`node-branch-toggle${card.branchCollapsed ? " collapsed" : ""}`}
              data-action="toggle-branch"
              data-id={card.id}
              aria-expanded={!card.branchCollapsed}
              title={card.branchCollapsed ? `Expand ${card.variantCount} variant${card.variantCount === 1 ? "" : "s"}` : `Collapse ${card.variantCount} variant${card.variantCount === 1 ? "" : "s"}`}
            >
              <span className="branch-count">{card.variantCount} {card.variantCount === 1 ? "variant" : "variants"}</span>
              <span className="branch-track" aria-hidden="true" />
              {card.branchCollapsed ? <ChevronRight size={13} aria-hidden="true" /> : <ChevronDown size={13} aria-hidden="true" />}
            </button>
          )}
          {!card.removed && <><button type="button" className="port in" data-action="target" data-id={card.id} title="Reference input · drag to reroute a connection" aria-label="Reference input" />
          <button type="button" className="port out" data-action="source" data-id={card.id} title="Drag or click to connect as a reference" aria-label="Connect as a reference" /></>}
        </article>
      ))}
      {graph.cards.map((card) => card.onTimeline && card.kind === "keyframe" && !card.nextShotId && (
        <Fragment key={card.id + ":next"}>
          <svg className="graph-next-wire" aria-hidden="true" width={NEXT_SHOT_WIRE_LENGTH} height={12}
            style={{ left: card.x + 231, top: card.y + 92 }}>
            <path className="wire-line" d={wirePath(0, 6, NEXT_SHOT_WIRE_LENGTH, 6)} fill="none"
              markerEnd="url(#wire-arrow)" />
          </svg>
          <button type="button" className="graph-next-key" data-action="add-next-key" data-id={card.id}
            style={{ left: card.x + 231 + NEXT_SHOT_WIRE_LENGTH, top: card.y, width: NEXT_SHOT_FULL_WIDTH }}
            aria-label={`Add keyframe after ${card.title}`} title={`Add keyframe after ${card.title}`}>
            <Icon name="plus" /><span>Next shot</span>
          </button>
        </Fragment>
      ))}
      {graph.cards.map((card) => {
        const next = card.nextShotId && cardsById.get(card.nextShotId);
        return next && <button key={card.id + ":gap"} type="button" className="graph-insert-key" data-action="insert-key" data-id={card.id}
          style={{ left: (card.x + next.x + 231) / 2, top: (card.y + next.y) / 2 + 98 }}
          aria-label={`Insert a keyframe between ${card.title} and ${next.title}`} title="Insert keyframe">
          <Icon name="plus" />
        </button>;
      })}
      {presence.map((peer) =>
        peer.x != null && peer.y != null ? (
          <div
            key={peer.clientId}
            className="collab-cursor"
            style={{ left: peer.x, top: peer.y, "--peer-color": peer.color } as CSSProperties}
            aria-hidden="true"
          >
            <span className="collab-cursor-dot" />
            <span className="collab-cursor-label">{peer.name}</span>
          </div>
        ) : null,
      )}
    </div>
  );
}
