'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Stage } from '@/components/stageshow/kit/stage'
import { Connector } from '@/components/stageshow/kit/motion/Connector'
import type { Rect } from '@/components/stageshow/kit/measure'
import './look-frameby.css'
import './workflow-band.css'

type Workflow = {
  id: string
  label: string
  bg: string
  title: string
  desc: string
  refLabel: string
  refImg: string
  outA: string
  outB: string
  href: string
}

const WORKFLOWS: Workflow[] = [
  {
    id: 'product',
    label: 'Product Launch',
    bg: '/storyboard/templates/product/shot-3.webp',
    title: 'Product Lock & Variant Sweeps',
    desc: 'Lock industrial product geometry once, then branch studio basalt and daylight travertine takes without model drift.',
    refLabel: 'Aura S1 · Lock',
    refImg: '/storyboard/templates/product/ref-product.webp',
    outA: '/storyboard/templates/product/shot-2.webp',
    outB: '/storyboard/templates/product/variant-1.webp',
    href: '/projects',
  },
  {
    id: 'character',
    label: 'Character Film',
    bg: '/storyboard/templates/character/shot-1.webp',
    title: 'Turnaround Identity Continuity',
    desc: 'Wire turnaround sheets and rainy station references into every close-up and action beat in the scene.',
    refLabel: 'Hana · Identity',
    refImg: '/storyboard/templates/character/ref-identity.webp',
    outA: '/storyboard/templates/character/shot-2.webp',
    outB: '/storyboard/templates/character/variant-1.webp',
    href: '/projects',
  },
  {
    id: 'narrative',
    label: 'Sci-Fi Narrative',
    bg: '/storyboard/shot-1.webp',
    title: 'Sequence to Playable Animatic',
    desc: 'Build establishing wides, threshold approach shots, and beat-synced cuts you can screen before rendering video.',
    refLabel: 'Outpost · Mood',
    refImg: '/storyboard/templates/cinematic/ref-style.webp',
    outA: '/storyboard/shot-2.webp',
    outB: '/storyboard/shot-3.webp',
    href: '/docs/timeline',
  },
  {
    id: 'commercial',
    label: 'Commercial Social',
    bg: '/storyboard/templates/social/shot-1.webp',
    title: 'High-Speed Campaign Stills',
    desc: 'Pair vertical 9:16 packaging references with lighting cues and generate clean alternate hooks on one board.',
    refLabel: 'Packaging · Ref',
    refImg: '/storyboard/templates/social/ref-product.webp',
    outA: '/storyboard/templates/social/shot-1.webp',
    outB: '/storyboard/templates/product/variant-1.webp',
    href: '/projects',
  },
  {
    id: 'review',
    label: 'Client Review',
    bg: '/storyboard/shot-5.webp',
    title: 'Frame-Pinned Approvals',
    desc: 'Share a revocable read-only review link so directors and clients drop numbered notes directly on the frame.',
    refLabel: 'Shot 05 · Cut',
    refImg: '/storyboard/shot-5.webp',
    outA: '/storyboard/shot-4.webp',
    outB: '/storyboard/shot-6.webp',
    href: '/docs/review',
  },
  {
    id: 'agents',
    label: 'Agent MCP',
    bg: '/storyboard/templates/explainer/shot-4.webp',
    title: 'Agents Pushing to Live Boards',
    desc: 'Connect Claude, Codex or Cursor to /api/mcp so agents attach takes safely with optimistic revision locks.',
    refLabel: 'MCP · save_shot',
    refImg: '/storyboard/templates/explainer/shot-2.webp',
    outA: '/storyboard/templates/explainer/shot-3.webp',
    outB: '/storyboard/templates/explainer/shot-4.webp',
    href: '/docs/mcp',
  },
]

function MiniGraph({ wf, rect }: { wf: Workflow; rect: (name: string) => Rect }) {
  const src = rect('wf-src')
  const top = rect('wf-top')
  const bot = rect('wf-bot')
  const ready = src.width > 0 && top.width > 0 && bot.width > 0

  return (
    <div className="wfb-graph" data-crop="">
      <figure className="wfb-node wfb-node--src" data-target="wf-src">
        <figcaption className="wfb-node__lbl">{wf.refLabel}</figcaption>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wf.refImg} alt="" />
      </figure>

      <figure className="wfb-node wfb-node--top" data-target="wf-top">
        <figcaption className="wfb-node__lbl">Take A</figcaption>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wf.outA} alt="" />
      </figure>

      <figure className="wfb-node wfb-node--bot" data-target="wf-bot">
        <figcaption className="wfb-node__lbl">Take B · Approved</figcaption>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={wf.outB} alt="" />
      </figure>

      {ready && (
        <>
          <Connector
            from={{ x: src.x + src.width, y: src.y + src.height * 0.45 }}
            to={{ x: top.x, y: top.y + top.height * 0.55 }}
            route="curve"
            show
            dots="both"
            className="wfb-wire"
          />
          <Connector
            from={{ x: src.x + src.width, y: src.y + src.height * 0.6 }}
            to={{ x: bot.x, y: bot.y + bot.height * 0.55 }}
            route="curve"
            show
            dots="both"
            className="wfb-wire wfb-wire--mint"
          />
        </>
      )}
    </div>
  )
}

export function WorkflowBand() {
  const [activeId, setActiveId] = useState(WORKFLOWS[0]!.id)
  const current = WORKFLOWS.find((w) => w.id === activeId) ?? WORKFLOWS[0]!

  return (
    <section className="wfb" id="workflows">
      {/* Full-bleed crossfading cinema backgrounds */}
      <div className="wfb-bgs" aria-hidden="true">
        {WORKFLOWS.map((wf) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={wf.id}
            src={wf.bg}
            alt=""
            className="wfb-bg"
            data-active={wf.id === activeId || undefined}
          />
        ))}
        <div className="wfb-scrim" />
      </div>

      <div className="wfb-inner">
        <div className="wfb-left">
          <div className="wfb-head">
            <p className="wfb-kicker">Directing workflows that scale.</p>
            <p className="wfb-sub">
              Start from a bundled template with artwork already wired — or build your own node graph
              from scratch.
            </p>
            <div className="wfb-head-actions">
              <Link href="/projects" className="flora-pill flora-pill--white">
                Open studio <ArrowRight size={13} aria-hidden="true" />
              </Link>
              <Link href="/docs/tour" className="flora-pill flora-pill--glass">
                See all features
              </Link>
            </div>
          </div>

          <ul className="wfb-list" role="tablist" aria-label="Directing workflows">
            {WORKFLOWS.map((wf) => (
              <li key={wf.id}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={wf.id === activeId}
                  className="wfb-item"
                  data-active={wf.id === activeId || undefined}
                  onMouseEnter={() => setActiveId(wf.id)}
                  onClick={() => setActiveId(wf.id)}
                >
                  {wf.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="wfb-right">
          <div className="wfb-card" suppressHydrationWarning>
            <Stage
              width={440}
              height={264}
              compact={{ below: 440, width: 326, height: 224 }}
              theme="dark"
              className="look-frameby wfb-stage"
            >
              {(_s, rect) => <MiniGraph wf={current} rect={rect} />}
            </Stage>
          </div>
          <div className="wfb-caption">
            <h3>{current.title}</h3>
            <p>{current.desc}</p>
            <Link href={current.href} className="wfb-link">
              Explore workflow <ArrowUpRight size={13} aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  )
}
