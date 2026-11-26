'use client'

import { Check, Clapperboard, Diamond, GitBranch, Layers, Link2, Play, ShieldCheck } from 'lucide-react'
import { Stage } from '@/components/stageshow/kit/stage'
import { Text } from '@/components/stageshow/kit/window'
import { Count } from '@/components/stageshow/kit/motion/Count'
import { States } from '@/components/stageshow/kit/motion/States'
import type { Act } from '@/components/stageshow/kit/act'
import './look-frameby.css'
import './triptych-demos.css'

/* ============================================================================
   01 DIRECT — Add Node menu on dotted canvas spawns a Variant shot card
   ============================================================================ */

type DirectState = {
  hoverIdx: number
  created: boolean
}

const directInitial: DirectState = { hoverIdx: 0, created: false }
const directPoster: DirectState = { hoverIdx: 2, created: true }

async function directScript(a: Act<DirectState>) {
  await a.wait(650)
  await a.move({ at: 'item-variant', x: 0.72, y: 0.52 })
  await a.set({ hoverIdx: 2 })
  await a.wait(280)
  await a.click()
  await a.set({ created: true })
  await a.move({ x: 268, y: 246 })
  await a.wait(2400)
  await a.set({ created: false, hoverIdx: 0 })
  await a.wait(500)
}

const NODE_ITEMS = [
  { icon: Diamond, label: 'Keyframe', sub: 'Main story beat', key: 'K' },
  { icon: Link2, label: 'Reference', sub: 'Identity or style', key: 'R' },
  { icon: GitBranch, label: 'Variant', sub: 'Alternate take', key: 'B', target: 'item-variant' },
  { icon: Layers, label: 'HTML Motion', sub: 'Animated title card', key: 'H' },
  { icon: Clapperboard, label: '3D Pre-vis', sub: 'Camera blockout', key: '3' },
]

export function DirectStageCard() {
  return (
    <Stage<DirectState>
      width={340}
      height={292}
      theme="dark"
      initial={directInitial}
      poster={directPoster}
      script={directScript}
      cursor={{ at: { x: 268, y: 246 }, ripple: true }}
      className="look-frameby fbt fbt--direct"
    >
      {(s) => (
        <div className="fbt-canvas" data-crop="">
          <div className="fbt-menu" data-dim={s.created || undefined}>
            <div className="fbt-menu__head">Add to board</div>
            {NODE_ITEMS.map(({ icon: Icon, label, sub, key, target }, i) => (
              <div
                key={label}
                className="fbt-menu__row"
                data-target={target}
                data-active={s.hoverIdx === i || undefined}
              >
                <span className="fbt-menu__ico">
                  <Icon size={12} strokeWidth={1.8} />
                </span>
                <span className="fbt-menu__copy">
                  <Text className="fbt-menu__label">{label}</Text>
                  <span className="fbt-menu__sub">{sub}</span>
                </span>
                <span className="fbt-menu__key">{key}</span>
              </div>
            ))}
          </div>

          <article className="fbt-spawn" data-on={s.created || undefined}>
            <div className="fbt-spawn__head">
              <span className="fbt-spawn__tag">Variant 2.1</span>
              <span className="fbt-spawn__meta">50mm · 16:9</span>
            </div>
            <div className="fbt-spawn__media">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/storyboard/templates/character/variant-1.webp" alt="" />
            </div>
            <div className="fbt-spawn__foot">
              <Text className="fbt-spawn__title">Light streak close-up</Text>
            </div>
          </article>
        </div>
      )}
    </Stage>
  )
}

/* ============================================================================
   02 ITERATE — Cycle takes against Product Lock & pin the 98% winner
   ============================================================================ */

type IterateState = {
  take: 0 | 1
  pinned: boolean
}

const iterateInitial: IterateState = { take: 0, pinned: false }
const iteratePoster: IterateState = { take: 1, pinned: true }

async function iterateScript(a: Act<IterateState>) {
  await a.wait(900)
  await a.move({ at: 'thumb-b', x: 0.65, y: 0.55 })
  await a.wait(220)
  await a.click()
  await a.set({ take: 1 })
  await a.wait(650)
  await a.move({ at: 'pin-btn', x: 0.72, y: 0.55 })
  await a.wait(200)
  await a.click()
  await a.set({ pinned: true })
  await a.move({ x: 290, y: 80 })
  await a.wait(2400)
  await a.set({ pinned: false, take: 0 })
  await a.wait(500)
}

