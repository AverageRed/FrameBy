'use client'

import { Stage } from '@/components/stageshow/kit/stage'
import { Window, Bar, Text } from '@/components/stageshow/kit/window'
import { Badge } from '@/components/stageshow/kit/controls/Badge'
import { Avatar } from '@/components/stageshow/kit/parts/Avatar'
import { Card } from '@/components/stageshow/kit/parts/Card'
import { Pin } from '@/components/stageshow/kit/parts/Pin'
import type { Act } from '@/components/stageshow/kit/act'
import type { Layout } from '@/components/stageshow/kit/looks'
import './look-frameby.css'
import './review-demo.css'

type S = {
  approved: boolean
}

const initial: S = { approved: false }
const POSTER: S = { approved: true }

async function script(a: Act<S>) {
  await a.wait(650)
  a.mark('approved')
  await a.set({ approved: true })
}

function Scene({ s, layout }: { s: S; layout: Layout }) {
  const compact = layout === 'compact'
  return (
    <>
      <Window
        url={compact ? 'review.frameby.local/cut' : 'review.frameby.local/outpost-cut'}
        lights="grey"
        className="fbr-window"
        body={{ 'data-crop': '' }}
      >
        <div className="fbr-body">
          <div className="fbr-head">
            <Text className="fbr-head__title">Shot 05 · Gate threshold</Text>
            <span className="fbr-head__meta">2.5s · 16:9</span>
          </div>

          <div className="fbr-frame">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/storyboard/shot-5.webp" alt="" />
            <div className="fbr-pin-wrap">
              <Pin name="Maya" size={26} corner="bl" tone="accent" selected={s.approved} />
            </div>
          </div>

          <div className="fbr-filler">
            <Bar w={132} h={7} r={3.5} tone={2} />
            <Bar w={92} h={6} r={3} tone={1} />
          </div>
        </div>
      </Window>

      <Card pad="medium" gap={0} className="fbr-card">
        <div className="fbr-card__grid">
          <Avatar name="Maya Chen" size={24} />
          <div className="fbr-card__col">
            <div className="fbr-card__who">
              <Text className="fbr-card__name">Maya Chen</Text>
              <span className="fbr-card__time">Frame 05 · 00:08</span>
            </div>
            <Text wrap className="fbr-card__note">
              Hold this frame one beat longer before the cut.
            </Text>
            <div className="fbr-card__foot">
              <Badge tone={s.approved ? 'success' : 'neutral'} dot>
                {s.approved ? 'Approved' : 'Open note'}
              </Badge>
            </div>
          </div>
        </div>
      </Card>
    </>
  )
}

export function ReviewDemo() {
  return (
    <Stage<S>
      width={540}
      height={344}
      compact={{ below: 480, width: 358, height: 316 }}
      theme="dark"
      initial={initial}
      poster={POSTER}
      play="once"
      script={script}
      className="look-frameby fbr"
    >
      {(s, _rect, layout) => <Scene s={s} layout={layout} />}
    </Stage>
  )
}
