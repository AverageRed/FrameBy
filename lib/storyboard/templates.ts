import { makeID, makeNode } from "./sample";
import { linkStarredReferences } from "./starred-references";
import type { StoryEdge, StoryNode, StoryProject } from "./types";

export const templates = [
  {
    id: "cinematic",
    name: "The Hollow Signal",
    category: "Short film · 16:9",
    description: "Three-act sci-fi sequence with a pinned mood reference, vertical alternate takes, voiceover narration, and an HTML motion trailer.",
    cover: "/storyboard/shot-2.webp",
  },
  {
    id: "product",
    name: "Aura S1 · Product Launch",
    category: "Commercial · 16:9",
    description: "DTC hero ad board with locked Product & Style references, macro material beats, an alternate daylight take, and an animated HTML end-card.",
    cover: "/storyboard/templates/product/shot-3.webp",
  },
  {
    id: "character",
    name: "Kira · Character Continuity",
    category: "Character story · 16:9",
    description: "Keep one character’s face, jacket, and rain-lit train station consistent across wide, close-up, and low-angle beats plus a Dutch-angle variant.",
    cover: "/storyboard/templates/character/shot-2.webp",
  },
  {
    id: "social",
    name: "9:16 Viral Hook Ad",
    category: "Social & Reels · 9:16",
    description: "Fast-paced vertical short-form ad with A/B scroll-stop hooks, pinned product reference, voiceover script, and copy-safe CTA frame.",
    cover: "/storyboard/templates/social/shot-1.webp",
  },
  {
    id: "explainer",
    name: "Nova OS · Motion Launch",
    category: "Motion & Pitch · 16:9",
    description: "Startup launch reel combining animated HTML motion title cards, AI-rendered story beats, a pinned style study, and full voiceover copy.",
    cover: "/storyboard/templates/explainer/shot-3.webp",
  },
] as const;

export type TemplateId = (typeof templates)[number]["id"];

export const templateAssets: Record<TemplateId, Record<string, string>> = {
  cinematic: {
    refStyle: "/storyboard/templates/cinematic/ref-style.webp",
    shot1: "/storyboard/shot-1.webp",
    shot2: "/storyboard/shot-2.webp",
    shot3: "/storyboard/shot-3.webp",
    shot4: "/storyboard/shot-4.webp",
    shot5: "/storyboard/shot-5.webp",
    shot6: "/storyboard/shot-6.webp",
  },
  product: {
    refProduct: "/storyboard/templates/product/ref-product.webp",
    refStyle: "/storyboard/templates/product/ref-style.webp",
    shot1: "/storyboard/templates/product/shot-1.webp",
    shot2: "/storyboard/templates/product/shot-2.webp",
    shot3: "/storyboard/templates/product/shot-3.webp",
    variant1: "/storyboard/templates/product/variant-1.webp",
  },
  character: {
    refIdentity: "/storyboard/templates/character/ref-identity.webp",
    refLocation: "/storyboard/templates/character/ref-location.webp",
    shot1: "/storyboard/templates/character/shot-1.webp",
    shot2: "/storyboard/templates/character/shot-2.webp",
    shot3: "/storyboard/templates/character/shot-3.webp",
    variant1: "/storyboard/templates/character/variant-1.webp",
  },
  social: {
    refProduct: "/storyboard/templates/social/ref-product.webp",
    shot1: "/storyboard/templates/social/shot-1.webp",
    variantHook: "/storyboard/templates/social/variant-hook.webp",
    shot2: "/storyboard/templates/social/shot-2.webp",
    shot3: "/storyboard/templates/social/shot-3.webp",
  },
  explainer: {
    refStyle: "/storyboard/templates/explainer/ref-style.webp",
    shot2: "/storyboard/templates/explainer/shot-2.webp",
    shot3: "/storyboard/templates/explainer/shot-3.webp",
    shot4: "/storyboard/templates/explainer/shot-4.webp",
    variantLook: "/storyboard/templates/explainer/variant-look.webp",
  },
};

