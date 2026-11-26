import type { Metadata } from 'next'
import { RocketShowcaseDemo } from '@/components/demo/rocket-showcase-demo'

export const metadata: Metadata = {
  title: 'Frameby · 30s Product Showcase',
  description:
    'Cinematic 30-second Screen-Studio walkthrough of the live Frameby Storyboard Studio canvas, node graph, Impact Lens, and animatic timeline.',
}

export default function DemoPage() {
  return <RocketShowcaseDemo />
}
