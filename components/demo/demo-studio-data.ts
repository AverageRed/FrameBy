import { roleColor } from '@/lib/storyboard/guidance'
import { portY, routeWire, type WireCard } from '@/lib/storyboard/wire-routing'
import type { CanvasCard, CanvasGroup, OutlineRow, TimelineView } from '@/lib/storyboard/store'
import type { Point2D, StoryEdge, StoryNode } from '@/lib/storyboard/types'
import { makeNode } from '@/lib/storyboard/sample'

export type ChapterId = 1 | 2 | 3 | 4 | 5 | 6

export type DemoState = {
  chapter: ChapterId
  cameraFocus: { x: number; y: number; width: number; height: number } | null
  cameraMax: number
  hasRefIdentity: boolean
  hasRefLocation: boolean
  hasShot2: boolean
  hasShot3: boolean
  hasVariant: boolean
  identityWired: boolean
  locationWired: boolean
  renderingShots: boolean
  rendered1: boolean
  rendered2: boolean
  rendered3: boolean
  renderingVariant: boolean
  renderedVariant: boolean
  impactLens: boolean
  approvedShot2: boolean
  selectedId: string
  linkFrom: string
  dragWire: { from: Point2D; to: Point2D; color: string } | null
  playingClip: number
}

export const INITIAL_DEMO_STATE: DemoState = {
  chapter: 1,
  cameraFocus: null,
  cameraMax: 1.4,
  hasRefIdentity: false,
  hasRefLocation: false,
  hasShot2: false,
  hasShot3: false,
  hasVariant: false,
  identityWired: false,
  locationWired: false,
  renderingShots: false,
  rendered1: false,
  rendered2: false,
  rendered3: false,
  renderingVariant: false,
  renderedVariant: false,
  impactLens: false,
  approvedShot2: false,
  selectedId: 'establish',
  linkFrom: '',
  dragWire: null,
  playingClip: -1,
}

export const POSTER_DEMO_STATE: DemoState = {
  chapter: 6,
  cameraFocus: null,
  cameraMax: 1.4,
  hasRefIdentity: true,
  hasRefLocation: true,
  hasShot2: true,
  hasShot3: true,
  hasVariant: true,
  identityWired: true,
  locationWired: true,
  renderingShots: false,
  rendered1: true,
  rendered2: true,
  rendered3: true,
  renderingVariant: false,
  renderedVariant: true,
  impactLens: true,
  approvedShot2: true,
  selectedId: 'token',
  linkFrom: '',
  dragWire: null,
  playingClip: 1,
}

export const CHAPTERS: { id: ChapterId; label: string; step: string; caption: string }[] = [
  {
    id: 1,
    label: 'References',
    step: '01 · REFERENCES',
    caption: 'Lock character identity and location set as reusable Reference nodes on the canvas.',
  },
  {
    id: 2,
    label: 'Sequence',
    step: '02 · STORYBOARD',
    caption: 'Build the sequence shot-by-shot directly on the canvas with one-click Next shot.',
  },
  {
    id: 3,
    label: 'Wire Graph',
    step: '03 · CONNECT',
    caption: 'Drag ports from Identity and Background references into keyframes to lock continuity.',
  },
  {
    id: 4,
    label: 'Render & Fork',
    step: '04 · GENERATE',
    caption: 'Generate connected shots in one pass, then fork an alternate Dutch-angle camera take.',
  },
  {
    id: 5,
    label: 'Impact Lens',
    step: '05 · INSPECT',
    caption: 'Toggle Impact Lens to verify every downstream shot is fresh, then approve the hero take.',
  },
  {
    id: 6,
    label: 'Timeline Cut',
    step: '06 · ANIMATIC',
    caption: 'Every approved shot lands on the live timeline — ready for animatic playback & export.',
  },
]

const ASSETS = {
  refIdentity: '/storyboard/templates/character/ref-identity.webp',
  refLocation: '/storyboard/templates/character/ref-location.webp',
  shot1: '/storyboard/templates/character/shot-1.webp',
  shot2: '/storyboard/templates/character/shot-2.webp',
  shot3: '/storyboard/templates/character/shot-3.webp',
  variant1: '/storyboard/templates/character/variant-1.webp',
} as const

export const WORLD_TRANSFORM = { tx: 28, ty: 16, scale: 0.74 } as const

