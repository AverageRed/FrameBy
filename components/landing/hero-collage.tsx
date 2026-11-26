'use client'

import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'

export const HERO_FRAMES = [
  {
    slot: 'tl',
    tag: '01 · Night Platform',
    altTag: '03 · Train Passes',
    src: '/storyboard/templates/character/shot-1.webp',
    altSrc: '/storyboard/templates/character/shot-3.webp',
    float: { ax: 9, ay: 12, fx: 0.42, fy: 0.56, px: 0.2, py: 0.8, depth: 18 },
  },
  {
    slot: 'tc',
    tag: 'Ref · Aura S1',
    altTag: 'Ref · Studio Dark',
    src: '/storyboard/templates/product/ref-product.webp',
    altSrc: '/storyboard/templates/product/shot-1.webp',
    float: { ax: 11, ay: 8, fx: 0.36, fy: 0.52, px: 1.4, py: 2.1, depth: 12 },
  },
  {
    slot: 'tr',
    tag: 'Variant 2.1',
    altTag: '02 · Brass Ring',
    src: '/storyboard/templates/character/variant-1.webp',
    altSrc: '/storyboard/templates/character/shot-2.webp',
    float: { ax: 10, ay: 13, fx: 0.48, fy: 0.39, px: 2.7, py: 0.4, depth: 20 },
  },
  {
    slot: 'ml',
    tag: 'Identity Lock',
    altTag: 'Location · Rain',
    src: '/storyboard/templates/character/ref-identity.webp',
    altSrc: '/storyboard/templates/character/ref-location.webp',
    float: { ax: 8, ay: 14, fx: 0.38, fy: 0.5, px: 3.8, py: 1.7, depth: 15 },
  },
  {
    slot: 'mr',
    tag: 'Style · 35mm',
    altTag: 'Outpost · Gate',
    src: '/storyboard/templates/cinematic/ref-style.webp',
    altSrc: '/storyboard/shot-5.webp',
    float: { ax: 9, ay: 13, fx: 0.44, fy: 0.46, px: 5.1, py: 2.9, depth: 16 },
  },
  {
    slot: 'bl',
    tag: 'Macro · 85mm',
    altTag: 'Aura S1 · Basalt',
    src: '/storyboard/templates/product/shot-2.webp',
    altSrc: '/storyboard/templates/product/shot-3.webp',
    float: { ax: 10, ay: 11, fx: 0.5, fy: 0.41, px: 1.9, py: 4.2, depth: 19 },
  },
  {
    slot: 'bc',
    tag: 'Outpost 01',
    altTag: 'Outpost 04 · Mist',
    src: '/storyboard/shot-1.webp',
    altSrc: '/storyboard/shot-4.webp',
    float: { ax: 12, ay: 8, fx: 0.34, fy: 0.49, px: 4.5, py: 3.3, depth: 11 },
  },
  {
    slot: 'br',
    tag: 'Take B · 98%',
    altTag: 'Studio Desk · Graph',
    src: '/storyboard/templates/product/variant-1.webp',
    altSrc: '/storyboard/templates/explainer/shot-4.webp',
    float: { ax: 10, ay: 12, fx: 0.45, fy: 0.53, px: 0.9, py: 5.4, depth: 20 },
  },
] as const

type Slot = (typeof HERO_FRAMES)[number]['slot']
type Side = 'top' | 'bottom' | 'left' | 'right'

type EdgeDef = {
  id: string
  from: Slot
  fromSide: Side
  fromOffset?: number
  to: Slot
  toSide: Side
  toOffset?: number
  accent?: boolean
  cross?: boolean
}

