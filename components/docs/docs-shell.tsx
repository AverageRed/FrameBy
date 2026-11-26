"use client";

import { FramebyLogo, FramebyWordmark } from "@/components/frameby-logo";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, Menu, Search, X } from "lucide-react";
import { adjacentDocs, docsNav, type DocsNavItem } from "./nav";
import "./docs.css";

function NavList({ query, onNavigate }: { query: string; onNavigate?: () => void }) {
  const pathname = usePathname();
  const term = query.trim().toLowerCase();
  const groups = docsNav
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => !term || `${item.title} ${item.description}`.toLowerCase().includes(term)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <nav className="docs-nav" aria-label="Documentation pages">
      {groups.length === 0 ? <p className="docs-nav-empty">No pages match “{query}”.</p> : null}
      {groups.map((group) => (
        <div className="docs-nav-group" key={group.title}>
          <span className="docs-nav-group-title">{group.title}</span>
          <ul>
            {group.items.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link href={item.href} className={active ? "docs-nav-link active" : "docs-nav-link"}
                    aria-current={active ? "page" : undefined} onClick={onNavigate}>
                    <span>{item.title}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function OnThisPage({ article }: { article: RefObject<HTMLElement | null> }) {
  const pathname = usePathname();
  const [headings, setHeadings] = useState<HTMLElement[]>([]);
  const [active, setActive] = useState("");

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-90px 0px -70% 0px" },
    );
    const frame = requestAnimationFrame(() => {
      const nodes = Array.from(article.current?.querySelectorAll<HTMLElement>("h2[id], h3[id]") ?? [])
        // Cache Components can retain the previous page in a hidden Activity.
        .filter((node) => node.getClientRects().length > 0);
      setActive("");
      setHeadings(nodes);
      nodes.forEach((node) => observer.observe(node));
    });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [article, pathname]);

  if (!headings.length) return null;
  return (
    <div className="docs-toc-inner">
      <span className="docs-toc-title">On this page</span>
      <ul>
        {headings.map((heading) => (
          <li key={heading.id} className={heading.tagName === "H3" ? "docs-toc-sub" : undefined}>
            <a href={`#${heading.id}`} className={active === heading.id ? "active" : undefined}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                if (window.location.hash !== event.currentTarget.hash) window.history.pushState(null, "", event.currentTarget.hash);
                heading.scrollIntoView();
              }}>{heading.textContent?.replace(/#$/, "").trim()}</a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Pager() {
  const pathname = usePathname();
  const { previous, next } = adjacentDocs(pathname);
  const item = (entry: DocsNavItem | undefined, direction: "previous" | "next") => {
    if (!entry) return <span className="docs-pager-spacer" />;
    const Icon = direction === "previous" ? ArrowLeft : ArrowRight;
    return (
      <Link href={entry.href} className={`docs-pager-${direction}`}>
        <span className="docs-pager-label">{direction === "previous" ? "Previous" : "Next"}</span>
        <span className="docs-pager-title"><Icon size={15} aria-hidden="true" /> {entry.title}</span>
      </Link>
    );
  };
  return (
    <nav className="docs-pager" aria-label="More documentation">
      {item(previous, "previous")}
      {item(next, "next")}
    </nav>
  );
}

export function DocsShell({ children }: { children: ReactNode }) {
  const article = useRef<HTMLElement>(null);
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const frame = requestAnimationFrame(() => { setMobileOpen(false); setQuery(""); });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="docs-root">
      <header className="docs-topbar">
        <div className="docs-topbar-left">
          <button type="button" className="docs-menu-button" aria-label="Open documentation menu" aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((open) => !open)}>
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
          <Link href="/docs" className="docs-brand">
            <FramebyLogo className="docs-brandmark" />
            <FramebyWordmark />
            <span className="docs-brand-divider" />
            <span className="docs-brand-section">Docs</span>
          </Link>
        </div>
        <div className="docs-topbar-right">
          <span className="docs-license-chip">Personal use</span>
          <Link href="/projects" className="docs-studio-link">Open studio <ArrowUpRight size={14} aria-hidden="true" /></Link>
        </div>
      </header>

      <div className="docs-frame">
        <aside className={`docs-sidebar${mobileOpen ? " open" : ""}`} aria-label="Documentation sidebar">
          <label className="docs-search">
            <Search size={15} aria-hidden="true" />
            <input ref={searchRef} type="search" placeholder="Search these pages" aria-label="Search documentation"
              value={query} onChange={(event) => setQuery(event.target.value)} />
            <kbd>/</kbd>
          </label>
          <NavList query={query} onNavigate={() => setMobileOpen(false)} />
          <div className="docs-sidebar-foot">
            <Link href="/docs/license">Frameby is licensed for personal, noncommercial use.</Link>
          </div>
        </aside>
        {mobileOpen ? <button type="button" className="docs-backdrop" aria-label="Close documentation menu" onClick={() => setMobileOpen(false)} /> : null}

        <div className="docs-body">
          <main className="docs-main" id="main">
            <article ref={article} className="docs-prose">{children}</article>
            <Pager />
            <footer className="docs-footer">
              <span>Frameby docs</span>
              <span>Written for people who just want to make a storyboard.</span>
            </footer>
          </main>
          <aside className="docs-toc" aria-label="On this page"><OnThisPage article={article} /></aside>
        </div>
      </div>
    </div>
  );
}