export function IterateStageCard() {
  return (
    <Stage<IterateState>
      width={340}
      height={292}
      theme="dark"
      initial={iterateInitial}
      poster={iteratePoster}
      script={iterateScript}
      cursor={{ at: { x: 290, y: 80 }, ripple: true }}
      className="look-frameby fbt fbt--iterate"
    >
      {(s) => (
        <div className="fbt-iter" data-crop="">
          <div className="fbt-iter__hero">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/storyboard/templates/product/shot-3.webp"
              alt=""
              className="fbt-iter__img"
              data-on={s.take === 0 || undefined}
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/storyboard/templates/product/variant-1.webp"
              alt=""
              className="fbt-iter__img"
              data-on={s.take === 1 || undefined}
            />
            <div className="fbt-iter__top">
              <span className="fbt-iter__score">
                <ShieldCheck size={12} strokeWidth={2} />
                <span className="fbt-iter__pct">
                  <Count value={s.take === 1 ? 98 : 92} duration={420} />% lock
                </span>
              </span>
              <span className="fbt-iter__status" data-pinned={s.pinned || undefined}>
                <span className="fbt-iter__status-ico">
                  {s.pinned ? <Check size={10} strokeWidth={2.5} /> : <span className="fbt-iter__dot" />}
                </span>
                <States
                  value={s.pinned ? 'pinned' : 'candidate'}
                  states={{ candidate: 'Candidate', pinned: 'Pinned' }}
                />
              </span>
            </div>
          </div>

          <div className="fbt-iter__bar">
            <div className="fbt-iter__thumbs">
              <div className="fbt-iter__thumb" data-active={s.take === 0 || undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/storyboard/templates/product/shot-3.webp" alt="" />
              </div>
              <div
                className="fbt-iter__thumb"
                data-target="thumb-b"
                data-active={s.take === 1 || undefined}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/storyboard/templates/product/variant-1.webp" alt="" />
              </div>
            </div>

            <span
              className="fbt-iter__pin"
              data-target="pin-btn"
              data-pinned={s.pinned || undefined}
            >
              <States
                value={s.pinned ? 'approved' : 'pin'}
                align="center"
                states={{ pin: 'Pin take', approved: 'Approved' }}
              />
            </span>
          </div>
        </div>
      )}
    </Stage>
  )
}

/* ============================================================================
   03 CUT — Playable animatic timeline cutting through Outpost Crossing
   ============================================================================ */

type CutState = {
  shot: 0 | 1 | 2
}

const CUT_CLIPS = [
  { id: '01', tc: '00:00.8', pos: 16, img: '/storyboard/shot-1.webp' },
  { id: '02', tc: '00:03.2', pos: 50, img: '/storyboard/shot-2.webp' },
  { id: '03', tc: '00:05.9', pos: 83, img: '/storyboard/shot-3.webp' },
] as const

async function cutScript(a: Act<CutState>) {
  await a.wait(1600)
  await a.set({ shot: 1 })
  await a.wait(1600)
  await a.set({ shot: 2 })
  await a.wait(1600)
  await a.set({ shot: 0 })
}

const MINI_WAVE = [0.4, 0.72, 0.54, 0.88, 0.62, 0.35, 0.68, 0.94, 0.76, 0.48, 0.82, 0.64, 0.42, 0.78, 0.9, 0.56, 0.44, 0.7, 0.84, 0.52, 0.38, 0.66, 0.74, 0.48]

export function CutStageCard() {
  return (
    <Stage<CutState>
      width={340}
      height={292}
      theme="dark"
      initial={{ shot: 0 }}
      poster={{ shot: 2 }}
      script={cutScript}
      className="look-frameby fbt fbt--cut"
    >
      {(s) => {
        const cur = CUT_CLIPS[s.shot]!
        return (
          <div className="fbt-cut" data-crop="">
            <div className="fbt-cut__screen">
              {CUT_CLIPS.map((c, idx) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={c.id}
                  src={c.img}
                  alt=""
                  className="fbt-cut__frame"
                  data-on={idx === s.shot || undefined}
                />
              ))}
              <div className="fbt-cut__hud">
                <span className="fbt-cut__pill">
                  <Play size={10} fill="currentColor" strokeWidth={0} />
                  24 FPS
                </span>
                <span className="fbt-cut__tc">
                  <States
                    value={String(s.shot)}
                    align="end"
                    states={{ '0': '00:00.8', '1': '00:03.2', '2': '00:05.9' }}
                  />
                </span>
              </div>
            </div>

            <div className="fbt-cut__track">
              <div className="fbt-cut__clips">
                {CUT_CLIPS.map((c, idx) => (
                  <div key={c.id} className="fbt-cut__clip" data-active={idx === s.shot || undefined}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={c.img} alt="" />
                    <span>{c.id}</span>
                  </div>
                ))}
                <span className="fbt-cut__head" style={{ left: `${cur.pos}%` }} />
              </div>

              <div className="fbt-cut__wave">
                {MINI_WAVE.map((h, i) => (
                  <span
                    key={i}
                    className="fbt-cut__bar"
                    data-lit={i < (s.shot + 1) * 8 || undefined}
                    style={{ height: `${Math.round(h * 100)}%` }}
                  />
                ))}
              </div>
            </div>
          </div>
        )
      }}
    </Stage>
  )
}