// Outer perimeter ring + interconnected cross-board storyboard threads
const EDGES: EdgeDef[] = [
  // Perimeter ring
  { id: 'tl-tc', from: 'tl', fromSide: 'right', fromOffset: 0.36, to: 'tc', toSide: 'left', toOffset: 0.5 },
  { id: 'tc-tr', from: 'tc', fromSide: 'right', toOffset: 0.36, to: 'tr', toSide: 'left', accent: true },
  { id: 'tl-ml', from: 'tl', fromSide: 'bottom', to: 'ml', toSide: 'top', accent: true },
  { id: 'ml-bl', from: 'ml', fromSide: 'bottom', to: 'bl', toSide: 'top' },
  { id: 'tr-mr', from: 'tr', fromSide: 'bottom', to: 'mr', toSide: 'top' },
  { id: 'mr-br', from: 'mr', fromSide: 'bottom', to: 'br', toSide: 'top', accent: true },
  { id: 'bl-bc', from: 'bl', fromSide: 'right', fromOffset: 0.62, to: 'bc', toSide: 'left', accent: true },
  { id: 'bc-br', from: 'bc', fromSide: 'right', to: 'br', toSide: 'left', toOffset: 0.62 },

  // Cross-canvas storyboard connections (masked smoothly behind the center headline)
  { id: 'x-ml-tr', from: 'ml', fromSide: 'right', fromOffset: 0.32, to: 'tr', toSide: 'left', toOffset: 0.72, accent: true, cross: true },
  { id: 'x-tl-mr', from: 'tl', fromSide: 'right', fromOffset: 0.74, to: 'mr', toSide: 'left', toOffset: 0.34, cross: true },
  { id: 'x-ml-mr', from: 'ml', fromSide: 'right', fromOffset: 0.66, to: 'mr', toSide: 'left', toOffset: 0.68, cross: true },
  { id: 'x-tc-bl', from: 'tc', fromSide: 'bottom', fromOffset: 0.34, to: 'bl', toSide: 'right', toOffset: 0.28, cross: true },
  { id: 'x-tc-br', from: 'tc', fromSide: 'bottom', fromOffset: 0.66, to: 'br', toSide: 'left', toOffset: 0.28, accent: true, cross: true },
  { id: 'x-ml-bc', from: 'ml', fromSide: 'right', fromOffset: 0.84, to: 'bc', toSide: 'top', toOffset: 0.34, cross: true },
  { id: 'x-mr-bc', from: 'mr', fromSide: 'left', fromOffset: 0.84, to: 'bc', toSide: 'top', toOffset: 0.66, accent: true, cross: true },
]

const PERIMETER_EDGES = EDGES.filter((e) => !e.cross)
const CROSS_EDGES = EDGES.filter((e) => e.cross)

type BaseBox = {
  left: number
  top: number
  width: number
  height: number
}