function hollowSignalReelHtml(): string {
  return `<!doctype html><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0b0c12;color:#f5efe8;font:600 14px/1.25 system-ui,sans-serif}.stage{position:relative;width:100%;height:100%;overflow:hidden}.slide{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;opacity:0;animation:seq 8s ease-in-out infinite}.s1{animation-delay:0s}.s2{animation-delay:2.6s}.s3{animation-delay:5.2s}.shade{position:absolute;inset:0;background:linear-gradient(180deg,#0b0c1244 0%,#0b0c1222 50%,#0b0c12e6 100%)}.copy{position:absolute;left:7%;right:7%;bottom:10%;display:grid;gap:6px}.eyebrow{font-size:clamp(9px,1.5vw,12px);letter-spacing:.26em;text-transform:uppercase;color:#f1a97a}.title{margin:0;font-size:clamp(18px,4.5vw,44px);letter-spacing:-.03em;text-shadow:0 8px 28px #000b}.rule{height:2px;width:72px;background:#f1a97a;animation:bar 8s ease-in-out infinite}@keyframes seq{0%{opacity:0;transform:scale(1.06)}10%{opacity:1}32%{opacity:1;transform:scale(1)}42%{opacity:0;transform:scale(1)}100%{opacity:0}}@keyframes bar{0%,100%{width:28px}50%{width:118px}}</style><div class="stage"><img class="slide s1" src="{{KEYFRAME_1}}" alt=""><img class="slide s2" src="{{KEYFRAME_2}}" alt=""><img class="slide s3" src="{{KEYFRAME_3}}" alt=""><div class="shade"></div><div class="copy"><span class="eyebrow">Teaser Motion Reel</span><h1 class="title">THE HOLLOW SIGNAL</h1><div class="rule"></div></div></div>`;
}

function productEndCardHtml(): string {
  return `<!doctype html><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0e0d11;color:#f7f2ea;font:600 14px/1.3 system-ui,sans-serif}.stage{position:relative;width:100%;height:100%;overflow:hidden}.bg{position:absolute;inset:-5%;width:110%;height:110%;object-fit:cover;filter:brightness(.78) contrast(1.06);animation:drift 4.5s ease-in-out infinite alternate}.veil{position:absolute;inset:0;background:radial-gradient(circle at 60% 55%,transparent 25%,#0b0a0eee 100%)}.card{position:absolute;left:7%;top:12%;display:grid;gap:8px;max-width:56%;animation:rise 4.5s cubic-bezier(.22,.61,.36,1) infinite alternate}.tag{font-size:clamp(9px,1.5vw,12px);letter-spacing:.24em;text-transform:uppercase;color:#e8c48e}.h1{margin:0;font-size:clamp(20px,5vw,48px);letter-spacing:-.04em}.sub{margin:0;font-weight:450;font-size:clamp(11px,1.8vw,16px);color:#d7cec3}.pill{justify-self:start;padding:7px 14px;border:1px solid #e8c48e99;border-radius:999px;font-size:clamp(10px,1.4vw,12px);letter-spacing:.12em;text-transform:uppercase;color:#f6e2be;background:#191614aa}@keyframes drift{from{transform:scale(1) translate3d(-1%,0,0)}to{transform:scale(1.08) translate3d(1.5%,-1%,0)}}@keyframes rise{from{opacity:.88;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}</style><div class="stage"><img class="bg" src="{{KEYFRAME_3}}" alt=""><div class="veil"></div><div class="card"><span class="tag">Precision Acoustic Architecture</span><h1 class="h1">AURA S1</h1><p class="sub">Machined titanium. Zero distractions.</p><span class="pill">Reserve Batch 01</span></div></div>`;
}

function novaOpenerHtml(): string {
  return `<!doctype html><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0d0b14;color:#f6f3ff;font:600 14px/1.25 system-ui,sans-serif}.stage{position:relative;width:100%;height:100%;display:grid;place-items:center;overflow:hidden}.bg{position:absolute;inset:-6%;width:112%;height:112%;object-fit:cover;opacity:.38;filter:blur(3px) saturate(1.2);animation:zoom 3.5s ease-in-out infinite alternate}.glow{position:absolute;inset:0;background:radial-gradient(circle at 50% 45%,#7e5cff33,transparent 62%),linear-gradient(180deg,#0d0b1488,#0d0b14ee)}.center{position:relative;text-align:center;display:grid;gap:10px;justify-items:center;padding:0 8%;animation:lift 3.5s cubic-bezier(.22,.61,.36,1) infinite alternate}.kicker{font-size:clamp(9px,1.4vw,12px);letter-spacing:.28em;text-transform:uppercase;color:#c5b3ff}.title{margin:0;font-size:clamp(22px,5.4vw,54px);letter-spacing:-.045em;line-height:1.02}.line{width:64px;height:3px;border-radius:99px;background:linear-gradient(90deg,#b79cff,#f2be8c)}@keyframes zoom{from{transform:scale(1)}to{transform:scale(1.09)}}@keyframes lift{from{opacity:.84;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}</style><div class="stage"><img class="bg" src="{{KEYFRAME_3}}" alt=""><div class="glow"></div><div class="center"><span class="kicker">Introducing Nova OS</span><h1 class="title">Direct Every Frame<br>In One Space.</h1><div class="line"></div></div></div>`;
}