export type RenderedWire = {
  key: string
  d: string
  stroke: string
  strokeWidth: number
  dashed: boolean
  strong: boolean
  role: string
  labelX: number
  labelY: number
}

export type BuiltDemoView = {
  nodes: StoryNode[]
  edges: StoryEdge[]
  cards: CanvasCard[]
  groups: CanvasGroup[]
  wires: RenderedWire[]
  outlineFrames: OutlineRow[]
  outlineRefs: OutlineRow[]
  timeline: TimelineView
  selectedNode: StoryNode
  incomingRefs: { node: StoryNode; role: string }[]
}

const NODE_W = 231
const VARIANT_W = 207
const NODE_H = 192
const VARIANT_H = 178

function cardWidth(kind: string) {
  return kind === 'variant' ? VARIANT_W : NODE_W
}

function cardHeight(kind: string) {
  return kind === 'variant' ? VARIANT_H : NODE_H
}

export function buildDemoStudioView(s: DemoState): BuiltDemoView {
  const refIdentity = makeNode({
    id: 'ref-identity',
    kind: 'reference',
    referenceRole: 'Identity',
    title: 'Kira · Identity sheet',
    x: 20,
    y: 12,
    camera: 'Unspecified',
    ratio: '16:9',
    prompt:
      'Kira, mid-20s courier with sharp asymmetric dark bob, silver ear cuff, weathered dark-teal utility jacket with muted mustard shoulder patch.',
    media: ASSETS.refIdentity,
    approvedMedia: ASSETS.refIdentity,
  })

  const refLocation = makeNode({
    id: 'ref-location',
    kind: 'reference',
    referenceRole: 'Background',
    title: 'Platform 9 · Rain set',
    x: 332,
    y: 12,
    camera: 'Unspecified',
    ratio: '16:9',
    prompt:
      'Rain-slicked brutalist elevated urban night train platform reflecting warm amber station lamps and teal neon mist.',
    media: ASSETS.refLocation,
    approvedMedia: ASSETS.refLocation,
  })

  const establish = makeNode({
    id: 'establish',
    kind: 'keyframe',
    title: '01 · Platform arrival',
    x: 20,
    y: 282,
    seconds: 2.5,
    camera: 'Establishing wide',
    ratio: '16:9',
    skills: ['lighting', 'screenDirection'],
    prompt:
      'Establishing wide shot of Kira in her dark-teal jacket standing alone on the wet night train platform as distant warm headlights pierce the mist.',
    media: s.rendered1 ? ASSETS.shot1 : '',
    approvedMedia: s.rendered1 ? ASSETS.shot1 : '',
  })

  const token = makeNode({
    id: 'token',
    kind: 'keyframe',
    title: '02 · The brass token',
    x: 332,
    y: 282,
    seconds: 2,
    camera: 'Close-up',
    ratio: '16:9',
    skills: ['focus', 'lighting'],
    prompt:
      'Intimate medium close-up of Kira on the rainy platform glancing down at a glowing warm-brass transit token in her palm, amber light on her silver ear cuff.',
    media: s.rendered2 ? ASSETS.shot2 : '',
    approvedMedia: s.approvedShot2 ? ASSETS.shot2 : '',
  })

  const boarding = makeNode({
    id: 'boarding',
    kind: 'keyframe',
    title: '03 · Boarding move',
    x: 644,
    y: 282,
    seconds: 2.5,
    camera: 'Low angle',
    ratio: '16:9',
    skills: ['movement', 'matchCut'],
    prompt:
      'Dynamic low-angle medium shot of Kira turning sharply toward brushed-steel train doors sliding open in warm interior light.',
    media: s.rendered3 ? ASSETS.shot3 : '',
  })

  const dutchAlt = makeNode({
    id: 'token-dutch',
    kind: 'variant',
    parent: 'token',
    title: 'Dutch tension alt',
    x: 344,
    y: 506,
    seconds: 2,
    camera: 'Dutch angle',
    ratio: '16:9',
    skills: ['lighting', 'focus'],
    prompt:
      'Tight Dutch-angle alternate close-up of Kira looking over her shoulder as blurred warm train lights streak across her cheekbone.',
    media: s.renderedVariant ? ASSETS.variant1 : '',
  })

  const nodes: StoryNode[] = [establish]
  if (s.hasRefIdentity) nodes.unshift(refIdentity)
  if (s.hasRefLocation) nodes.splice(s.hasRefIdentity ? 1 : 0, 0, refLocation)
  if (s.hasShot2) nodes.push(token)
  if (s.hasShot3) nodes.push(boarding)
  if (s.hasVariant) nodes.push(dutchAlt)

  const sequence = ['establish', ...(s.hasShot2 ? ['token'] : []), ...(s.hasShot3 ? ['boarding'] : [])]

  const edges: StoryEdge[] = []
  if (s.hasShot2) edges.push({ from: 'establish', to: 'token', role: 'Continuity' })
  if (s.hasShot3) edges.push({ from: 'token', to: 'boarding', role: 'Continuity' })
  if (s.hasVariant) edges.push({ from: 'token', to: 'token-dutch', role: 'Parent frame' })
  if (s.hasRefIdentity && s.identityWired) {
    edges.push({ from: 'ref-identity', to: 'establish', role: 'Identity' })
    if (s.hasShot2) edges.push({ from: 'ref-identity', to: 'token', role: 'Identity' })
    if (s.hasShot3) edges.push({ from: 'ref-identity', to: 'boarding', role: 'Identity' })
    if (s.hasVariant) edges.push({ from: 'ref-identity', to: 'token-dutch', role: 'Identity' })
  }
  if (s.hasRefLocation && s.locationWired) {
    edges.push({ from: 'ref-location', to: 'establish', role: 'Background' })
    if (s.hasShot2) edges.push({ from: 'ref-location', to: 'token', role: 'Background' })
    if (s.hasShot3) edges.push({ from: 'ref-location', to: 'boarding', role: 'Background' })
  }

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const shotCount = sequence.length

  const groups: CanvasGroup[] = [
    {
      id: 'grp-act1',
      name: 'Act I · Midnight Platform',
      accent: '#b4a2ff',
      x: 4,
      y: 224,
      w: shotCount === 1 ? 395 : shotCount === 2 ? 706 : 1018,
      h: 266,
      count: shotCount,
      empty: false,
    },
  ]

  const cards: CanvasCard[] = nodes.map((n) => {
    const seqIdx = sequence.indexOf(n.id)
    const isGenerating =
      (s.renderingShots && n.kind === 'keyframe' && !n.media) ||
      (s.renderingVariant && n.id === 'token-dutch' && !n.media)
    const isComplete =
      (n.id === 'establish' && s.rendered1) ||
      (n.id === 'token' && s.rendered2) ||
      (n.id === 'boarding' && s.rendered3) ||
      (n.id === 'token-dutch' && s.renderedVariant)

    let impactStatus: CanvasCard['impactStatus'] = ''
    let impactBadge = ''
    if (s.impactLens) {
      if (n.id === 'ref-identity') {
        impactStatus = 'source'
        impactBadge = `Source · ${nodes.filter((x) => x.kind !== 'reference').length} downstream`
      } else if (n.kind !== 'reference') {
        impactStatus = 'fresh'
        impactBadge = 'Fresh'
      } else {
        impactStatus = 'dim'
      }
    }

    return {
      id: n.id,
      title: n.title,
      kind: n.kind,
      x: n.x,
      y: n.y,
      label: n.kind === 'reference' ? (n.referenceRole || 'Reference') : n.kind === 'variant' ? 'Variant' : 'Keyframe',
      number:
        n.id === 'ref-identity'
          ? 'R1'
          : n.id === 'ref-location'
            ? 'R2'
            : n.id === 'token-dutch'
              ? '2.1'
              : seqIdx >= 0
                ? String(seqIdx + 1)
                : '',
      nextShotId: seqIdx >= 0 && seqIdx < sequence.length - 1 ? sequence[seqIdx + 1] : undefined,
      renderState: isGenerating ? 'generating' : isComplete ? 'complete' : undefined,
      onTimeline: seqIdx >= 0,
      badge: isGenerating ? 'Working…' : n.id === 'token' && s.approvedShot2 ? 'Approved' : '',
      hasAudio: seqIdx >= 0 && isComplete,
      impactStatus,
      impactBadge,
      visual: n.media ? { image: n.media, alt: n.title } : { icon: 'image' },
    }
  })

  const wireCards: WireCard[] = nodes.map((n) => ({
    id: n.id,
    l: n.x,
    r: n.x + cardWidth(n.kind),
    t: n.y,
    b: n.y + cardHeight(n.kind),
  }))

  const wires: RenderedWire[] = edges
    .map((edge) => {
      const a = byId.get(edge.from)
      const b = byId.get(edge.to)
      if (!a || !b) return null
      const branch = b.parent === a.id
      const vertical =
        branch &&
        b.y > a.y + cardHeight(a.kind) + 20 &&
        Math.abs(b.x + cardWidth(b.kind) / 2 - (a.x + cardWidth(a.kind) / 2)) < 155
      const start: Point2D = vertical
        ? [a.x + cardWidth(a.kind) / 2, a.y + cardHeight(a.kind)]
        : [a.x + cardWidth(a.kind), portY(a)]
      const end: Point2D = vertical ? [b.x + cardWidth(b.kind) / 2, b.y] : [b.x, portY(b)]
      const d = routeWire(start, end, vertical, wireCards, a.id, b.id)
      const strong = b.id === s.selectedId || a.id === s.selectedId || s.impactLens
      const sequenceLink = edge.role === 'Continuity'
      return {
        key: `${a.id}:${b.id}`,
        d,
        stroke: roleColor[edge.role] || (strong ? '#c7aaff' : '#a98ce8'),
        strokeWidth: sequenceLink ? 2.7 : 2.1,
        dashed: branch,
        strong,
        role: edge.role,
        labelX: (start[0] + end[0]) / 2,
        labelY: (start[1] + end[1]) / 2 - 6,
      }
    })
    .filter((w): w is RenderedWire => Boolean(w))

  const outlineFrames: OutlineRow[] = []
  sequence.forEach((id, idx) => {
    const n = byId.get(id)
    if (!n) return
    outlineFrames.push({ id: n.id, title: n.title, depth: 0, number: String(idx + 1), icon: 'diamond' })
    if (id === 'token' && s.hasVariant) {
      outlineFrames.push({ id: 'token-dutch', title: dutchAlt.title, depth: 1, number: '2.1', icon: 'fork' })
    }
  })

  const outlineRefs: OutlineRow[] = nodes
    .filter((n) => n.kind === 'reference')
    .map((n, i) => ({ id: n.id, title: n.title, depth: 0, number: `R${i + 1}`, icon: 'link' }))

  let cursorTime = 0
  const clips: TimelineView['clips'] = sequence.map((id, idx) => {
    const n = byId.get(id)!
    const start = cursorTime
    cursorTime += n.seconds
    return {
      id: n.id,
      isKeyframe: true,
      groupId: 'grp-act1',
      title: n.title,
      seconds: n.seconds,
      start,
      audioOverrun: 0,
      audioDuration: 0,
      number: String(idx + 1),
      ratio: n.ratio,
      cameraMove: 'Push in',
      transition: { kind: idx === 0 ? 'cut' : 'crossfade', duration: 0.4 },
      speechText: n.speechText,
      hasAudio: Boolean(n.media),
      visual: n.media ? { image: n.media, alt: n.title } : { icon: 'image' },
      playback: n.media ? { image: n.media, alt: n.title } : { icon: 'image' },
    }
  })

  const missingRenders = sequence.filter((id) => !byId.get(id)?.media).length

  const timeline: TimelineView = {
    collapsed: false,
    groups: [{ id: 'grp-act1', name: 'Act I · Midnight Platform', accent: '#b4a2ff', count: clips.length }],
    groupId: 'grp-act1',
    musicTrack: null,
    beatMarkers: [2.5, 4.5],
    cutSweep: [],
    batch: {
      missingRenders,
      missingVoiceovers: 0,
      stale: 0,
      activeRunning: s.renderingShots ? missingRenders : 0,
      activeDone: 3 - missingRenders,
      activeTotal: 3,
    },
    clips,
  }

  const selectedNode = byId.get(s.selectedId) ?? establish
  const incomingRefs = edges
    .filter((e) => e.to === selectedNode.id)
    .map((e) => {
      const src = byId.get(e.from)
      return src ? { node: src, role: e.role } : null
    })
    .filter((x): x is { node: StoryNode; role: string } => Boolean(x))

  return {
    nodes,
    edges,
    cards,
    groups,
    wires,
    outlineFrames,
    outlineRefs,
    timeline,
    selectedNode,
    incomingRefs,
  }
}