function anchorPoint(
  box: BaseBox,
  dx: number,
  dy: number,
  rotDeg: number,
  side: Side,
  offset = 0.5,
) {
  const cx = box.left + dx + box.width * 0.5
  const cy = box.top + dy + box.height * 0.5
  const shift = offset - 0.5
  let ox = 0
  let oy = 0
  switch (side) {
    case 'left':
      ox = -box.width * 0.5
      oy = box.height * shift
      break
    case 'right':
      ox = box.width * 0.5
      oy = box.height * shift
      break
    case 'top':
      ox = box.width * shift
      oy = -box.height * 0.5
      break
    case 'bottom':
      ox = box.width * shift
      oy = box.height * 0.5
      break
  }
  const rad = (rotDeg * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  return {
    x: cx + ox * cos - oy * sin,
    y: cy + ox * sin + oy * cos,
  }
}

function buildCurve(
  a: { x: number; y: number },
  aSide: Side,
  b: { x: number; y: number },
  bSide: Side,
  cross?: boolean,
) {
  const dx = Math.abs(b.x - a.x)
  const dy = Math.abs(b.y - a.y)
  const horizontal = aSide === 'left' || aSide === 'right'
  const factor = cross ? 0.34 : 0.42
  const pullA = horizontal ? Math.max(54, dx * factor) : Math.max(44, dy * factor)
  const bHoriz = bSide === 'left' || bSide === 'right'
  const pullB = bHoriz ? Math.max(54, dx * factor) : Math.max(44, dy * factor)

  const c1 = {
    x: a.x + (aSide === 'right' ? pullA : aSide === 'left' ? -pullA : 0),
    y: a.y + (aSide === 'bottom' ? pullA : aSide === 'top' ? -pullA : 0),
  }
  const c2 = {
    x: b.x + (bSide === 'right' ? pullB : bSide === 'left' ? -pullB : 0),
    y: b.y + (bSide === 'bottom' ? pullB : bSide === 'top' ? -pullB : 0),
  }

  return `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} C ${c1.x.toFixed(1)} ${c1.y.toFixed(1)}, ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}, ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
}

export function HeroCollage() {
  const uid = useId().replace(/:/g, '')
  const maskId = `flora-cross-mask-${uid}`
  const gradId = `flora-cross-grad-${uid}`

  const wrapRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const maskRectRef = useRef<SVGRectElement>(null)
  const maskHoleRef = useRef<SVGEllipseElement>(null)
  const frameRefs = useRef<Partial<Record<Slot, HTMLElement | null>>>({})
  const baseBoxesRef = useRef<Partial<Record<Slot, BaseBox>>>({})
  const edgeBaseRefs = useRef<Record<string, SVGPathElement | null>>({})
  const edgePulseRefs = useRef<Record<string, SVGPathElement | null>>({})
  const portStartRefs = useRef<Record<string, SVGCircleElement | null>>({})
  const portEndRefs = useRef<Record<string, SVGCircleElement | null>>({})

  const [activeIdx, setActiveIdx] = useState(0)
  const [swapped, setSwapped] = useState<Record<Slot, boolean>>({
    tl: false,
    tc: false,
    tr: false,
    ml: false,
    mr: false,
    bl: false,
    bc: false,
    br: false,
  })

  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const pointer = { tx: 0, ty: 0, x: 0, y: 0 }
    const offsets: Record<Slot, { x: number; y: number; rot: number }> = {
      tl: { x: 0, y: 0, rot: 0 },
      tc: { x: 0, y: 0, rot: 0 },
      tr: { x: 0, y: 0, rot: 0 },
      ml: { x: 0, y: 0, rot: 0 },
      mr: { x: 0, y: 0, rot: 0 },
      bl: { x: 0, y: 0, rot: 0 },
      bc: { x: 0, y: 0, rot: 0 },
      br: { x: 0, y: 0, rot: 0 },
    }

    const updateWires = () => {
      const boxes = baseBoxesRef.current
      for (const edge of EDGES) {
        const fromBox = boxes[edge.from]
        const toBox = boxes[edge.to]
        if (!fromBox || !toBox) continue

        const fo = offsets[edge.from]
        const to = offsets[edge.to]
        const a = anchorPoint(fromBox, fo.x, fo.y, fo.rot, edge.fromSide, edge.fromOffset)
        const b = anchorPoint(toBox, to.x, to.y, to.rot, edge.toSide, edge.toOffset)
        const d = buildCurve(a, edge.fromSide, b, edge.toSide, edge.cross)

        edgeBaseRefs.current[edge.id]?.setAttribute('d', d)
        edgePulseRefs.current[edge.id]?.setAttribute('d', d)

        const p1 = portStartRefs.current[edge.id]
        if (p1) {
          p1.setAttribute('cx', a.x.toFixed(1))
          p1.setAttribute('cy', a.y.toFixed(1))
        }
        const p2 = portEndRefs.current[edge.id]
        if (p2) {
          p2.setAttribute('cx', b.x.toFixed(1))
          p2.setAttribute('cy', b.y.toFixed(1))
        }
      }
    }

    const measureBase = () => {
      const origin = wrap.getBoundingClientRect()
      if (origin.width === 0 || origin.height === 0) return

      const svg = svgRef.current
      if (svg) {
        svg.setAttribute('width', String(origin.width))
        svg.setAttribute('height', String(origin.height))
        svg.setAttribute('viewBox', `0 0 ${origin.width} ${origin.height}`)
      }

      if (maskRectRef.current) {
        maskRectRef.current.setAttribute('width', String(origin.width))
        maskRectRef.current.setAttribute('height', String(origin.height))
      }

      // Position the smooth radial fade-out sanctuary directly over the centered hero text block
      const centerEl = wrap.parentElement?.querySelector('.flora-hero__center') as HTMLElement | null
      if (maskHoleRef.current) {
        if (centerEl) {
          const cr = centerEl.getBoundingClientRect()
          const cx = cr.left - origin.left + cr.width * 0.5
          const cy = cr.top - origin.top + cr.height * 0.5
          const rx = Math.max(290, cr.width * 0.62)
          const ry = Math.max(195, cr.height * 0.62)
          maskHoleRef.current.setAttribute('cx', cx.toFixed(1))
          maskHoleRef.current.setAttribute('cy', cy.toFixed(1))
          maskHoleRef.current.setAttribute('rx', rx.toFixed(1))
          maskHoleRef.current.setAttribute('ry', ry.toFixed(1))
        } else {
          maskHoleRef.current.setAttribute('cx', (origin.width * 0.5).toFixed(1))
          maskHoleRef.current.setAttribute('cy', (origin.height * 0.52).toFixed(1))
          maskHoleRef.current.setAttribute('rx', '360')
          maskHoleRef.current.setAttribute('ry', '230')
        }
      }

      for (const frame of HERO_FRAMES) {
        const el = frameRefs.current[frame.slot]
        if (!el) continue
        // offsetLeft / offsetTop are unaffected by CSS transforms
        baseBoxesRef.current[frame.slot] = {
          left: el.offsetLeft,
          top: el.offsetTop,
          width: el.offsetWidth,
          height: el.offsetHeight,
        }
      }

      updateWires()
    }

    measureBase()
    const ro = new ResizeObserver(measureBase)
    ro.observe(wrap)
    window.addEventListener('resize', measureBase)

    const heroSection = wrap.closest('#hero') as HTMLElement | null
    const onMove = (e: PointerEvent) => {
      if (!heroSection) return
      const r = heroSection.getBoundingClientRect()
      pointer.tx = ((e.clientX - r.left) / r.width - 0.5) * 2
      pointer.ty = ((e.clientY - r.top) / r.height - 0.5) * 2
    }
    const onLeave = () => {
      pointer.tx = 0
      pointer.ty = 0
    }

    if (!reducedMotion && heroSection) {
      heroSection.addEventListener('pointermove', onMove, { passive: true })
      heroSection.addEventListener('pointerleave', onLeave, { passive: true })
    }

    let rafId = 0
    const start = performance.now()

    const tick = (now: number) => {
      const t = (now - start) * 0.001
      pointer.x += (pointer.tx - pointer.x) * 0.06
      pointer.y += (pointer.ty - pointer.y) * 0.06

      for (const frame of HERO_FRAMES) {
        const el = frameRefs.current[frame.slot]
        if (!el) continue
        const f = frame.float
        const dx = Math.sin(t * f.fx + f.px) * f.ax + pointer.x * f.depth
        const dy = Math.cos(t * f.fy + f.py) * f.ay + pointer.y * f.depth * 0.72
        const rot = Math.sin(t * f.fx * 0.7 + f.py) * 0.75 + pointer.x * 0.55

        offsets[frame.slot] = { x: dx, y: dy, rot }
        el.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg)`
      }

      updateWires()
      rafId = window.requestAnimationFrame(tick)
    }

    if (!reducedMotion) {
      rafId = window.requestAnimationFrame(tick)
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId)
      ro.disconnect()
      window.removeEventListener('resize', measureBase)
      if (heroSection) {
        heroSection.removeEventListener('pointermove', onMove)
        heroSection.removeEventListener('pointerleave', onLeave)
      }
    }
  }, [])

  // Cycle active node highlight & gently crossfade alternate takes inside frames
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let step = 0
    const id = window.setInterval(() => {
      step += 1
      const nextIdx = step % HERO_FRAMES.length
      setActiveIdx(nextIdx)
      const slot = HERO_FRAMES[nextIdx]!.slot
      setSwapped((prev) => ({ ...prev, [slot]: !prev[slot] }))
    }, 2200)
    return () => window.clearInterval(id)
  }, [])

  const renderEdge = (edge: EdgeDef, i: number) => (
    <g key={edge.id}>
      <path
        ref={(el) => {
          edgeBaseRefs.current[edge.id] = el
        }}
        className={edge.cross ? 'flora-wire__base flora-wire__base--cross' : 'flora-wire__base'}
      />
      <path
        ref={(el) => {
          edgePulseRefs.current[edge.id] = el
        }}
        className={
          edge.accent
            ? edge.cross
              ? 'flora-wire__pulse flora-wire__pulse--mint flora-wire__pulse--cross'
              : 'flora-wire__pulse flora-wire__pulse--mint'
            : edge.cross
              ? 'flora-wire__pulse flora-wire__pulse--cross'
              : 'flora-wire__pulse'
        }
        style={{ animationDelay: `${i * -0.85}s` }}
      />
      <circle
        ref={(el) => {
          portStartRefs.current[edge.id] = el
        }}
        r={edge.cross ? '2.8' : '3.4'}
        className={edge.accent ? 'flora-wire__port flora-wire__port--mint' : 'flora-wire__port'}
      />
      <circle
        ref={(el) => {
          portEndRefs.current[edge.id] = el
        }}
        r={edge.cross ? '2.8' : '3.4'}
        className={edge.accent ? 'flora-wire__port flora-wire__port--mint' : 'flora-wire__port'}
      />
    </g>
  )

  return (
    <div ref={wrapRef} className="flora-hero__collage" aria-hidden="true">
      <svg ref={svgRef} className="flora-hero__wires">
        <defs>
          <radialGradient id={gradId}>
            <stop offset="0%" stopColor="black" stopOpacity="1" />
            <stop offset="56%" stopColor="black" stopOpacity="0.96" />
            <stop offset="78%" stopColor="black" stopOpacity="0.62" />
            <stop offset="100%" stopColor="black" stopOpacity="0" />
          </radialGradient>
          <mask id={maskId}>
            <rect ref={maskRectRef} x="0" y="0" width="1440" height="800" fill="white" />
            <ellipse
              ref={maskHoleRef}
              cx="720"
              cy="410"
              rx="370"
              ry="230"
              fill={`url(#${gradId})`}
            />
          </mask>
        </defs>

        {/* Cross-board node connections fade smoothly into pure black behind hero typography */}
        <g mask={`url(#${maskId})`}>
          {CROSS_EDGES.map((edge, i) => renderEdge(edge, i + PERIMETER_EDGES.length))}
        </g>

        {/* Outer perimeter connections remain crisp end-to-end */}
        <g>{PERIMETER_EDGES.map((edge, i) => renderEdge(edge, i))}</g>
      </svg>

      {HERO_FRAMES.map((frame, i) => {
        const isAlt = swapped[frame.slot]
        return (
          <figure
            key={frame.slot}
            ref={(el) => {
              frameRefs.current[frame.slot] = el
            }}
            className={`flora-frame flora-frame--${frame.slot}`}
            data-active={activeIdx === i || undefined}
            style={{ ['--frame-i' as string]: i }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={frame.src}
              alt=""
              className="flora-frame__img"
              data-on={!isAlt || undefined}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={frame.altSrc}
              alt=""
              className="flora-frame__img"
              data-on={isAlt || undefined}
            />
            <span className="flora-frame__tag">
              <span className="flora-frame__dot" />
              {isAlt ? frame.altTag : frame.tag}
            </span>
          </figure>
        )
      })}
    </div>
  )
}

export function HeroMobileStrip() {
  return (
    <div className="flora-hero__mobile-strip" aria-hidden="true">
      {HERO_FRAMES.slice(0, 4).map((frame) => (
        <figure key={frame.slot} className="flora-mobile-card">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={frame.src} alt="" />
          <figcaption>{frame.tag}</figcaption>
        </figure>
      ))}
    </div>
  )
}