function novaOutroHtml(): string {
  return `<!doctype html><style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0d0b14;color:#f6f3ff;font:600 14px/1.3 system-ui,sans-serif}.stage{position:relative;width:100%;height:100%;display:grid;place-items:center;overflow:hidden}.bg{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;opacity:.45;animation:pan 4s ease-in-out infinite alternate}.veil{position:absolute;inset:0;background:linear-gradient(135deg,#120e1fdd,#0c0a12f0)}.box{position:relative;display:grid;gap:10px;justify-items:center;text-align:center;padding:24px 32px;border:1px solid #c5b3ff44;border-radius:16px;background:#161224cc;backdrop-filter:blur(10px)}.h2{margin:0;font-size:clamp(18px,4vw,38px);letter-spacing:-.035em}.sub{margin:0;font-weight:450;color:#c9c1df;font-size:clamp(11px,1.7vw,15px)}.cta{padding:8px 18px;border-radius:999px;background:#c5b3ff;color:#1b1130;font-size:clamp(10px,1.4vw,13px);letter-spacing:.04em}@keyframes pan{from{transform:scale(1) translateX(-1%)}to{transform:scale(1.07) translateX(1.5%)}}</style><div class="stage"><img class="bg" src="{{KEYFRAME_4}}" alt=""><div class="veil"></div><div class="box"><h2 class="h2">NOVA OS</h2><p class="sub">Storyboards, references, and motion clips—unified.</p><span class="cta">Start Building Free</span></div></div>`;
}

export function newProject(
  name: string,
  template?: TemplateId,
  assetOverrides?: Record<string, string>,
): StoryProject {
  const project = createProject(name, template, assetOverrides);
  linkStarredReferences(project, project.nodes.map((node) => node.id));
  return project;
}

