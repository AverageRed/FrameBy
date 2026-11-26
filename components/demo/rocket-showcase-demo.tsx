'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  BookOpen,
  Bot,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Images,
  Layers,
  RotateCcw,
  Share2,
  X,
} from 'lucide-react'
import {
  Stage,
  Camera,
  Swap,
  type Act,
} from '@/components/stageshow/kit'
import { FramebyLogo, FramebyWordmark } from '@/components/frameby-logo'
import { Icon, StoryboardGraph } from '@/components/storyboard-graph'
import { ProjectOutline, StoryboardTimeline } from '@/components/storyboard-navigation'
import { SaveStatus, StoryboardToolbar } from '@/components/storyboard-toolbar'
import { Button } from '@/components/ui/button'
import { createStoryboardStore } from '@/lib/storyboard/store'
import { wirePath } from '@/lib/storyboard/wire-routing'
import {
  buildDemoStudioView,
  CHAPTERS,
  INITIAL_DEMO_STATE,
  POSTER_DEMO_STATE,
  WORLD_TRANSFORM,
  type ChapterId,
  type DemoState,
} from './demo-studio-data'
import '@/components/storyboard.css'
import '@/components/landing/look-frameby.css'
import './rocket-showcase-demo.css'

type Store = ReturnType<typeof createStoryboardStore>

const REST_AT = { x: 1350, y: 740 }
const DEMO_DURATION_MS = 30000

/**
 * Renders Frameby's ACTUAL studio components (Appbar, ProjectOutline,
 * StoryboardToolbar, dot-grid #viewport + #world + #wires + StoryboardGraph,
 * #inspector, and StoryboardTimeline) driven by the Stageshow state `s`.
 */
