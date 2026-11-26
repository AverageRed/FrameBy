import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, CircleAlert, Info, Lightbulb, Sparkles, TriangleAlert } from "lucide-react";

export function PageHeader({ eyebrow, title, lede, children }: { eyebrow: string; title: string; lede?: string; children?: ReactNode }) {
  return (
    <header className="docs-page-header">
      <span className="docs-eyebrow">{eyebrow}</span>
      <h1>{title}</h1>
      {lede ? <p className="docs-lede">{lede}</p> : null}
      {children ? <div className="docs-page-meta">{children}</div> : null}
    </header>
  );
}

type ScreenshotProps = {
  src: string;
  alt: string;
  width: number;
  height: number;
  caption?: ReactNode;
  narrow?: boolean;
};

export function Screenshot({ src, alt, width, height, caption, narrow = false }: ScreenshotProps) {
  return (
    <figure className={`docs-shot${narrow ? " docs-shot-narrow" : ""}`}>
      <a className="docs-shot-link" href={src} target="_blank" rel="noreferrer" title="Open full-size image">
        <Image src={src} alt={alt} width={width} height={height} sizes="(max-width: 900px) 100vw, 820px" quality={88} />
        <span className="docs-shot-zoom" aria-hidden="true">View full size</span>
      </a>
      {caption ? <figcaption>{caption}</figcaption> : null}
    </figure>
  );
}

export function ScreenshotPair({ children }: { children: ReactNode }) {
  return <div className="docs-shot-pair">{children}</div>;
}

const calloutMeta = {
  note: { label: "Note", Icon: Info },
  tip: { label: "Tip", Icon: Lightbulb },
  warning: { label: "Watch out", Icon: TriangleAlert },
  important: { label: "Important", Icon: CircleAlert },
  shortcut: { label: "Shortcut", Icon: Sparkles },
} as const;

type CalloutKind = keyof typeof calloutMeta;

export function Callout({ children, title, kind = "note" }: { children: ReactNode; title?: string; kind?: CalloutKind }) {
  const meta = calloutMeta[kind];
  return (
    <aside className={`docs-callout docs-callout-${kind}`}>
      <meta.Icon aria-hidden="true" />
      <div>
        <strong className="docs-callout-title">{title ?? meta.label}</strong>
        <div className="docs-callout-body">{children}</div>
      </div>
    </aside>
  );
}

export function Steps({ children }: { children: ReactNode }) {
  return <ol className="docs-steps">{children}</ol>;
}

export function Step({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <li>
      <div>
        {title ? <strong className="docs-step-title">{title}</strong> : null}
        <div className="docs-step-body">{children}</div>
      </div>
    </li>
  );
}

export function DocCards({ children }: { children: ReactNode }) {
  return <div className="docs-card-grid">{children}</div>;
}

export function DocCard({ href, title, children, eyebrow }: { href: string; title: string; children: ReactNode; eyebrow?: string }) {
  return (
    <Link className="docs-card" href={href}>
      <span className="docs-card-body">
        {eyebrow ? <span className="docs-card-eyebrow">{eyebrow}</span> : null}
        <strong>{title}</strong>
        <span className="docs-card-text">{children}</span>
      </span>
      <ArrowRight className="docs-card-arrow" size={17} aria-hidden="true" />
    </Link>
  );
}

export function Key({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}

export function Pill({ children }: { children: ReactNode }) {
  return <span className="docs-pill">{children}</span>;
}

export function Faq({ children }: { children: ReactNode }) {
  return <div className="docs-faq">{children}</div>;
}

export function Question({ question, children }: { question: string; children: ReactNode }) {
  return (
    <details className="docs-question">
      <summary>{question}</summary>
      <div>{children}</div>
    </details>
  );
}

export function KbdRow({ action, keys }: { action: string; keys: string }) {
  return (
    <div className="docs-kbd-row">
      <span>{action}</span>
      <kbd>{keys}</kbd>
    </div>
  );
}

export function FileTree({ children }: { children: ReactNode }) {
  return <div className="docs-file-tree">{children}</div>;
}
