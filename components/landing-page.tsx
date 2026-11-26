import Link from "next/link";
import { ArrowRight, ArrowUpRight, Coffee, Heart } from "lucide-react";
import { FramebyLogo } from "@/components/frameby-logo";
import { HeroCollage, HeroMobileStrip } from "@/components/landing/hero-collage";
import { PipelineIcon, type PipelineName } from "@/components/landing/pipeline-icons";
import { DirectStageCard, IterateStageCard, CutStageCard } from "@/components/landing/triptych-demos";
import { OneCanvasSection } from "@/components/landing/one-canvas-demo";
import { WorkflowBand } from "@/components/landing/workflow-band";
import { HeroStudioDemo } from "@/components/landing/hero-studio-demo";
import { McpInboxDemo } from "@/components/landing/mcp-inbox-demo";
import { ReviewDemo } from "@/components/landing/review-demo";
import { CopyCommand } from "@/components/landing/copy-command";
import "./landing.css";

const DONATE_SPONSOR_URL = process.env.NEXT_PUBLIC_DONATE_URL || "https://github.com/sponsors";
const DONATE_KOFI_URL = process.env.NEXT_PUBLIC_KOFI_URL || "https://ko-fi.com";

const PIPELINE_MARKS: PipelineName[] = [
  "ComfyUI",
  "Fal",
  "Ollama",
  "vLLM",
  "Replicate",
  "ElevenLabs",
  "OpenTimelineIO",
  "FCPXML",
  "MCP",
];

type AdapterTile = {
  id: string;
  name: string;
  category: string;
  spec: string;
  details: string[];
  image: string;
  href: string;
  span: "wide" | "narrow" | "third";
};

const ADAPTER_ROW_1: AdapterTile[] = [
  {
    id: "comfyui",
    name: "ComfyUI",
    category: "Local GPU Graphs",
    spec: "API JSON · {{PROMPT}} {{REF_1}} {{DEPTH}}",
    details: ["Local workflow JSON", "Depth & normal passes", "Zero per-render markup"],
    image: "/storyboard/shot-1.webp",
    href: "/docs/adapters",
    span: "wide",
  },
  {
    id: "fal",
    name: "Fal",
    category: "Hosted BYOK",
    spec: "FLUX Kontext · Kling 2.1",
    details: ["Multi-reference lock", "Image-to-video takes"],
    image: "/storyboard/templates/character/variant-1.webp",
    href: "/docs/adapters",
    span: "narrow",
  },
];

const ADAPTER_ROW_2: AdapterTile[] = [
  {
    id: "ollama",
    name: "Ollama & vLLM",
    category: "OpenAI-Compatible",
    spec: "Custom base URL · Local LLMs",
    details: ["Shot breakdown & prompt assist", "Runs air-gapped on your machine"],
    image: "/storyboard/templates/explainer/shot-2.webp",
    href: "/docs/adapters",
    span: "third",
  },
  {
    id: "replicate",
    name: "Replicate",
    category: "Hosted BYOK",
    spec: "Stills · Motion · Receipts",
    details: ["Saved model & seed receipts", "Fork any prior take"],
    image: "/storyboard/templates/product/shot-2.webp",
    href: "/docs/adapters",
    span: "third",
  },
  {
    id: "elevenlabs",
    name: "ElevenLabs",
    category: "Voiceover & Audio",
    spec: "TTS & /audio/speech",
    details: ["Dialogue tracks on the timeline", "Waveform beat sync"],
    image: "/storyboard/templates/cinematic/ref-style.webp",
    href: "/docs/adapters",
    span: "third",
  },
];

const ADAPTER_ROW_3: AdapterTile[] = [
  {
    id: "mcp-server",
    name: "MCP Server",
    category: "Agent Protocol",
    spec: "Streamable HTTP /api/mcp · 16 MiB PUT",
    details: ["Scoped read/write bearer tokens", "Optimistic revision locking"],
    image: "/storyboard/templates/explainer/shot-4.webp",
    href: "/docs/mcp",
    span: "narrow",
  },
  {
    id: "editorial",
    name: "Editorial Exports",
    category: "DaVinci · Premiere · Client",
    spec: "H.264 MP4 · OTIO · FCPXML · PDF",
    details: ["Relinkable media folders", "Contact sheets & shot lists", "Standalone HTML cuts"],
    image: "/storyboard/shot-4.webp",
    href: "/docs/export",
    span: "wide",
  },
];

