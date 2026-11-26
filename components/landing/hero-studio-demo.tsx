'use client'

import { useLayoutEffect, useRef, useState } from 'react'
import {
  Check,
  Diamond,
  Eye,
  Film,
  GitBranch,
  Link2,
  Play,
  SlidersHorizontal,
} from 'lucide-react'
import { Stage } from '@/components/stageshow/kit/stage'
import { Window, Bar, Text } from '@/components/stageshow/kit/window'
import { Badge } from '@/components/stageshow/kit/controls/Badge'
import { Button } from '@/components/stageshow/kit/controls/Button'
import { Connector } from '@/components/stageshow/kit/motion/Connector'
import { Count } from '@/components/stageshow/kit/motion/Count'
import { States } from '@/components/stageshow/kit/motion/States'
import type { Act } from '@/components/stageshow/kit/act'
import type { Layout } from '@/components/stageshow/kit/looks'
import type { Rect } from '@/components/stageshow/kit/measure'
import './look-frameby.css'
import './hero-studio-demo.css'

type Mode = 'graph' | 'compare' | 'animatic'

/* ============================================================================
   MODE 1: GRAPH & CONTINUITY (3-panel Frameby Studio with Impact Lens + Inspector)
   ============================================================================ */

type GraphState = {
  lens: boolean
  selected: 'shot-2' | 'variant'
  approved: boolean
}

const graphInitial: GraphState = { lens: false, selected: 'shot-2', approved: false }
const graphPoster: GraphState = { lens: true, selected: 'variant', approved: true }

const GRAPH_REST = {
  wide: { x: 640, y: 416 },
  compact: { x: 304, y: 200 },
}

async function graphScript(a: Act<GraphState>) {
  await a.wait(850)

  // 1. Toggle Impact Lens to illuminate every shot inheriting Identity Lock
  if (a.layout === 'wide') {
    a.mark('lens')
    await a.move({ at: 'impact-lens', x: 0.72, y: 0.55 })
    await a.wait(160)
    await a.click()
    await a.set({ lens: true })
    await a.wait(900)
  } else {
    await a.set({ lens: true })
    await a.wait(400)
  }

  // 2. Select Variant 2.1 on the board (inspector crossfades to Variant 2.1)
  a.mark('select')
  await a.move({ at: 'variant', x: 0.76, y: 0.36 })
  await a.wait(160)
  await a.click()
  await a.set({ selected: 'variant' })
  await a.wait(700)

  // 3. Approve take from the inspector (or card action on compact)
  a.mark('approve')
  await a.move({ at: 'approve', x: 0.74, y: 0.54 })
  await a.wait(180)
  await a.click()
  await a.set({ approved: true })

  // Clear cursor to open canvas and hold the approved cut
  await a.move('rest')
  a.mark('payoff')
  await a.wait(2500)

  // 4. Caused reset via Undo
  a.mark('undo')
  await a.key('cmd+z')
  await a.set({ approved: false })
  await a.wait(320)
  await a.set({ selected: 'shot-2', lens: false })
  await a.wait(700)
}

function StatusLabel({ approved }: { approved: boolean }) {
  const words = useRef<HTMLSpanElement[]>([])
  const [widths, setWidths] = useState<number[]>([])
  useLayoutEffect(() => {
    setWidths(words.current.map((el) => el.offsetWidth))
  }, [])
  const active = approved ? 1 : 0
  const shrink = widths.length === 2 && widths[active]! < widths[1 - active]!
  return (
    <span
      className="hsd-status-label"
      data-shrink={shrink || undefined}
      style={widths.length ? { width: widths[active] } : undefined}
    >
      {['Candidate', 'Approved'].map((word, idx) => (
        <span
          key={word}
          ref={(el) => {
            if (el) words.current[idx] = el
          }}
          className="hsd-status-word"
          data-on={idx === active || undefined}
        >
          {word}
        </span>
      ))}
    </span>
  )
}

