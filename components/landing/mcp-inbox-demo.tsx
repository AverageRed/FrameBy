'use client'

import { Check, Terminal } from 'lucide-react'
import { Stage } from '@/components/stageshow/kit/stage'
import { Window, Bar, Text } from '@/components/stageshow/kit/window'
import { Badge } from '@/components/stageshow/kit/controls/Badge'
import { Collapse } from '@/components/stageshow/kit/motion/Collapse'
import { Card } from '@/components/stageshow/kit/parts/Card'
import type { Act } from '@/components/stageshow/kit/act'
import type { Layout } from '@/components/stageshow/kit/looks'
import './look-frameby.css'
import './mcp-inbox-demo.css'

type S = {
  arrived: boolean
  approved: boolean
}

const initial: S = { arrived: false, approved: false }
const POSTER: S = { arrived: true, approved: true }

async function script(a: Act<S>) {
  await a.wait(450)
  a.mark('arrived')
  await a.set({ arrived: true })
  await a.wait(900)
  a.mark('approved')
  await a.set({ approved: true })
}

function Scene({ s, layout }: { s: S; layout: Layout }) {
  const compact = layout === 'compact'
  return (
    <>
      <Window
        url={compact ? 'frameby.local/mcp' : 'localhost:3000/api/mcp · Inbox'}
        lights="grey"
        className="fbm-win"
        body={{ 'data-crop': '' }}
      >
        <div className="fbm-body">
          <div className="fbm-head">
            <Text className="fbm-head__title">MCP Agent Inbox</Text>
            <span className="fbm-head__rev">rev_482</span>
          </div>

          <div className="fbm-list">
            <Collapse open={s.arrived} reveal="drop">
              <div className="fbm-item fbm-item--new" data-approved={s.approved || undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/storyboard/templates/product/variant-1.webp" alt="" className="fbm-item__thumb" />
                <div className="fbm-item__info">
                  <Text className="fbm-item__title">03 · Daylight travertine</Text>
                  <span className="fbm-item__meta">save_shot · variant: true</span>
                </div>
                <Badge
                  tone={s.approved ? 'success' : 'neutral'}
                  icon={s.approved ? <Check size={10} strokeWidth={2.5} /> : undefined}
                  dot={!s.approved}
                >
                  {s.approved ? 'Pinned' : 'Incoming'}
                </Badge>
              </div>
            </Collapse>

            <div className="fbm-item">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/storyboard/templates/product/shot-2.webp" alt="" className="fbm-item__thumb" />
              <div className="fbm-item__info">
                <Text className="fbm-item__title">02 · Material macro</Text>
                <span className="fbm-item__meta">attach_media · rev_481</span>
              </div>
              <Badge tone="neutral">Merged</Badge>
            </div>

            <div className="fbm-item fbm-item--filler">
              <Bar w={52} h={30} r={5} tone={2} />
              <div className="fbm-item__bars">
                <Bar w={122} h={7} r={3.5} tone={2} />
                <Bar w={84} h={6} r={3} tone={1} />
              </div>
            </div>
            <div className="fbm-item fbm-item--filler">
              <Bar w={52} h={30} r={5} tone={2} />
              <div className="fbm-item__bars">
                <Bar w={102} h={7} r={3.5} tone={2} />
                <Bar w={70} h={6} r={3} tone={1} />
              </div>
            </div>
          </div>
        </div>
      </Window>

      {/* Satellite MCP payload card straddling lower-left edge */}
      <Card pad="medium" gap={8} className="fbm-sat">
        <div className="fbm-sat__head">
          <Terminal size={12} strokeWidth={2} className="fbm-sat__ico" />
          <Text className="fbm-sat__title">POST /api/mcp</Text>
          <span className="fbm-sat__ok">200</span>
        </div>
        <div className="fbm-sat__code">
          <div><span className="k">tool:</span> <span className="v">&quot;save_shot&quot;</span></div>
          <div><span className="k">variant:</span> <span className="b">true</span></div>
          <div><span className="k">revision:</span> <span className="v">&quot;rev_482&quot;</span></div>
        </div>
      </Card>
    </>
  )
}

export function McpInboxDemo() {
  return (
    <Stage<S>
      width={560}
      height={356}
      compact={{ below: 480, width: 358, height: 320 }}
      theme="dark"
      initial={initial}
      poster={POSTER}
      play="once"
      script={script}
      className="look-frameby fbm"
    >
      {(s, _rect, layout) => <Scene s={s} layout={layout} />}
    </Stage>
  )
}
