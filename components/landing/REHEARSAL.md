# Frameby Landing Page — Stageshow Rehearsal Notes

## Design Direction
- Pure `#000000` gallery ground modeled after Flora.ai's editorial visual hierarchy (`Your directing workspace` spatial cinema collage hero, `01 Direct` / `02 Iterate` / `03 Cut` triptych, `Every model. One canvas.` floating spatial node graph, full-bleed interactive `WorkflowBand`, full interactive 3-mode `HeroStudioDemo`, photographic `Every engine. Your machine.` adapter mosaic, side-by-side `McpInboxDemo` & `ReviewDemo` live stages, and atmospheric cropped `FRAMEBY` footer watermark).
- Uses real bundled artwork from `public/storyboard/` (excluding `templates/social/variant-hook.webp`).

## Stages Filmed (`1440px` & `390px`)
1. `DirectStageCard`, `IterateStageCard`, `CutStageCard` (`components/landing/triptych-demos.tsx`) — `340×292` cards (exact 1:1 fit in both desktop 3-column grid and `390px` mobile column).
2. `OneCanvasSection` (`components/landing/one-canvas-demo.tsx`) — `760×420` desktop floating spatial graph with curved stage-space `<Connector>` wires, dedicated `358×344` compact mobile layout.
3. `WorkflowBand` (`components/landing/workflow-band.tsx`) — full-bleed 6-workflow interactive switcher with `440×264` (`326×224` compact) `<Stage>` mini-graph.
4. `HeroStudioDemo` (`components/landing/hero-studio-demo.tsx`) — interactive 3-mode studio (`Graph & Impact Lens`, `Compare Takes`, `Animatic Theatre`), `1120×524` desktop / `358×356` compact.
5. `McpInboxDemo` (`components/landing/mcp-inbox-demo.tsx`) — `560×356` desktop / `358×320` compact.
6. `ReviewDemo` (`components/landing/review-demo.tsx`) — `540×344` desktop / `358×316` compact.

## Findings Resolved During Rehearsal
- Replaced `Sparkles` icon in `IterateStageCard` with `ShieldCheck` (adhering to `stageshow` craft guidelines).
- Fixed hero top-left floating frame tag clipping (`01 · Night Platform` aligned right on `.flora-frame--tl`).
- Fixed `half-pixel glyph` on `13px` Lucide icons inside `24×24` icon boxes (`12px` even inside even).
- Added `will-change: transform` to animated `.fbt-menu`, `.fbt-spawn`, `.fbt-iter__score`, `.fbt-iter__pin`, and `.fbt-cut__head`.
- Wrapped `<States>` inside `<span className="fbt-cut__tc">` so `.ss-states` preserves `display: inline-grid` and timecode pills stay tight.
- Fixed `cutScript` loop seam by resetting `shot: 0` at loop end.
- Replaced jumping badge/button widths in `IterateStageCard` with fixed-width `84px` `<States>` crossfade pills.
- Built a non-overlapping horizontal compact header strip for `OneCanvasSection` at `390px` (eliminated label touching and card overlap).
- Adjusted `WorkflowBand` node padding (`10px` desktop, `8px` compact) and spacing to prevent tight label insets and vertical overlap.
- Adjusted mobile watermark font clamp (`clamp(54px, 16.5vw, 244px)`) so `FRAMEBY` fits cleanly inside `390px`.

## Verification Summary
- `layout.mjs --width 1440 --strict` and `--width 390 --strict`: `no-issues-detected`.
- Note on `film.mjs` `kit override: .ss-avatar`: known Next.js CSS chunk bundling false positive (all kit CSS is merged into `/_next/static/chunks/*.css` rather than `/kit/`). None of the landing stylesheets override `.ss-*` kit part geometry.
- Visually inspected every desktop (`1440×900`) and mobile (`390×844`) section screenshot after fixes.