function GraphSidebar({ s }: { s: GraphState }) {
  return (
    <aside className="hsd-side">
      <div className="hsd-side__project">
        <span className="hsd-side__dot" aria-hidden />
        <Text className="hsd-side__name">Night Platform</Text>
      </div>

      <section className="hsd-side__group">
        <div className="hsd-side__label">Storyboard</div>
        <div className="hsd-side__list">
          <div className="hsd-nav">
            <Diamond size={12} strokeWidth={2} className="hsd-nav__ico" />
            <Text className="hsd-nav__text">01 · Platform arrival</Text>
            <span className="hsd-nav__num">1</span>
          </div>
          <div className="hsd-nav" data-active={s.selected === 'shot-2' || undefined}>
            <Diamond size={12} strokeWidth={2} className="hsd-nav__ico" />
            <Text className="hsd-nav__text">02 · Brass ring cue</Text>
            <span className="hsd-nav__num">2</span>
          </div>
          <div className="hsd-nav hsd-nav--child" data-active={s.selected === 'variant' || undefined}>
            <GitBranch size={12} strokeWidth={2} className="hsd-nav__ico hsd-nav__ico--mint" />
            <Text className="hsd-nav__text">2.1 · Light streak</Text>
            <span className="hsd-nav__approved" data-on={s.approved || undefined} />
          </div>
          <div className="hsd-nav">
            <Diamond size={12} strokeWidth={2} className="hsd-nav__ico" />
            <Text className="hsd-nav__text">03 · Train passes</Text>
            <span className="hsd-nav__num">3</span>
          </div>
        </div>
      </section>

      <div className="hsd-side__rule" />

      <section className="hsd-side__group">
        <div className="hsd-side__label">References</div>
        <div className="hsd-side__list">
          <div className="hsd-nav" data-lit={s.lens || undefined}>
            <Link2 size={12} strokeWidth={2} className="hsd-nav__ico hsd-nav__ico--ref" />
            <Text className="hsd-nav__text">Hana · Turnaround</Text>
          </div>
          <div className="hsd-nav">
            <Link2 size={12} strokeWidth={2} className="hsd-nav__ico hsd-nav__ico--ref" />
            <Text className="hsd-nav__text">Elevated Station</Text>
          </div>
          {[78, 62, 86, 70].map((w, i) => (
            <div key={i} className="hsd-nav">
              <Bar w={12} h={12} r={3} tone={2} />
              <Bar w={w} h={6} tone={2} />
            </div>
          ))}
        </div>
      </section>
    </aside>
  )
}