function createProject(
  name: string,
  template?: TemplateId,
  assetOverrides?: Record<string, string>,
): StoryProject {
  if (!template) {
    const opening = makeNode({ title: "Opening shot" });
    return { id: makeID(), name, nodes: [opening], sequence: [opening.id], edges: [] };
  }

  const assets = { ...templateAssets[template], ...(assetOverrides ?? {}) };

  if (template === "cinematic") {
    const refStyle = makeNode({
      id: "ref-style",
      kind: "reference",
      referenceRole: "Style",
      title: "Fog & Rust Palette",
      x: 0,
      y: -270,
      camera: "Unspecified",
      prompt: "Volcanic basalt, diffused slate-blue fog, weathered rust-orange technical fabric, and warm amber doorway light.",
      media: assets.refStyle,
      approvedMedia: assets.refStyle,
    });
    const arrival = makeNode({
      id: "arrival",
      kind: "keyframe",
      title: "The arrival",
      x: 0,
      y: 0,
      seconds: 2.5,
      camera: "Establishing wide",
      skills: ["lighting", "focus"],
      prompt: "A lone traveler in a rust-orange jacket crosses a fog-covered volcanic plain. A remote concrete relay station emerges between dark ridges.",
      speechText: "Three days past the outer ridge, the beacon finally answered.",
      speechVoice: "bram",
      media: assets.shot1,
      approvedMedia: assets.shot1,
    });
    const threshold = makeNode({
      id: "threshold",
      kind: "keyframe",
      title: "The threshold",
      x: 337,
      y: 0,
      seconds: 2.5,
      camera: "Over the shoulder",
      skills: ["screenDirection", "lighting"],
      prompt: "Over the traveler’s shoulder as they approach a massive concrete portal. Keep the rust-orange jacket, cool fog and soft warm light inside the doorway.",
      speechText: "No footprints in the ash—only warm light breathing through raw concrete.",
      speechVoice: "bram",
      media: assets.shot2,
    });
    const inside = makeNode({
      id: "inside",
      kind: "keyframe",
      title: "Inside the relay",
      x: 674,
      y: 0,
      seconds: 3,
      camera: "Low angle",
      skills: ["focus", "matchCut"],
      prompt: "A distant silhouette of the traveler at the far end of a dark, geometric concrete chamber. A warm doorway frames the figure.",
      speechText: "Someone left the relay open on purpose.",
      speechVoice: "bram",
      media: assets.shot3,
    });
    const arrivalAlt = makeNode({
      id: "arrival-alt",
      kind: "variant",
      parent: arrival.id,
      title: "Ridgeline angle",
      x: 12,
      y: 245,
      seconds: 2.5,
      camera: "Establishing wide",
      prompt: "A wider alternate view of the traveler crossing the volcanic plain at the base of the ridge.",
      media: assets.shot4,
    });
    const thresholdAlt = makeNode({
      id: "threshold-alt",
      kind: "variant",
      parent: threshold.id,
      title: "Closer approach",
      x: 349,
      y: 245,
      seconds: 2.5,
      camera: "Medium shot",
      prompt: "A side view of the orange coat against the rough concrete doorway. Wind lifts the hem.",
      media: assets.shot5,
    });
    const insideAlt = makeNode({
      id: "inside-alt",
      kind: "variant",
      parent: inside.id,
      title: "Light shaft",
      x: 686,
      y: 245,
      seconds: 3,
      camera: "Low angle",
      prompt: "Low-angle alternate shot through the relay chamber, with a shaft of warm light and the traveler silhouetted.",
      media: assets.shot6,
    });
    const trailerReel = makeNode({
      id: "trailer-reel",
      kind: "variant",
      format: "html",
      htmlMode: "motion",
      parent: inside.id,
      title: "Teaser motion reel",
      x: 686,
      y: 460,
      seconds: 8,
      camera: "Unspecified",
      prompt: "Animated HTML motion teaser sequencing all three keyframes with crossfades and kinetic title overlay.",
      html: hollowSignalReelHtml(),
    });
    const nodes: StoryNode[] = [refStyle, arrival, threshold, inside, arrivalAlt, thresholdAlt, insideAlt, trailerReel];
    const edges: StoryEdge[] = [
      { from: refStyle.id, to: arrival.id, role: "Style" },
      { from: refStyle.id, to: threshold.id, role: "Style" },
      { from: refStyle.id, to: inside.id, role: "Style" },
      { from: arrival.id, to: threshold.id, role: "Continuity" },
      { from: threshold.id, to: inside.id, role: "Continuity" },
      { from: arrival.id, to: arrivalAlt.id, role: "Parent frame" },
      { from: threshold.id, to: thresholdAlt.id, role: "Parent frame" },
      { from: inside.id, to: insideAlt.id, role: "Parent frame" },
      { from: inside.id, to: trailerReel.id, role: "Parent frame" },
      { from: arrival.id, to: trailerReel.id, role: "Continuity" },
      { from: threshold.id, to: trailerReel.id, role: "Continuity" },
    ];
    return {
      id: makeID(),
      name,
      plot: {
        background: "A lone traveler crosses a fog-covered volcanic plain toward an abandoned concrete relay station.",
        theme: "Brutalist sci-fi minimalism, cool slate fog contrasted with warm amber interior light and rust-orange outerwear.",
        motifs: "Rust-orange jacket, monolithic concrete, diffused volcanic mist, geometric light shafts.",
      },
      nodes,
      sequence: [arrival.id, threshold.id, inside.id],
      edges,
    };
  }

  if (template === "product") {
    const refProduct = makeNode({
      id: "ref-product",
      kind: "reference",
      referenceRole: "Product",
      title: "Aura S1 · Product lock",
      x: 0,
      y: -270,
      prompt: "Sculptural matte-obsidian black and brushed-champagne titanium over-ear headphones with circular knurled dial.",
      media: assets.refProduct,
      approvedMedia: assets.refProduct,
    });
    const refStyle = makeNode({
      id: "ref-style",
      kind: "reference",
      referenceRole: "Style",
      title: "Basalt & Gold Mood",
      x: 280,
      y: -270,
      prompt: "Honed dark basalt stone, brushed champagne titanium reflections, and dramatic warm amber studio rim lighting.",
      media: assets.refStyle,
      approvedMedia: assets.refStyle,
    });
    const reveal = makeNode({
      id: "reveal",
      kind: "keyframe",
      title: "01 · Silhouette reveal",
      x: 0,
      y: 0,
      seconds: 2.5,
      camera: "Medium shot",
      skills: ["lighting", "copySpace"],
      prompt: "Dramatic low-key silhouette of the matte-obsidian headphones emerging from deep studio shadow on the right third, edged by warm amber rim light with clean left negative space for copy.",
      speechText: "Silence shouldn’t feel empty. It should feel sculpted.",
      speechVoice: "nadine",
      media: assets.shot1,
    });
    const macro = makeNode({
      id: "macro",
      kind: "keyframe",
      title: "02 · Material macro",
      x: 337,
      y: 0,
      seconds: 2,
      camera: "Extreme close-up",
      skills: ["productHero", "focus"],
      prompt: "Extreme macro of the knurled champagne-titanium volume dial and stitched charcoal leather earcup seam catching warm golden directional studio light.",
      speechText: "Machined champagne titanium. Zero plastic seams.",
      speechVoice: "nadine",
      media: assets.shot2,
    });
    const hero = makeNode({
      id: "hero",
      kind: "keyframe",
      title: "03 · Hero packshot",
      x: 674,
      y: 0,
      seconds: 3,
      camera: "Low angle",
      skills: ["productHero", "copySpace", "lighting"],
      prompt: "Iconic centered 3/4 hero packshot of the Aura S1 headphones resting on dark basalt with soft warm amber backlight and clean upper space for the brand mark.",
      speechText: "Meet Aura S1. Precision acoustic architecture.",
      speechVoice: "nadine",
      media: assets.shot3,
      approvedMedia: assets.shot3,
    });
    const daylightAlt = makeNode({
      id: "hero-daylight",
      kind: "variant",
      parent: hero.id,
      title: "Daylight editorial alt",
      x: 686,
      y: 245,
      seconds: 3,
      camera: "Medium shot",
      skills: ["productHero", "lighting"],
      prompt: "Alternate sunlit editorial lifestyle take of the exact Aura S1 headphones on warm travertine stone with crisp architectural morning shadows.",
      media: assets.variant1,
    });
    const endCard = makeNode({
      id: "end-card",
      kind: "variant",
      format: "html",
      htmlMode: "motion",
      parent: hero.id,
      title: "Launch end-card (HTML)",
      x: 686,
      y: 460,
      seconds: 4,
      camera: "Unspecified",
      prompt: "Animated HTML5 end-card pairing the approved hero packshot with kinetic product typography and a preorder badge.",
      html: productEndCardHtml(),
    });
    const nodes: StoryNode[] = [refProduct, refStyle, reveal, macro, hero, daylightAlt, endCard];
    const edges: StoryEdge[] = [
      { from: refProduct.id, to: reveal.id, role: "Product" },
      { from: refProduct.id, to: macro.id, role: "Product" },
      { from: refProduct.id, to: hero.id, role: "Product" },
      { from: refProduct.id, to: daylightAlt.id, role: "Product" },
      { from: refStyle.id, to: reveal.id, role: "Style" },
      { from: refStyle.id, to: macro.id, role: "Style" },
      { from: refStyle.id, to: hero.id, role: "Style" },
      { from: reveal.id, to: macro.id, role: "Continuity" },
      { from: macro.id, to: hero.id, role: "Continuity" },
      { from: hero.id, to: daylightAlt.id, role: "Parent frame" },
      { from: hero.id, to: endCard.id, role: "Parent frame" },
    ];
    return {
      id: makeID(),
      name,
      plot: {
        background: "Launch film for Aura S1 flagship headphones moving from mysterious silhouette to tactile craftsmanship and hero packshot.",
        theme: "Architectural dark studio luxury, honed basalt, brushed champagne titanium, warm directional amber rim light.",
        motifs: "Matte-obsidian earcups, knurled champagne dial, generous copy-safe negative space.",
      },
      nodes,
      sequence: [reveal.id, macro.id, hero.id],
      edges,
    };
  }

  if (template === "character") {
    const refIdentity = makeNode({
      id: "ref-identity",
      kind: "reference",
      referenceRole: "Identity",
      title: "Kira · Identity sheet",
      x: 0,
      y: -270,
      prompt: "Kira, mid-20s courier with sharp asymmetric dark bob, silver ear cuff, weathered dark-teal utility jacket with muted mustard shoulder patch.",
      media: assets.refIdentity,
      approvedMedia: assets.refIdentity,
    });
    const refLocation = makeNode({
      id: "ref-location",
      kind: "reference",
      referenceRole: "Background",
      title: "Platform 9 · Rain set",
      x: 280,
      y: -270,
      prompt: "Rain-slicked brutalist elevated urban night train platform reflecting warm amber station lamps and teal neon mist.",
      media: assets.refLocation,
      approvedMedia: assets.refLocation,
    });
    const establish = makeNode({
      id: "establish",
      kind: "keyframe",
      title: "01 · Platform arrival",
      x: 0,
      y: 0,
      seconds: 2.5,
      camera: "Establishing wide",
      skills: ["lighting", "screenDirection"],
      prompt: "Establishing wide shot of Kira in her dark-teal jacket standing alone on the wet night train platform as distant warm headlights pierce the mist.",
      speechText: "Last train to Sector Four leaves in ninety seconds.",
      speechVoice: "sabrina",
      media: assets.shot1,
    });
    const token = makeNode({
      id: "token",
      kind: "keyframe",
      title: "02 · The brass token",
      x: 337,
      y: 0,
      seconds: 2,
      camera: "Close-up",
      skills: ["focus", "lighting"],
      prompt: "Intimate medium close-up of Kira on the rainy platform glancing down at a small glowing warm-brass transit token in her palm, amber light on her face and silver ear cuff.",
      speechText: "If the pass is real, the doors won’t lock.",
      speechVoice: "sabrina",
      media: assets.shot2,
      approvedMedia: assets.shot2,
    });
    const boarding = makeNode({
      id: "boarding",
      kind: "keyframe",
      title: "03 · Boarding move",
      x: 674,
      y: 0,
      seconds: 2.5,
      camera: "Low angle",
      skills: ["movement", "matchCut", "screenDirection"],
      prompt: "Dynamic low-angle medium shot of Kira turning sharply toward brushed-steel train doors sliding open in warm interior light, wind catching her teal jacket.",
      speechText: "Don’t look back. Just step inside.",
      speechVoice: "sabrina",
      media: assets.shot3,
    });
    const dutchAlt = makeNode({
      id: "token-dutch",
      kind: "variant",
      parent: token.id,
      title: "Dutch tension alt",
      x: 349,
      y: 245,
      seconds: 2,
      camera: "Dutch angle",
      skills: ["lighting", "focus"],
      prompt: "Tight Dutch-angle alternate close-up of Kira looking sharply over her shoulder as blurred warm train lights streak across her cheekbone.",
      media: assets.variant1,
    });
    const nodes: StoryNode[] = [refIdentity, refLocation, establish, token, boarding, dutchAlt];
    const edges: StoryEdge[] = [
      { from: refIdentity.id, to: establish.id, role: "Identity" },
      { from: refIdentity.id, to: token.id, role: "Identity" },
      { from: refIdentity.id, to: boarding.id, role: "Identity" },
      { from: refIdentity.id, to: dutchAlt.id, role: "Identity" },
      { from: refLocation.id, to: establish.id, role: "Background" },
      { from: refLocation.id, to: token.id, role: "Background" },
      { from: refLocation.id, to: boarding.id, role: "Background" },
      { from: establish.id, to: token.id, role: "Continuity" },
      { from: token.id, to: boarding.id, role: "Continuity" },
      { from: token.id, to: dutchAlt.id, role: "Parent frame" },
    ];
    return {
      id: makeID(),
      name,
      plot: {
        background: "Kira races to catch a restricted midnight train using a forged brass transit token.",
        theme: "35mm anamorphic rain-noir, cool teal station mist cut by warm amber carriage light.",
        motifs: "Asymmetric dark bob, silver ear cuff, weathered teal utility jacket with mustard patch, wet concrete reflections.",
      },
      nodes,
      sequence: [establish.id, token.id, boarding.id],
      edges,
    };
  }

  if (template === "social") {
    const refCan = makeNode({
      id: "ref-can",
      kind: "reference",
      referenceRole: "Product",
      title: "Yuzu Matcha Can",
      x: 0,
      y: -270,
      ratio: "9:16",
      prompt: "Minimalist frosted pale-sage aluminum slim can with dark-green geometric emblem and crisp cold condensation droplets on pale limestone.",
      media: assets.refProduct,
      approvedMedia: assets.refProduct,
    });
    const hookA = makeNode({
      id: "hook-a",
      kind: "keyframe",
      title: "01 · 0–2s Splash hook",
      x: 0,
      y: 0,
      seconds: 1.5,
      camera: "Close-up",
      ratio: "9:16",
      skills: ["movement", "focus"],
      prompt: "High-speed vertical freeze-frame splash of sparkling emerald-gold matcha yuzu pouring over crystal ice cubes in a fluted glass, backlit golden sunlight.",
      speechText: "Still drinking flat afternoon iced coffee? Watch this.",
      speechVoice: "noelle",
      media: assets.shot1,
    });
    const hookB = makeNode({
      id: "hook-b",
      kind: "variant",
      parent: hookA.id,
      title: "Hook B · Can crack",
      x: 12,
      y: 245,
      seconds: 1.5,
      camera: "Extreme close-up",
      ratio: "9:16",
      skills: ["movement", "productHero"],
      prompt: "Alternate A/B opening hook: extreme close-up of a hand cracking the frosted aluminum tab with fizzy mist exploding in golden-hour sunlight.",
      speechText: "Hear that snap? Cold-pressed yuzu meets ceremonial matcha.",
      speechVoice: "noelle",
      media: assets.variantHook,
    });
    const lifestyle = makeNode({
      id: "lifestyle",
      kind: "keyframe",
      title: "02 · Studio sip",
      x: 337,
      y: 0,
      seconds: 2,
      camera: "First-person POV",
      ratio: "9:16",
      skills: ["lighting", "screenDirection"],
      prompt: "Sunlit creative desk POV holding the beaded fluted glass of iced yuzu matcha beside an open sketchbook, laptop, and frosted sage can.",
      speechText: "Crisp citrus fizz, calm focus, zero three-PM crash.",
      speechVoice: "noelle",
      media: assets.shot2,
    });
    const cta = makeNode({
      id: "cta",
      kind: "keyframe",
      title: "03 · Copy-safe CTA",
      x: 674,
      y: 0,
      seconds: 2.5,
      camera: "Medium shot",
      ratio: "9:16",
      skills: ["productHero", "copySpace"],
      prompt: "Vertical hero packshot placing the frosted sage can and sparkling fluted glass in the lower half on travertine, leaving bright clean top space for CTA text.",
      speechText: "Grab the starter 6-pack below before Friday’s drop sells out.",
      speechVoice: "noelle",
      media: assets.shot3,
      approvedMedia: assets.shot3,
    });
    const nodes: StoryNode[] = [refCan, hookA, hookB, lifestyle, cta];
    const edges: StoryEdge[] = [
      { from: refCan.id, to: hookA.id, role: "Product" },
      { from: refCan.id, to: hookB.id, role: "Product" },
      { from: refCan.id, to: lifestyle.id, role: "Product" },
      { from: refCan.id, to: cta.id, role: "Product" },
      { from: hookA.id, to: lifestyle.id, role: "Continuity" },
      { from: lifestyle.id, to: cta.id, role: "Continuity" },
      { from: hookA.id, to: hookB.id, role: "Parent frame" },
    ];
    return {
      id: makeID(),
      name,
      plot: {
        background: "High-converting 6-second vertical Reels/TikTok ad testing two scroll-stopping visual hooks for a sparkling yuzu matcha drink.",
        theme: "Crisp sunlit editorial DTC photography, luminous emerald-gold citrus highlights, bright limestone surfaces.",
        motifs: "Frosted pale-sage slim can, fluted glass condensation, energetic sunlight splashes, upper-third caption safe zone.",
      },
      nodes,
      sequence: [hookA.id, lifestyle.id, cta.id],
      edges,
    };
  }

  // template === "explainer"
  const refStyle = makeNode({
    id: "ref-style",
    kind: "reference",
    referenceRole: "Style",
    title: "Smoked Glass & Violet",
    x: 0,
    y: -270,
    prompt: "Dark obsidian smoked glass, frosted translucent acrylic planes, soft lavender-violet and warm amber rim light.",
    media: assets.refStyle,
    approvedMedia: assets.refStyle,
  });
  const opener = makeNode({
    id: "opener",
    kind: "keyframe",
    format: "html",
    htmlMode: "motion",
    title: "01 · Kinetic opener",
    x: 0,
    y: 0,
    seconds: 3,
    camera: "Unspecified",
    skills: ["copySpace"],
    prompt: "Animated HTML5 motion title opener introducing Nova OS over a subtly zooming frosted-glass backdrop.",
    speechText: "Creative tools shouldn’t scatter your best ideas across ten tabs.",
    speechVoice: "lucian",
    html: novaOpenerHtml(),
  });
  const chaos = makeNode({
    id: "chaos",
    kind: "keyframe",
    title: "02 · The friction",
    x: 337,
    y: 0,
    seconds: 2.5,
    camera: "Top-down",
    skills: ["lighting", "focus"],
    prompt: "Moody overhead editorial shot of a cluttered desk with tangled cables, stacked papers, and harsh cool monitor glow representing scattered workflows.",
    speechText: "Scripts in docs, references in folders, renders buried in chats.",
    speechVoice: "lucian",
    media: assets.shot2,
  });
  const breakthrough = makeNode({
    id: "breakthrough",
    kind: "keyframe",
    title: "03 · Spatial alignment",
    x: 674,
    y: 0,
    seconds: 3,
    camera: "Close-up",
    skills: ["lighting", "matchCut"],
    prompt: "Sleek dark-studio 3D macro of five translucent frosted smoked-glass cards snapping into crisp horizontal alignment with lavender and amber rim light.",
    speechText: "Nova brings every beat, reference, and take onto one living timeline.",
    speechVoice: "lucian",
    media: assets.shot3,
    approvedMedia: assets.shot3,
  });
  const warmAlt = makeNode({
    id: "breakthrough-warm",
    kind: "variant",
    parent: breakthrough.id,
    title: "Warm copper look",
    x: 686,
    y: 245,
    seconds: 3,
    camera: "Close-up",
    skills: ["lighting"],
    prompt: "Alternate warm copper-amber and deep indigo lighting direction for the snapping translucent glass frames.",
    media: assets.variantLook,
  });
  const workspace = makeNode({
    id: "workspace",
    kind: "keyframe",
    title: "04 · Calm in action",
    x: 1011,
    y: 0,
    seconds: 3,
    camera: "Medium shot",
    skills: ["focus", "copySpace"],
    prompt: "Calm minimalist architectural desk bathed in warm dusk light, featuring a sleek dark glass display showing a clean spatial node graph.",
    speechText: "Direct faster, lock continuity, and export in any format.",
    speechVoice: "lucian",
    media: assets.shot4,
  });
  const outro = makeNode({
    id: "outro",
    kind: "keyframe",
    format: "html",
    htmlMode: "motion",
    title: "05 · Launch CTA card",
    x: 1348,
    y: 0,
    seconds: 3.5,
    camera: "Unspecified",
    skills: ["copySpace"],
    prompt: "Animated HTML5 glassmorphism launch end-card featuring the workspace frame and primary CTA pill.",
    speechText: "Try Nova OS today.",
    speechVoice: "lucian",
    html: novaOutroHtml(),
  });
  const nodes: StoryNode[] = [refStyle, opener, chaos, breakthrough, warmAlt, workspace, outro];
  const edges: StoryEdge[] = [
    { from: refStyle.id, to: chaos.id, role: "Style" },
    { from: refStyle.id, to: breakthrough.id, role: "Style" },
    { from: refStyle.id, to: workspace.id, role: "Style" },
    { from: refStyle.id, to: warmAlt.id, role: "Style" },
    { from: opener.id, to: chaos.id, role: "Continuity" },
    { from: chaos.id, to: breakthrough.id, role: "Continuity" },
    { from: breakthrough.id, to: workspace.id, role: "Continuity" },
    { from: workspace.id, to: outro.id, role: "Continuity" },
    { from: breakthrough.id, to: warmAlt.id, role: "Parent frame" },
  ];
  return {
    id: makeID(),
    name,
    plot: {
      background: "15-second startup launch film transitioning from scattered creative tools to a unified spatial storyboard workspace.",
      theme: "Editorial industrial-design minimalism, obsidian smoked glass, soft lavender-violet and warm amber rim light.",
      motifs: "Translucent floating frames, crisp horizontal alignment, dark-glass UI clarity, kinetic motion typography.",
    },
    nodes,
    sequence: [opener.id, chaos.id, breakthrough.id, workspace.id, outro.id],
    edges,
  };
}
