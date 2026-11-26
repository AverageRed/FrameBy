'use client'

import Link from 'next/link'
import { ArrowRight } from 'lucide-react'
import { Stage } from '@/components/stageshow/kit/stage'
import { Text } from '@/components/stageshow/kit/window'
import { Connector } from '@/components/stageshow/kit/motion/Connector'
import type { Act } from '@/components/stageshow/kit/act'
import type { Layout } from '@/components/stageshow/kit/looks'
import type { Rect } from '@/components/stageshow/kit/measure'
import './look-frameby.css'
import './one-canvas-demo.css'

type S = {
  connected: boolean
  rendered: boolean
}

const initial: S = { connected: false, rendered: false }
const POSTER: S = { connected: true, rendered: true }

async function script(a: Act<S>) {
  await a.wait(220)
  a.mark('connect')
  await a.set({ connected: true })
  await a.wait(420)
  a.mark('render')
  await a.set({ rendered: true })
}

function CanvasScene({ s, rect, layout }: { s: S; rect: (name: string) => Rect; layout: Layout }) {
  const compact = layout === 'compact'
  const refA = rect('oc-ref-a')
  const refB = rect('oc-ref-b')
  const out = rect('oc-out')
  const ready = !compact && refA.width > 0 && refB.width > 0 && out.width > 0

  return (
    <div className="oc-stage-inner" data-compact={compact || undefined} data-crop="">
      {/* Floating Reference 1: Identity turnaround */}
      {compact ? (
        <article className="oc-node oc-node--compact" data-target="oc-ref-a">
          <div className="oc-node__compact-img">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/storyboard/templates/character/ref-identity.webp" alt="" />
          </div>
          <div className="oc-node__compact-info">
            <span className="oc-node__compact-title">Identity Lock · Hana</span>
            <span className="oc-node__compact-sub">ComfyUI · FLUX Kontext</span>
          </div>
        </article>
      ) : (
        <article className="oc-node oc-node--a" data-target="oc-ref-a">
          <div className="oc-node__meta">
            <span>Identity Ref</span>
            <span>ComfyUI · FLUX</span>
          </div>
          <div className="oc-node__img">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/storyboard/templates/character/ref-identity.webp" alt="" />
          </div>
        </article>
      )}

      {/* Floating Reference 2: Bottom-left location mood */}
      {!compact && (
        <article className="oc-node oc-node--b" data-target="oc-ref-b">
          <div className="oc-node__meta">
            <span>Location Ref</span>
            <span>Style Lock</span>
          </div>
          <div className="oc-node__img">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/storyboard/templates/character/ref-location.webp" alt="" />
          </div>
        </article>
      )}

      {/* Floating 2x2 Take Output Grid */}
      <article className="oc-output" data-target="oc-out" data-on={s.rendered || undefined}>
        <div className="oc-node__meta">
          <span>4 Generated Takes · 16:9</span>
          <span>98% continuity</span>
        </div>
        <div className="oc-output__grid" data-crop="">
          {[
            '/storyboard/templates/character/shot-1.webp',
            '/storyboard/templates/character/shot-2.webp',
            '/storyboard/templates/character/shot-3.webp',
            '/storyboard/templates/character/variant-1.webp',
          ].map((src, i) => (
            <div key={src} className="oc-output__cell" style={{ ['--i' as string]: i }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={src} alt="" />
            </div>
          ))}
        </div>
        <div className="oc-output__foot">
          <Text className="oc-output__label">Night Platform · Sequence 01–03</Text>
        </div>
      </article>

      {ready && (
        <>
          <Connector
            from={{ x: refA.x + refA.width, y: refA.y + refA.height * 0.56 }}
            to={{ x: out.x, y: out.y + out.height * 0.36 }}
            route="curve"
            show={s.connected}
            dots="both"
            className="oc-wire"
          />
          <Connector
            from={{ x: refB.x + refB.width, y: refB.y + refB.height * 0.52 }}
            to={{ x: out.x, y: out.y + out.height * 0.68 }}
            route="curve"
            show={s.connected}
            dots="both"
            className="oc-wire oc-wire--mint"
          />
        </>
      )}
    </div>
  )
}

export function OneCanvasSection() {
  return (
    <section className="oc-section">
      <div className="oc-layout">
        <div className="oc-copy">
          <h2>Every model. One canvas.</h2>
          <p>
            Connect local ComfyUI workflows, Ollama, Fal, Replicate or ElevenLabs onto one board.
            Pin identity and location references once — every generated take inherits them.
          </p>
          <div className="oc-actions">
            <Link href="/projects" className="flora-pill flora-pill--green">
              Open studio <ArrowRight size={13} aria-hidden="true" />
            </Link>
            <Link href="/docs/adapters" className="flora-pill flora-pill--dark">
              Model adapters
            </Link>
          </div>
        </div>

        <div className="oc-stage-wrap" id="one-canvas-demo" suppressHydrationWarning>
          <Stage<S>
            width={760}
            height={420}
            compact={{ below: 640, width: 358, height: 344 }}
            theme="dark"
            initial={initial}
            poster={POSTER}
            play="once"
            script={script}
            className="look-frameby oc"
          >
            {(s, rect, layout) => <CanvasScene s={s} rect={rect} layout={layout} />}
          </Stage>
        </div>
      </div>
    </section>
  )
}