function GraphWide({ s }: { s: GraphState }) {
  const inspectingVariant = s.selected === 'variant'
  return (
    <div className="hsd-workspace">
      <div className="hsd-center">
        <header className="hsd-toolbar">
          <div className="hsd-toolbar__left">
            <Text className="hsd-toolbar__title">Storyboard</Text>
            <span className="hsd-toolbar__sep" />
            <button
              type="button"
              data-target="impact-lens"
              className="hsd-lens-btn"
              data-on={s.lens || undefined}
              tabIndex={-1}
            >
              <Eye size={12} strokeWidth={2} />
              <span>Impact lens</span>
            </button>
          </div>
          <div className="hsd-toolbar__right">
            <span className="hsd-cut-pill" data-on={s.approved || undefined}>
              <span className="hsd-cut-pill__dot" />
              <Count value={s.approved ? 3 : 2} format={(n) => `${n} / 3 locked`} duration={440} />
            </span>
          </div>
        </header>

        <section className="hsd-canvas" data-lens={s.lens || undefined}>
          {/* Reference Node: Hana Turnaround */}
          <article
            className="hsd-node hsd-node--ref"
            data-target="node-ref"
            data-impact={s.lens || undefined}
            style={{ left: 20, top: 18 }}
          >
            <div className="hsd-node__head">
              <span className="hsd-tag hsd-tag--ref">Identity</span>
              <span className="hsd-node__id">Required</span>
            </div>
            <div className="hsd-node__media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/storyboard/templates/character/ref-identity.webp" alt="" />
            </div>
            <div className="hsd-node__foot">
              <Text className="hsd-node__title">Hana · Turnaround</Text>
            </div>
          </article>

          {/* Keyframe 01 */}
          <article
            className="hsd-node"
            data-target="node-shot1"
            data-impact={s.lens || undefined}
            style={{ left: 20, top: 184 }}
          >
            <div className="hsd-node__head">
              <span className="hsd-tag">Keyframe</span>
              <span className="hsd-node__id">01</span>
            </div>
            <div className="hsd-node__media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/storyboard/templates/character/shot-1.webp" alt="" />
            </div>
            <div className="hsd-node__foot">
              <Text className="hsd-node__title">Platform arrival</Text>
            </div>
          </article>

          {/* Keyframe 02 */}
          <article
            className="hsd-node"
            data-target="node-shot2"
            data-selected={s.selected === 'shot-2' || undefined}
            data-impact={s.lens || undefined}
            style={{ left: 242, top: 18 }}
          >
            <div className="hsd-node__head">
              <span className="hsd-tag">Keyframe</span>
              <span className="hsd-node__id">02</span>
            </div>
            <div className="hsd-node__media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/storyboard/templates/character/shot-2.webp" alt="" />
            </div>
            <div className="hsd-node__foot">
              <Text className="hsd-node__title">Brass ring cue</Text>
            </div>
          </article>

          {/* Variant 2.1 (Focal take) */}
          <article
            className="hsd-node hsd-node--variant"
            data-target="variant"
            data-selected={s.selected === 'variant' || undefined}
            data-approved={s.approved || undefined}
            data-impact={s.lens || undefined}
            style={{ left: 242, top: 184 }}
          >
            <div className="hsd-node__head">
              <span className="hsd-tag hsd-tag--variant">Variant 2.1</span>
              <Badge tone={s.approved ? 'success' : 'neutral'} dot className="hsd-status-badge">
                <StatusLabel approved={s.approved} />
              </Badge>
            </div>
            <div className="hsd-node__media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/storyboard/templates/character/variant-1.webp" alt="" />
            </div>
            <div className="hsd-node__foot">
              <Text className="hsd-node__title">Light streak close-up</Text>
            </div>
          </article>

          {/* Keyframe 03 (right edge column) */}
          <article
            className="hsd-node"
            data-target="node-shot3"
            data-impact={s.lens || undefined}
            style={{ left: 464, top: 108 }}
          >
            <div className="hsd-node__head">
              <span className="hsd-tag">Keyframe</span>
              <span className="hsd-node__id">03</span>
            </div>
            <div className="hsd-node__media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/storyboard/templates/character/shot-3.webp" alt="" />
            </div>
            <div className="hsd-node__foot">
              <Text className="hsd-node__title">Train passes</Text>
            </div>
          </article>

          {/* Bottom Timeline Strip inside center workspace */}
          <footer className="hsd-mini-timeline">
            <span className="hsd-mini-timeline__label">
              <Film size={12} strokeWidth={2} />
              Timeline · 3 shots · 7.5s
            </span>
            <div className="hsd-mini-clips">
              <div className="hsd-mini-clip">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/storyboard/templates/character/shot-1.webp" alt="" />
                <span>01</span>
              </div>
              <div className="hsd-mini-clip" data-active>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={
                    s.approved
                      ? '/storyboard/templates/character/variant-1.webp'
                      : '/storyboard/templates/character/shot-2.webp'
                  }
                  alt=""
                />
                <span>{s.approved ? '2.1' : '02'}</span>
              </div>
              <div className="hsd-mini-clip">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/storyboard/templates/character/shot-3.webp" alt="" />
                <span>03</span>
              </div>
            </div>
          </footer>
        </section>
      </div>

      {/* Right Inspector Panel (bleeds past right edge on right margin filler) */}
      <aside className="hsd-inspector">
        <div className="hsd-inspector__head">
          <SlidersHorizontal size={12} strokeWidth={2} className="hsd-nav__ico" />
          <Text className="hsd-inspector__title">Inspector</Text>
        </div>

        <div className="hsd-inspector__body">
          <div className="hsd-inspector__name">
            <States
              value={inspectingVariant ? 'v' : 'k'}
              align="start"
              states={{
                k: '02 · Brass ring cue',
                v: '2.1 · Light streak',
              }}
            />
          </div>

          <div className="hsd-inspector__preview">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={
                inspectingVariant
                  ? '/storyboard/templates/character/variant-1.webp'
                  : '/storyboard/templates/character/shot-2.webp'
              }
              alt=""
            />
          </div>

          <div className="hsd-inspector__specs">
            <div className="hsd-spec-box">
              <span className="hsd-spec-box__k">Lens</span>
              <span className="hsd-spec-box__v">{inspectingVariant ? '50mm · Dutch' : '85mm · Eye'}</span>
            </div>
            <div className="hsd-spec-box">
              <span className="hsd-spec-box__k">Duration</span>
              <span className="hsd-spec-box__v">2.5s · 16:9</span>
            </div>
          </div>

          <div className="hsd-inspector__refs">
            <div className="hsd-side__label">Linked references</div>
            <div className="hsd-ref-pill" data-lit={s.lens || undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/storyboard/templates/character/ref-identity.webp" alt="" />
              <span>Hana · Identity</span>
              <span className="hsd-ref-pill__policy">Required</span>
            </div>
          </div>

          <div className="hsd-inspector__action">
            <Button
              data-target="approve"
              size="small"
              variant={s.approved ? 'secondary' : 'primary'}
              icon={s.approved ? <Check size={12} strokeWidth={2.4} /> : undefined}
              className="hsd-approve-btn"
            >
              {s.approved ? 'Approved for cut' : 'Approve take'}
            </Button>
          </div>
        </div>
      </aside>
    </div>
  )
}

function GraphCompact({ s }: { s: GraphState }) {
  return (
    <div className="hsd-compact">
      <div className="hsd-compact__body">
        <div className="hsd-parent-strip" data-selected={s.selected === 'shot-2' || undefined}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/storyboard/templates/character/shot-2.webp" alt="" className="hsd-parent-strip__thumb" />
          <div className="hsd-parent-strip__info">
            <Text className="hsd-node__title">02 · Brass ring cue</Text>
            <span className="hsd-node__sub">Identity locked</span>
          </div>
          <span className="hsd-cut-pill hsd-cut-pill--sm" data-on={s.approved || undefined}>
            <span className="hsd-cut-pill__dot" />
            <Count value={s.approved ? 3 : 2} format={(n) => `${n}/3`} duration={440} />
          </span>
        </div>

        <div className="hsd-compact__stem" data-on={s.approved || undefined} />

        <article
          className="hsd-node hsd-node--variant hsd-node--compact"
          data-target="variant"
          data-selected={s.selected === 'variant' || undefined}
          data-approved={s.approved || undefined}
        >
          <div className="hsd-node__head">
            <span className="hsd-tag hsd-tag--variant">Variant 2.1</span>
            <Badge tone={s.approved ? 'success' : 'neutral'} dot className="hsd-status-badge">
              <StatusLabel approved={s.approved} />
            </Badge>
          </div>
          <div className="hsd-node__media hsd-node__media--compact">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/storyboard/templates/character/variant-1.webp" alt="" />
          </div>
          <div className="hsd-node__meta">
            <Text className="hsd-node__title">Light streak close-up</Text>
            <span className="hsd-node__sub">50mm · Dutch · 2.5s</span>
          </div>
          <div className="hsd-node__actions">
            <Button
              data-target="approve"
              size="small"
              variant={s.approved ? 'secondary' : 'primary'}
              icon={s.approved ? <Check size={12} strokeWidth={2.4} /> : undefined}
              className="hsd-approve-btn"
            >
              {s.approved ? 'Approved for cut' : 'Approve take'}
            </Button>
          </div>
        </article>
      </div>
    </div>
  )
}

function GraphScene({ s, rect, layout }: { s: GraphState; rect: (name: string) => Rect; layout: Layout }) {
  const compact = layout === 'compact'
  const refN = rect('node-ref')
  const shot2 = rect('node-shot2')
  const variant = rect('variant')
  const shot3 = rect('node-shot3')
  const ready = !compact && refN.width > 0 && shot2.width > 0 && variant.width > 0 && shot3.width > 0

  return (
    <>
      <Window
        url={compact ? 'frameby.local/night-platform' : 'localhost:3000/projects/night-platform'}
        lights="grey"
        sidebarWidth={194}
        sidebar={compact ? undefined : <GraphSidebar s={s} />}
        className="hsd-win"
        body={{ 'data-crop': '' }}
      >
        {compact ? <GraphCompact s={s} /> : <GraphWide s={s} />}
      </Window>

      {ready && (
        <>
          <Connector
            from={{ x: refN.x + refN.width, y: refN.y + 82 }}
            to={{ x: shot2.x, y: shot2.y + 82 }}
            route="curve"
            show
            dots="both"
            className={s.lens ? 'hsd-wire hsd-wire--lens' : 'hsd-wire hsd-wire--subtle'}
          />
          <Connector
            from={{ x: refN.x + refN.width, y: refN.y + 104 }}
            to={{ x: variant.x, y: variant.y + 74 }}
            route="curve"
            show
            dots="both"
            className={s.lens ? 'hsd-wire hsd-wire--lens' : 'hsd-wire hsd-wire--subtle'}
          />
          <Connector
            from={{ x: variant.x + variant.width, y: variant.y + 84 }}
            to={{ x: shot3.x, y: shot3.y + 84 }}
            route="curve"
            show={s.approved}
            dots="both"
            className="hsd-wire hsd-wire--approved"
          />
        </>
      )}

      <span data-target="rest" style={{ position: 'absolute', left: GRAPH_REST[layout].x, top: GRAPH_REST[layout].y }} />
    </>
  )
}

/* ============================================================================
   MODE 2: COMPARE TAKES (Side-by-side vision scoring & take lock)
   ============================================================================ */

type CompareState = {
  picked: 'a' | 'b'
  locked: boolean
}

const compareInitial: CompareState = { picked: 'a', locked: false }
const comparePoster: CompareState = { picked: 'b', locked: true }

async function compareScript(a: Act<CompareState>) {
  await a.wait(700)
  a.mark('pick-b')
  await a.move({ at: 'take-b', x: 0.72, y: 0.45 })
  await a.wait(160)
  await a.click()
  await a.set({ picked: 'b' })
  await a.wait(700)

  a.mark('lock')
  await a.move({ at: 'pin-winner', x: 0.72, y: 0.54 })
  await a.wait(180)
  await a.click()
  await a.set({ locked: true })
  await a.move('rest')
  await a.wait(2400)

  await a.key('cmd+z')
  await a.set({ locked: false, picked: 'a' })
  await a.wait(650)
}

function CompareScene({ s, layout }: { s: CompareState; layout: Layout }) {
  const compact = layout === 'compact'
  return (
    <>
      <Window
        url="localhost:3000/projects/aura-s1/compare"
        lights="grey"
        className="hsd-win hsd-win--compare"
        body={{ 'data-crop': '' }}
      >
        <div className="hsd-compare">
          <header className="hsd-compare__head">
            <div>
              <Text className="hsd-compare__title">Compare takes · 03 Hero packshot</Text>
              <span className="hsd-compare__sub">
                Vision continuity cues against Aura S1 Product Lock
              </span>
            </div>
            <Button
              data-target="pin-winner"
              size="small"
              variant={s.locked ? 'secondary' : 'primary'}
              icon={s.locked ? <Check size={12} strokeWidth={2.4} /> : undefined}
              className="hsd-pin-btn"
            >
              {s.locked ? 'Pinned to timeline' : 'Pin selected take'}
            </Button>
          </header>

          <div className="hsd-compare__grid" data-compact={compact || undefined}>
            <article className="hsd-take" data-picked={s.picked === 'a' || undefined}>
              <div className="hsd-take__img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/storyboard/templates/product/shot-3.webp" alt="" />
                <span className="hsd-take__tag">Take A · Studio slate</span>
              </div>
              <div className="hsd-take__scores">
                <span>Product <b>96%</b></span>
                <span>Lighting <b>91%</b></span>
                <span>Framing <b>89%</b></span>
              </div>
            </article>

            <article
              className="hsd-take"
              data-target="take-b"
              data-picked={s.picked === 'b' || undefined}
              data-locked={(s.picked === 'b' && s.locked) || undefined}
            >
              <div className="hsd-take__img">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/storyboard/templates/product/variant-1.webp" alt="" />
                <span className="hsd-take__tag">Take B · Daylight travertine</span>
                <Badge tone={s.locked ? 'success' : 'neutral'} dot className="hsd-take__badge">
                  <StatusLabel approved={s.locked} />
                </Badge>
              </div>
              <div className="hsd-take__scores">
                <span>Product <b>98%</b></span>
                <span>Lighting <b>95%</b></span>
                <span>Framing <b>94%</b></span>
              </div>
            </article>
          </div>
        </div>
      </Window>
      <span data-target="rest" style={{ position: 'absolute', left: compact ? 300 : 940, top: compact ? 320 : 410 }} />
    </>
  )
}

/* ============================================================================
   MODE 3: LIVE ANIMATIC THEATRE (Real shot cuts synced to beat markers)
   ============================================================================ */

type AnimaticState = {
  shot: 0 | 1 | 2 | 3
}

const ANIMATIC_SHOTS = [
  { id: '01', name: 'Valley ridge', tc: '00:00:12', dur: '2.5s', img: '/storyboard/shot-1.webp', pos: 12 },
  { id: '02', name: 'Approach gate', tc: '00:03:04', dur: '2.0s', img: '/storyboard/shot-2.webp', pos: 37 },
  { id: '03', name: 'Inner hall', tc: '00:05:18', dur: '3.0s', img: '/storyboard/shot-3.webp', pos: 63 },
  { id: '04', name: 'Gate threshold', tc: '00:08:06', dur: '2.5s', img: '/storyboard/shot-5.webp', pos: 86 },
] as const

async function animaticScript(a: Act<AnimaticState>) {
  for (const shot of [0, 1, 2, 3] as const) {
    a.mark(`shot-${shot}`)
    await a.set({ shot })
    await a.wait(1900)
  }
}

function AnimaticScene({ s, layout }: { s: AnimaticState; layout: Layout }) {
  const compact = layout === 'compact'
  const current = ANIMATIC_SHOTS[s.shot]!
  return (
    <Window
      url="localhost:3000/projects/outpost-crossing/theatre"
      lights="grey"
      className="hsd-win hsd-win--theatre"
      body={{ 'data-crop': '' }}
    >
      <div className="hsd-theatre" data-compact={compact || undefined}>
        <div className="hsd-theatre__viewport">
          {ANIMATIC_SHOTS.map((item, idx) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={item.id}
              src={item.img}
              alt=""
              className="hsd-theatre__frame"
              data-active={idx === s.shot || undefined}
            />
          ))}
          <div className="hsd-theatre__hud">
            <span className="hsd-theatre__badge">
              <Play size={10} fill="currentColor" strokeWidth={0} />
              24 FPS · ANIMATIC
            </span>
            <span className="hsd-theatre__tc">{current.tc}</span>
          </div>
          <div className="hsd-theatre__caption">
            <span>{current.id} · {current.name}</span>
            <span>{current.dur}</span>
          </div>
        </div>

        <div className="hsd-theatre__rack">
          <div className="hsd-theatre__clips">
            {ANIMATIC_SHOTS.map((item, idx) => (
              <div key={item.id} className="hsd-theatre__clip" data-active={idx === s.shot || undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.img} alt="" />
                <span>{item.id}</span>
              </div>
            ))}
            <span className="hsd-theatre__playhead" style={{ left: `${current.pos}%` }} />
          </div>
        </div>
      </div>
    </Window>
  )
}