function RealFramebyStudioScene({ s, store }: { s: DemoState; store: Store }) {
  const rootRef = useRef<HTMLDivElement>(null)
  const view = useMemo(() => buildDemoStudioView(s), [s])

  // Sync the real Zustand storyboard store before paint so StoryboardGraph,
  // ProjectOutline, StoryboardToolbar, and StoryboardTimeline render real data.
  useLayoutEffect(() => {
    store.setState((prev) => ({
      selected: s.selectedId,
      graph: {
        cards: view.cards,
        groups: view.groups,
        labels: [],
        source: s.linkFrom,
      },
      outline: {
        name: 'Kira · Character Continuity',
        currentProject: 'demo-kira',
        projects: [{ id: 'demo-kira', name: 'Kira · Character Continuity' }],
        frames: view.outlineFrames,
        references: view.outlineRefs,
        count: view.outlineFrames.length,
      },
      timeline: view.timeline,
      ui: {
        ...prev.ui,
        mode: 'select',
        canvasView: 'graph',
        linkFrom: s.linkFrom,
        zoom: WORLD_TRANSFORM.scale,
        canUndo: s.hasRefIdentity,
        canRedo: false,
        saveState: s.renderingShots || s.renderingVariant ? 'Rendering…' : 'Saved',
        apiConnected: true,
        leftCollapsed: false,
        rightCollapsed: false,
        impactLens: s.impactLens,
      },
    }))
  }, [store, view, s.selectedId, s.linkFrom, s.hasRefIdentity, s.renderingShots, s.renderingVariant, s.impactLens])

  // Stamp data-target attributes onto the actual rendered Frameby buttons & ports
  // (including newly mounted Zustand nodes via MutationObserver) so Stageshow's
  // cursor targets the real DOM geometry with zero hardcoded offsets.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const map: [string, string][] = [
      ['#toolbar [data-action="add"]', 'tb-add'],
      ['#toolbar [data-action="toggle-impact-lens"]', 'tb-impact'],
      ['[data-action="add-next-key"][data-id="establish"]', 'next-establish'],
      ['[data-action="add-next-key"][data-id="token"]', 'next-token'],
      ['[data-node="ref-identity"] .port.out', 'port-ref-id-out'],
      ['[data-node="ref-location"] .port.out', 'port-ref-loc-out'],
      ['[data-node="establish"] .port.in', 'port-est-in'],
      ['[data-node="token"] .port.in', 'port-tok-in'],
      ['[data-node="token"]', 'node-token'],
    ]
    const stamp = () => {
      for (const [sel, name] of map) {
        const el = root.querySelector(sel)
        if (el && el.getAttribute('data-target') !== name) {
          el.setAttribute('data-target', name)
        }
      }
    }
    stamp()
    const mo = new MutationObserver(stamp)
    mo.observe(root, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [])

  // Drive StoryboardTimeline's native active-shot highlight during Chapter 6 playback
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('frameby-playback-shot', { detail: s.playingClip }))
  }, [s.playingClip])

  const n = view.selectedNode
  const isBusy = s.renderingShots || s.renderingVariant
  const kindLabel = n.kind === 'reference' ? 'Reference' : n.kind === 'variant' ? 'Variant' : 'Keyframe'
  const kindIcon = n.kind === 'reference' ? 'link' : n.kind === 'variant' ? 'fork' : 'diamond'

  return (
    <div ref={rootRef} className="demo-app-window">
      {/* Invisible layout anchors for smooth Screen-Studio Camera framing */}
      <div
        data-target="cam-refs"
        style={{ position: 'absolute', left: 210, top: 46, width: 650, height: 340, pointerEvents: 'none' }}
      />
      <div
        data-target="cam-sequence"
        style={{ position: 'absolute', left: 220, top: 200, width: 830, height: 420, pointerEvents: 'none' }}
      />
      <div
        data-target="cam-wires"
        style={{ position: 'absolute', left: 220, top: 88, width: 760, height: 460, pointerEvents: 'none' }}
      />
      <div
        data-target="cam-inspector"
        style={{ position: 'absolute', left: 540, top: 140, width: 820, height: 520, pointerEvents: 'none' }}
      />
      <div
        data-target="cam-impact"
        style={{ position: 'absolute', left: 215, top: 48, width: 880, height: 575, pointerEvents: 'none' }}
      />

      <div id="app">
        {/* REAL FRAMEBY APPBAR */}
        <header className="appbar">
          <span className="brand">
            <FramebyLogo className="brandmark" />
            <FramebyWordmark className="editor-wordmark" />
          </span>
          <span className="divider" />
          <button type="button" id="project-label" className="project-label" tabIndex={-1}>
            <span className="truncate">Kira · Character Continuity</span>
            <Icon name="chevron" />
          </button>
          <div className="app-actions">
            <span className="icon" aria-hidden="true">
              <BookOpen size={15} />
            </span>
            <Button variant="outline" className="mcp-trigger" tabIndex={-1}>
              <Bot size={15} aria-hidden="true" />
              <span className="hide-mobile">MCP</span>
            </Button>
            <Button variant="outline" tabIndex={-1}>
              <Share2 size={15} aria-hidden="true" />
              <span className="hide-mobile">Review</span>
            </Button>
            <SaveStatus store={store} />
            <Button id="export-top" tabIndex={-1}>
              <Icon name="download" />
              <span className="hide-mobile">Export</span>
            </Button>
            <Button variant="ghost" id="settings-top" className="api-connected" tabIndex={-1}>
              <Icon name="settings" />
            </Button>
          </div>
        </header>

        {/* REAL FRAMEBY 3-PANE WORKSPACE */}
        <div id="workspace">
          {/* LEFT SIDEBAR: REAL PROJECT OUTLINE */}
          <aside className="sidebar left" id="left-panel">
            <div className="panel-heading">
              <span id="workspace-title">
                <Icon name="grid" />
                Workspace
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button type="button" className="icon sm" tabIndex={-1} aria-label="New project">
                  <Icon name="plus" />
                </button>
                <button type="button" className="icon sm desktop-only" tabIndex={-1} aria-label="Collapse">
                  <X size={14} />
                </button>
              </div>
            </div>
            <div className="sidebar-tabs" role="tablist">
              <button type="button" role="tab" aria-selected className="sidebar-tab active" tabIndex={-1}>
                <Layers className="ico" aria-hidden="true" />
                Outline
              </button>
              <button type="button" role="tab" aria-selected={false} className="sidebar-tab" tabIndex={-1}>
                <Images className="ico" aria-hidden="true" />
                Gallery
              </button>
              <button type="button" role="tab" aria-selected={false} className="sidebar-tab" tabIndex={-1}>
                <BookOpen className="ico" aria-hidden="true" />
                Plot
              </button>
            </div>
            <ProjectOutline store={store} />
            <div className="sidebar-foot">
              <button type="button" className="ghost" tabIndex={-1}>
                <FolderOpen className="ico" aria-hidden="true" />
                Reference library
              </button>
            </div>
          </aside>

          {/* CENTER: REAL TOOLBAR + REAL DOT-GRID CANVAS + REAL STORYBOARD GRAPH */}
          <main className="center">
            <StoryboardToolbar store={store} ready />
            <div id="viewport" className={s.linkFrom ? 'linking' : undefined}>
              <div
                id="world"
                data-target="canvas-world"
                style={{
                  transform: `translate(${WORLD_TRANSFORM.tx}px, ${WORLD_TRANSFORM.ty}px) scale(${WORLD_TRANSFORM.scale})`,
                }}
              >
                {/* REAL FRAMEBY SVG WIRES (routeWire + roleColor + wire-arrow + live drag preview) */}
                <svg id="wires" aria-hidden="true">
                  <defs>
                    <marker
                      id="wire-arrow"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="4"
                      markerHeight="4"
                      orient="auto"
                    >
                      <path d="M0 0 L10 5 L0 10 z" fill="context-stroke" />
                    </marker>
                  </defs>
                  <g className="wire-layer" fill="none" strokeLinecap="round">
                    {view.wires.map((w) => (
                      <g key={w.key} className={w.strong ? 'wire incident' : 'wire'}>
                        <path
                          className="wire-line"
                          d={w.d}
                          stroke={w.stroke}
                          strokeWidth={w.strokeWidth}
                          strokeOpacity={w.strong ? 1 : 0.8}
                          strokeDasharray={w.dashed ? '5 4' : undefined}
                          markerEnd="url(#wire-arrow)"
                        />
                      </g>
                    ))}
                  </g>
                  {s.dragWire && (
                    <path
                      id="link-preview"
                      fill="none"
                      stroke={s.dragWire.color}
                      strokeWidth="2.8"
                      strokeDasharray="6 4"
                      vectorEffect="non-scaling-stroke"
                      d={wirePath(
                        s.dragWire.from[0],
                        s.dragWire.from[1],
                        s.dragWire.to[0],
                        s.dragWire.to[1],
                      )}
                    />
                  )}
                </svg>

                {/* REAL STORYBOARD GRAPH COMPONENT */}
                <StoryboardGraph store={store} />
              </div>

              <div className={`canvas-chip canvas-help${s.linkFrom ? ' link-active' : ''}`}>
                <span className="live" />
                <span>
                  {s.linkFrom
                    ? 'Dragging reference connection — drop onto any keyframe input port'
                    : s.impactLens
                      ? 'Impact Lens active · 4 downstream shots verified fresh'
                      : 'Drag from any port to connect · Click Next shot to extend sequence'}
                </span>
              </div>
            </div>
          </main>

          {/* RIGHT SIDEBAR: REAL FRAMEBY #INSPECTOR STRUCTURE */}
          <aside className="sidebar right" id="right-panel">
            <div className="panel-heading">
              <span id="inspector-title">
                <Icon name="inspector" />
                Inspector
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <button type="button" className="icon sm" tabIndex={-1} aria-label="Frame options">
                  <Icon name="more" />
                </button>
                <button type="button" className="icon sm desktop-only" tabIndex={-1} aria-label="Collapse">
                  <X size={14} />
                </button>
              </div>
            </div>

            <div id="inspector">
              <div className="ins-identity">
                <span className="identity-type">
                  <Icon name={kindIcon} />
                  {kindLabel}
                </span>
                <span className={`tag ${n.kind}`}>Image</span>
              </div>

              <input className="ins-name" readOnly value={n.title} aria-label="Frame name" tabIndex={-1} />

              <div className="node-visual ins-preview" style={{ margin: 0 }}>
                {n.media ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={n.media} alt={n.title} draggable={false} />
                ) : (
                  <Icon name="image" />
                )}
              </div>

              <div className="ins-data">
                <div className="continuity-row">
                  <button
                    type="button"
                    className="control"
                    data-target="ins-approve"
                    tabIndex={-1}
                  >
                    <Icon name="check" />
                    {n.id === 'token' && s.approvedShot2 ? 'Approved' : 'Approve still'}
                  </button>
                  {n.id === 'token' && s.approvedShot2 && (
                    <span className="tag approved">Approved still</span>
                  )}
                </div>

                <div>
                  <div className="field-head">
                    <span className="field-label">Shot prompt</span>
                    <button type="button" tabIndex={-1}>
                      <Icon name="spark" />
                      Refine
                    </button>
                  </div>
                  <textarea
                    className="prompt-box"
                    readOnly
                    value={n.prompt}
                    aria-label="Shot prompt"
                    tabIndex={-1}
                  />
                </div>

                <div className="field-row">
                  <label>
                    <span className="field-label">Camera angle</span>
                    <select value={n.camera} onChange={() => {}} tabIndex={-1}>
                      <option>{n.camera}</option>
                    </select>
                  </label>
                  <label>
                    <span className="field-label">Aspect ratio</span>
                    <select value={n.ratio} onChange={() => {}} tabIndex={-1}>
                      <option>{n.ratio}</option>
                    </select>
                  </label>
                </div>

                <div>
                  <div className="field-head">
                    <span className="field-label">
                      References <span className="muted">{view.incomingRefs.length}</span>
                    </span>
                  </div>
                  <div className="ref-list">
                    {view.incomingRefs.length === 0 ? (
                      <p className="tiny">Connect references to carry character &amp; set continuity.</p>
                    ) : (
                      view.incomingRefs.map(({ node: refNode, role }) => (
                        <div key={`${refNode.id}-${role}`} className="ref-row">
                          {refNode.media ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={refNode.media} alt="" />
                          ) : (
                            <Icon name="link" />
                          )}
                          <span className="grow truncate">{refNode.title}</span>
                          <span className="role">{role}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="generate-bar">
                  <button
                    type="button"
                    className="primary"
                    data-target="ins-generate"
                    disabled={isBusy}
                    tabIndex={-1}
                  >
                    <Icon name="spark" />
                    {isBusy ? 'Generating…' : s.rendered3 ? 'Re-generate' : 'Generate shots'}
                  </button>
                  <button
                    type="button"
                    className="icon control"
                    data-target="ins-variant"
                    title="Add variant"
                    tabIndex={-1}
                  >
                    <Icon name="fork" />
                  </button>
                </div>
              </div>
            </div>
          </aside>
        </div>

        {/* REAL FRAMEBY TIMELINE */}
        <StoryboardTimeline store={store} ready />
      </div>
    </div>
  )
}

function createDemoScript(onBeat?: (chapter: ChapterId) => void): (a: Act<DemoState>) => Promise<void> {
  return async function demoScript(a: Act<DemoState>) {
    onBeat?.(1)
    await a.wait(550)

    // ------------------------------------------------------------------
    // CHAPTER 1 (0.0s - 5.5s): Drop Reference nodes onto the real canvas
    // ------------------------------------------------------------------
    a.mark('ch1-refs')
    await a.set({
      chapter: 1,
      cameraFocus: a.rect('cam-refs', { layout: true }),
      cameraMax: 1.38,
    })
    await a.wait(650)

    await a.move({ at: 'tb-add', x: 0.68, y: 0.52 })
    await a.click()
    await a.set({ hasRefIdentity: true, selectedId: 'ref-identity' })
    await a.wait(1100)

    await a.click()
    await a.set({ hasRefLocation: true, selectedId: 'ref-location' })
    await a.wait(1100)

    // ------------------------------------------------------------------
    // CHAPTER 2 (5.5s - 11.2s): Build sequence via real "+ Next shot"
    // ------------------------------------------------------------------
    onBeat?.(2)
    a.mark('ch2-sequence')
    await a.set({
      chapter: 2,
      selectedId: 'establish',
      cameraFocus: a.rect('cam-sequence', { layout: true }),
      cameraMax: 1.28,
    })
    await a.wait(700)

    await a.move({ at: 'next-establish', x: 0.55, y: 0.55 })
    await a.click()
    await a.set({ hasShot2: true, selectedId: 'token' })
    await a.wait(1100)

    await a.move({ at: 'next-token', x: 0.55, y: 0.55 })
    await a.click()
    await a.set({ hasShot3: true, selectedId: 'boarding' })
    await a.wait(1100)

    // ------------------------------------------------------------------
    // CHAPTER 3 (11.2s - 17.4s): Drag real port-to-port bezier wires!
    // ------------------------------------------------------------------
    onBeat?.(3)
    a.mark('ch3-wires')
    await a.set({
      chapter: 3,
      selectedId: 'establish',
      cameraFocus: a.rect('cam-wires', { layout: true }),
      cameraMax: 1.32,
    })
    await a.wait(650)

    // Helper: convert live stage pointer coord -> #world local coord
    const toWorld = (pt: { x: number; y: number }): [number, number] => {
      const wr = a.rect('canvas-world')
      const pr = a.rect('port-ref-id-out')
      const est = a.rect('port-est-in')
      // Derive live effective world scale from known world distance between ref-identity.out (251,110) and establish.in (20,380)
      const dxStage = pr.x + pr.width / 2 - (est.x + est.width / 2)
      const scale = dxStage !== 0 ? Math.abs(dxStage / (251 - 20)) : WORLD_TRANSFORM.scale
      return [(pt.x - wr.x) / scale, (pt.y - wr.y) / scale]
    }

    // Drag 1: Kira Identity port.out -> Shot 1 port.in
    await a.move({ at: 'port-ref-id-out', x: 0.5, y: 0.5 })
    await a.set({ linkFrom: 'ref-identity' })
    await a.drag(
      { at: 'port-est-in', x: 0.5, y: 0.5 },
      (at) => {
        const [wx, wy] = toWorld(at)
        a.put({ dragWire: { from: [251, 110], to: [wx, wy], color: '#d5a6ff' } })
      },
      { duration: 850, cursor: 'preserve' },
    )
    await a.set({ dragWire: null, linkFrom: '', identityWired: true })
    await a.wait(850)

    // Drag 2: Platform 9 Rain set port.out -> Shot 2 port.in
    await a.move({ at: 'port-ref-loc-out', x: 0.5, y: 0.5 })
    await a.set({ linkFrom: 'ref-location' })
    await a.drag(
      { at: 'port-tok-in', x: 0.5, y: 0.5 },
      (at) => {
        const [wx, wy] = toWorld(at)
        a.put({ dragWire: { from: [563, 110], to: [wx, wy], color: '#7fb6ee' } })
      },
      { duration: 850, cursor: 'preserve' },
    )
    await a.set({ dragWire: null, linkFrom: '', locationWired: true, selectedId: 'token' })
    await a.wait(900)

    // ------------------------------------------------------------------
    // CHAPTER 4 (17.4s - 23.0s): Generate shots + Fork Variant in Inspector
    // ------------------------------------------------------------------
    onBeat?.(4)
    a.mark('ch4-render')
    await a.set({
      chapter: 4,
      selectedId: 'token',
      cameraFocus: a.rect('cam-inspector', { layout: true }),
      cameraMax: 1.32,
    })
    await a.wait(650)

    await a.move({ at: 'ins-generate', x: 0.65, y: 0.52 })
    await a.click()
    await a.set({ renderingShots: true })
    await a.wait(620)
    await a.set({ rendered1: true })
    await a.wait(520)
    await a.set({ rendered2: true })
    await a.wait(520)
    await a.set({ rendered3: true, renderingShots: false })
    await a.wait(650)

    // Fork Dutch-angle variant from Shot 2
    await a.move({ at: 'ins-variant', x: 0.5, y: 0.5 })
    await a.click()
    await a.set({ hasVariant: true, renderingVariant: true, selectedId: 'token-dutch' })
    await a.wait(650)
    await a.set({ renderedVariant: true, renderingVariant: false })
    await a.wait(750)

    // ------------------------------------------------------------------
    // CHAPTER 5 (23.0s - 26.8s): Toggle Impact Lens + Approve Hero Take
    // ------------------------------------------------------------------
    onBeat?.(5)
    a.mark('ch5-impact')
    await a.set({
      chapter: 5,
      selectedId: 'token',
      cameraFocus: a.rect('cam-impact', { layout: true }),
      cameraMax: 1.15,
    })
    await a.wait(550)

    await a.move({ at: 'tb-impact', x: 0.65, y: 0.52 })
    await a.click()
    await a.set({ impactLens: true })
    await a.wait(950)

    await a.move({ at: 'ins-approve', x: 0.65, y: 0.52 })
    await a.click()
    await a.set({ approvedShot2: true })
    await a.wait(850)

    // ------------------------------------------------------------------
    // CHAPTER 6 (26.8s - 30.0s): Pull back to full workspace + timeline sweep
    // ------------------------------------------------------------------
    onBeat?.(6)
    a.mark('ch6-payoff')
    await a.set({ chapter: 6, cameraFocus: null, playingClip: 0 })
    await a.move('rest')
    await a.wait(680)
    await a.set({ playingClip: 1 })
    await a.wait(680)
    await a.set({ playingClip: 2 })
    await a.wait(950)

    // Caused reset via Undo for seamless loop
    await a.key('cmd+z')
    await a.set({
      ...INITIAL_DEMO_STATE,
    })
    await a.wait(500)
  }
}

export function RocketShowcaseDemo() {
  const [store] = useState(createStoryboardStore)
  const [replayKey, setReplayKey] = useState(0)
  const [speed, setSpeed] = useState<1 | 1.25>(1)
  const [cleanMode, setCleanMode] = useState(false)
  const [activeChapter, setActiveChapter] = useState<ChapterId>(1)
  const [elapsedMs, setElapsedMs] = useState(0)

  useEffect(() => {
    const start = performance.now()
    let raf = 0
    const loopDuration = DEMO_DURATION_MS / speed
    const tick = (now: number) => {
      const mod = (now - start) % loopDuration
      setElapsedMs(mod * speed)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [replayKey, speed])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'h' || e.key === 'H') setCleanMode((v) => !v)
      if (e.key === 'Escape') setCleanMode(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const progressPct = Math.min(100, (elapsedMs / DEMO_DURATION_MS) * 100)
  const script = useMemo(() => createDemoScript(setActiveChapter), [])

  return (
    <div className="rsd-page" data-clean={cleanMode}>
      {!cleanMode ? (
        <header className="rsd-topbar">
          <div className="rsd-topbar__left">
            <Link href="/" className="rsd-back">
              <ArrowLeft size={14} />
              <span>Frameby</span>
            </Link>
            <div className="rsd-title-pill">
              <span className="rsd-title-dot" />
              <span>30s Product Showcase · Actual Studio Canvas</span>
            </div>
          </div>

          <div className="rsd-topbar__right">
            <button
              type="button"
              className="rsd-btn"
              data-active={speed === 1.25 || undefined}
              onClick={() => setSpeed((v) => (v === 1 ? 1.25 : 1))}
            >
              <span>{speed}× Speed</span>
            </button>
            <button
              type="button"
              className="rsd-btn"
              onClick={() => {
                setActiveChapter(1)
                setReplayKey((k) => k + 1)
              }}
            >
              <RotateCcw size={13} />
              <span>Replay 30s</span>
            </button>
            <button
              type="button"
              className="rsd-btn"
              onClick={() => setCleanMode(true)}
              title="Hide outer bar for clean fullscreen screen recording (H / Esc)"
            >
              <EyeOff size={13} />
              <span>Clean Record Mode</span>
            </button>
          </div>
        </header>
      ) : (
        <button
          type="button"
          className="rsd-btn rsd-exit-clean"
          onClick={() => setCleanMode(false)}
        >
          <Eye size={13} />
          <span>Show Controls (Esc)</span>
        </button>
      )}

      <main className="rsd-main">
        <div className="rsd-stage-frame look-frameby demo-screenstudio">
          <Stage<DemoState>
            key={replayKey}
            width={1440}
            height={810}
            initial={INITIAL_DEMO_STATE}
            poster={POSTER_DEMO_STATE}
            script={script}
            play="loop"
            speed={speed}
            theme="dark"
            fill
            keys="top"
            cursor={{ at: REST_AT, style: 'arrow', ripple: true, idle: false }}
          >
            {(s) => {
              const chapterInfo = CHAPTERS.find((c) => c.id === s.chapter) ?? CHAPTERS[0]
              return (
                <>
                  <Camera
                    focus={s.cameraFocus}
                    pad={24}
                    max={s.cameraMax}
                    duration={950}
                    feather={24}
                    ease="camera"
                  >
                    <RealFramebyStudioScene s={s} store={store} />
                  </Camera>

                  {/* Pinned Screen-Studio Product Explanation Pill */}
                  <div className="demo-caption-bar">
                    <span className="demo-caption-step">
                      <Swap id={chapterInfo.id}>{chapterInfo.step}</Swap>
                    </span>
                    <span className="demo-caption-text">
                      <Swap id={chapterInfo.id}>{chapterInfo.caption}</Swap>
                    </span>
                  </div>
                </>
              )
            }}
          </Stage>
        </div>

        {!cleanMode && (
          <div className="rsd-timeline">
            <div className="rsd-progress-track">
              <div className="rsd-progress-fill" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="rsd-chapters">
              {CHAPTERS.map((ch) => (
                <div
                  key={ch.id}
                  className="rsd-chapter"
                  data-active={activeChapter === ch.id}
                >
                  <span className="rsd-chapter__num">0{ch.id}</span>
                  <span className="rsd-chapter__label">{ch.label}</span>
                  <Film size={11} style={{ marginLeft: 'auto', opacity: 0.45 }} />
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