export function LandingPage() {
  return (
    <main className="landing">
      {/* FLOATING GLASSMORPHIC NAV */}
      <header className="flora-nav">
        <div className="flora-nav__inner">
          <Link href="/" className="flora-brand" aria-label="Frameby home">
            <FramebyLogo className="flora-brand__mark" />
            <span>FRAMEBY</span>
          </Link>

          <nav className="flora-nav__links" aria-label="Main navigation">
            <a href="#workflow-triptych">Canvas</a>
            <a href="#workflows">Workflows</a>
            <a href="#studio">Studio</a>
            <a href="#models">Models</a>
            <a href="#agents">MCP &amp; Review</a>
            <Link href="/docs">Docs</Link>
          </nav>

          <div className="flora-nav__actions">
            <a href="#support" className="flora-pill flora-pill--donate flora-pill--nav-donate">
              <Heart size={14} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              Donate
            </a>
            <Link href="/projects" className="flora-pill flora-pill--white flora-pill--sm">
              Open studio
            </Link>
          </div>
        </div>
      </header>

      {/* HERO: ANIMATED SPATIAL CINEMA COLLAGE ON PURE #000 */}
      <section className="flora-hero" id="hero">
        <HeroCollage />

        <div className="flora-hero__center">
          <h1>
            Your <em>directing</em> workspace
          </h1>
          <p className="flora-hero__sub">
            Storyboard, lock visual continuity, and cut playable animatics — running on your own
            models.
          </p>
          <div className="flora-hero__actions">
            <Link href="/projects" className="flora-pill flora-pill--green flora-pill--lg">
              Open studio <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <a href="#support" className="flora-pill flora-pill--donate flora-pill--lg">
              <Heart size={15} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              Donate &amp; Support
            </a>
          </div>
          <p className="flora-hero__meta">
            Self-hosted · Free forever · Bring your own keys (BYOK)
          </p>
        </div>

        {/* Clean mobile filmstrip (shown <= 980px when perimeter collage collapses) */}
        <HeroMobileStrip />
      </section>

      {/* PIPELINE STRIP WITH REAL BRAND & FORMAT ICONS */}
      <section className="flora-marquee" aria-label="Supported engines and editorial formats">
        <div className="flora-marquee__inner">
          <span className="flora-marquee__label">Runs with your local &amp; BYOK pipeline</span>
          <ul className="flora-marquee__list">
            {PIPELINE_MARKS.map((mark) => (
              <li key={mark} className="flora-marquee__item">
                <PipelineIcon name={mark} className="flora-marquee__ico" />
                <span>{mark}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 01 DIRECT / 02 ITERATE / 03 CUT TRIPTYCH WITH LIVE STAGESHOW DEMOS */}
      <section className="flora-triptych" id="workflow-triptych">
        <div className="flora-section-head">
          <h2>Never lose the thread of your cut.</h2>
          <p>
            Frameby holds your references, takes, and animatic timeline on one local board — so
            every direction stays connected from beat one to sign-off.
          </p>
        </div>

        <div className="flora-triptych__grid" id="triptych-demos">
          <article className="flora-tcard">
            <div className="flora-tcard__head">
              <span className="flora-tcard__num">01</span>
              <h3>Direct</h3>
            </div>
            <div className="flora-tcard__stage" suppressHydrationWarning>
              <DirectStageCard />
            </div>
            <div className="flora-tcard__foot">
              <strong>Branch beats without losing the graph.</strong>
              <p>
                Spawn keyframes, alternate takes, HTML motion cards, and 3D camera blockouts
                directly on the canvas.
              </p>
            </div>
          </article>

          <article className="flora-tcard">
            <div className="flora-tcard__head">
              <span className="flora-tcard__num">02</span>
              <h3>Iterate</h3>
            </div>
            <div className="flora-tcard__stage" suppressHydrationWarning>
              <IterateStageCard />
            </div>
            <div className="flora-tcard__foot">
              <strong>Get to final faster.</strong>
              <p>
                Compare generated takes side by side against locked product and identity references
                before pinning winners.
              </p>
            </div>
          </article>

          <article className="flora-tcard">
            <div className="flora-tcard__head">
              <span className="flora-tcard__num">03</span>
              <h3>Cut</h3>
            </div>
            <div className="flora-tcard__stage" suppressHydrationWarning>
              <CutStageCard />
            </div>
            <div className="flora-tcard__foot">
              <strong>Screen the cut before rendering video.</strong>
              <p>
                Play 24 FPS animatics with voiceover waveforms, beat markers, and one-click OTIO or
                FCPXML handoff.
              </p>
            </div>
          </article>
        </div>
      </section>

      {/* EVERY MODEL. ONE CANVAS. — FLOATING SPATIAL NODE GRAPH */}
      <OneCanvasSection />

      {/* FULL-BLEED INTERACTIVE CINEMA WORKFLOW SHOWCASE */}
      <WorkflowBand />

      {/* INSIDE THE STUDIO — FULL INTERACTIVE 3-MODE STAGESHOW */}
      <section className="flora-studio" id="studio">
        <div className="flora-studio__head">
          <div className="flora-section-head">
            <h2>Inside the studio.</h2>
            <p>
              Switch between Graph &amp; Impact Lens, Compare Takes, and Animatic Theatre — live on
              real bundled sequences.
            </p>
          </div>
          <CopyCommand command="docker compose up --build --wait" className="flora-studio__cmd" />
        </div>

        <div className="flora-studio__frame" id="hero-demo" suppressHydrationWarning>
          <HeroStudioDemo />
        </div>
      </section>

      {/* VISUAL ENGINE & ADAPTER PHOTO MOSAIC */}
      <section className="flora-mosaic" id="models">
        <div className="flora-mosaic__head">
          <div className="flora-section-head">
            <h2>Every engine. Your machine.</h2>
            <p>
              Bring local GPUs or your own API keys. Media binaries, prompts, and render receipts
              stay in your local PostgreSQL and <code>.frameby/media</code> folder.
            </p>
          </div>
          <div className="flora-mosaic__actions">
            <Link href="/docs/adapters" className="flora-pill flora-pill--dark">
              Adapter docs
            </Link>
            <Link href="/projects" className="flora-pill flora-pill--white">
              Open studio
            </Link>
          </div>
        </div>

        <div className="flora-mosaic__rows">
          <div className="flora-mosaic__row flora-mosaic__row--75">
            {ADAPTER_ROW_1.map((tile) => (
              <Link key={tile.id} href={tile.href} className="flora-tile">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={tile.image} alt="" className="flora-tile__img" />
                <div className="flora-tile__scrim" aria-hidden="true" />
                <div className="flora-tile__body">
                  <div className="flora-tile__top">
                    <span className="flora-tile__cat">{tile.category}</span>
                    <ArrowUpRight size={15} className="flora-tile__arrow" aria-hidden="true" />
                  </div>
                  <div className="flora-tile__bottom">
                    <h3>{tile.name}</h3>
                    <p className="flora-tile__spec">{tile.spec}</p>
                    <ul className="flora-tile__list">
                      {tile.details.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          <div className="flora-mosaic__row flora-mosaic__row--333">
            {ADAPTER_ROW_2.map((tile) => (
              <Link key={tile.id} href={tile.href} className="flora-tile flora-tile--compact">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={tile.image} alt="" className="flora-tile__img" />
                <div className="flora-tile__scrim" aria-hidden="true" />
                <div className="flora-tile__body">
                  <div className="flora-tile__top">
                    <span className="flora-tile__cat">{tile.category}</span>
                    <ArrowUpRight size={15} className="flora-tile__arrow" aria-hidden="true" />
                  </div>
                  <div className="flora-tile__bottom">
                    <h3>{tile.name}</h3>
                    <p className="flora-tile__spec">{tile.spec}</p>
                    <ul className="flora-tile__list">
                      {tile.details.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Link>
            ))}
          </div>

          <div className="flora-mosaic__row flora-mosaic__row--57">
            {ADAPTER_ROW_3.map((tile) => (
              <Link key={tile.id} href={tile.href} className="flora-tile">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={tile.image} alt="" className="flora-tile__img" />
                <div className="flora-tile__scrim" aria-hidden="true" />
                <div className="flora-tile__body">
                  <div className="flora-tile__top">
                    <span className="flora-tile__cat">{tile.category}</span>
                    <ArrowUpRight size={15} className="flora-tile__arrow" aria-hidden="true" />
                  </div>
                  <div className="flora-tile__bottom">
                    <h3>{tile.name}</h3>
                    <p className="flora-tile__spec">{tile.spec}</p>
                    <ul className="flora-tile__list">
                      {tile.details.map((d) => (
                        <li key={d}>{d}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* LIVE STAGESHOW PAIR: AGENT MCP INBOX & CLIENT REVIEW */}
      <section className="flora-pair" id="agents">
        <div className="flora-section-head">
          <h2>Built for agents &amp; client sign-off.</h2>
          <p>
            Let Claude, Codex, or Cursor push candidate takes over MCP — then send a revocable link
            for frame-pinned approvals.
          </p>
        </div>

        <div className="flora-pair__grid">
          <article className="flora-pcard" id="mcp">
            <div className="flora-pcard__head">
              <div>
                <span className="flora-pcard__kicker">Streamable HTTP · /api/mcp</span>
                <h3>Agent MCP Inbox</h3>
              </div>
              <Link href="/docs/mcp" className="flora-pcard__link">
                MCP reference <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </div>

            <div className="flora-pcard__stage" id="mcp-demo" suppressHydrationWarning>
              <McpInboxDemo />
            </div>

            <p className="flora-pcard__copy">
              Agents stream stills or clips up to 16 MiB via binary <code>PUT</code> and land
              variants in your inbox with optimistic revision locking — never overwriting a pinned
              approval.
            </p>
          </article>

          <article className="flora-pcard" id="review">
            <div className="flora-pcard__head">
              <div>
                <span className="flora-pcard__kicker">Read-only · Revocable tokens</span>
                <h3>Frame-Pinned Review</h3>
              </div>
              <Link href="/docs/review" className="flora-pcard__link">
                Review guide <ArrowUpRight size={13} aria-hidden="true" />
              </Link>
            </div>

            <div className="flora-pcard__stage" id="review-demo" suppressHydrationWarning>
              <ReviewDemo />
            </div>

            <p className="flora-pcard__copy">
              Clients scrub the cut without an account, drop numbered pins on exact coordinates, and
              mark shots approved while your main studio graph stays untouched.
            </p>
          </article>
        </div>
      </section>

      {/* INDEPENDENT SUPPORT & DONATION CLOSING BAND */}
      <section className="flora-closing" id="support">
        <div className="flora-closing__inner">
          <div className="flora-closing__copy">
            <span className="flora-closing__eyebrow">Free forever · Self-hosted · BYOK</span>
            <h2>Built independently for directors who own their tools.</h2>
            <p>
              No subscriptions, no token markups, no cloud lock-in. If Frameby helps you direct
              better cuts, back the project to fund new adapters and releases.
            </p>
          </div>
          <div className="flora-closing__actions">
            <a
              href={DONATE_SPONSOR_URL}
              target="_blank"
              rel="noreferrer"
              className="flora-pill flora-pill--donate flora-pill--xl"
            >
              <Heart size={16} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              Donate to Frameby
            </a>
            <a
              href={DONATE_KOFI_URL}
              target="_blank"
              rel="noreferrer"
              className="flora-pill flora-pill--dark flora-pill--lg"
            >
              <Coffee size={15} aria-hidden="true" />
              Buy us a coffee
            </a>
          </div>
        </div>
      </section>

      {/* MULTI-COLUMN MINIMAL FOOTER */}
      <footer className="flora-footer">
        <div className="flora-footer__inner">
          <div className="flora-footer__brand">
            <Link href="/" className="flora-brand" aria-label="Frameby home">
              <FramebyLogo className="flora-brand__mark" />
              <span>FRAMEBY</span>
            </Link>
            <p>Self-hosted AI storyboard &amp; animatic studio. PolyForm Noncommercial 1.0.0.</p>
          </div>

          <div className="flora-footer__cols">
            <div>
              <h4>Studio</h4>
              <ul>
                <li><Link href="/projects">Open Studio</Link></li>
                <li><Link href="/docs/tour">App Tour</Link></li>
                <li><Link href="/docs/timeline">Animatic Timeline</Link></li>
                <li><Link href="/docs/review">Client Review</Link></li>
              </ul>
            </div>
            <div>
              <h4>Pipeline</h4>
              <ul>
                <li><Link href="/docs/adapters">Model Adapters</Link></li>
                <li><Link href="/docs/mcp">MCP Server</Link></li>
                <li><Link href="/docs/export">Editorial Exports</Link></li>
              </ul>
            </div>
            <div>
              <h4>Resources</h4>
              <ul>
                <li><Link href="/docs">Documentation</Link></li>
                <li><Link href="/docs/getting-started">Getting Started</Link></li>
                <li><Link href="/docs/license">License</Link></li>
                <li><a href="#support">Donate</a></li>
              </ul>
            </div>
          </div>
        </div>

        {/* ATMOSPHERIC CROPPED EDITORIAL WATERMARK */}
        <div className="flora-watermark" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/storyboard/shot-4.webp" alt="" className="flora-watermark__bg" />
          <div className="flora-watermark__veil" />
          <span className="flora-watermark__word">FRAMEBY</span>
        </div>
      </footer>
    </main>
  );
}