/* ============================================================================
   EXPORTED INTERACTIVE HERO STUDIO
   ============================================================================ */

const MODES: { id: Mode; num: string; label: string; caption: string }[] = [
  { id: 'graph', num: '01', label: 'Graph & Impact Lens', caption: 'Inspect reference dependencies and lock variants directly into the sequence.' },
  { id: 'compare', num: '02', label: 'Compare Takes', caption: 'Score alternate generations side by side against pinned product references.' },
  { id: 'animatic', num: '03', label: 'Animatic Theatre', caption: 'Preview cuts, durations and pacing in real time before rendering video.' },
]

export function HeroStudioDemo() {
  const [mode, setMode] = useState<Mode>('graph')
  const activeMeta = MODES.find((m) => m.id === mode)!

  return (
    <div className="hsd-shell">
      <div className="hsd-tabs" role="tablist" aria-label="Studio workspace views">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="tab"
            aria-selected={mode === m.id}
            className="hsd-tab"
            data-active={mode === m.id || undefined}
            onClick={() => setMode(m.id)}
          >
            <span className="hsd-tab__num">{m.num}</span>
            <span className="hsd-tab__label">{m.label}</span>
          </button>
        ))}
        <span className="hsd-tabs__caption">{activeMeta.caption}</span>
      </div>

      <div className="hsd-stage-wrap" suppressHydrationWarning>
        {mode === 'graph' && (
          <Stage<GraphState>
            key="graph"
            width={1120}
            height={524}
            compact={{ below: 760, width: 358, height: 356 }}
            theme="dark"
            initial={graphInitial}
            poster={graphPoster}
            script={graphScript}
            cursor={{ at: GRAPH_REST }}
            keys={{ wide: 'bottom-left', compact: 'top' }}
            className="look-frameby hsd"
          >
            {(s, rect, layout) => <GraphScene s={s} rect={rect} layout={layout} />}
          </Stage>
        )}

        {mode === 'compare' && (
          <Stage<CompareState>
            key="compare"
            width={1120}
            height={524}
            compact={{ below: 760, width: 358, height: 356 }}
            theme="dark"
            initial={compareInitial}
            poster={comparePoster}
            script={compareScript}
            cursor={{ at: { wide: { x: 940, y: 410 }, compact: { x: 300, y: 320 } } }}
            keys={{ wide: 'bottom-left', compact: 'top' }}
            className="look-frameby hsd"
          >
            {(s, _rect, layout) => <CompareScene s={s} layout={layout} />}
          </Stage>
        )}

        {mode === 'animatic' && (
          <Stage<AnimaticState>
            key="animatic"
            width={1120}
            height={524}
            compact={{ below: 760, width: 358, height: 356 }}
            theme="dark"
            initial={{ shot: 0 }}
            poster={{ shot: 2 }}
            script={animaticScript}
            className="look-frameby hsd"
          >
            {(s, _rect, layout) => <AnimaticScene s={s} layout={layout} />}
          </Stage>
        )}
      </div>
    </div>
  )
}
