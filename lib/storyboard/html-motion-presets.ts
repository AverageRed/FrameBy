export type MotionPresetId = "kinetic-title" | "split-reveal" | "lower-third" | "end-card-cta";
export type MotionDirection = "push-in" | "pan-left" | "pan-right" | "rise";

export type MotionPresetConfig = {
  preset: MotionPresetId;
  headline: string;
  eyebrow: string;
  ctaText: string;
  accentColor: string;
  direction: MotionDirection;
  primaryToken: string;
  secondaryToken: string;
  duration: number;
};

export const MOTION_PRESETS: { id: MotionPresetId; name: string; description: string }[] = [
  { id: "kinetic-title", name: "Kinetic Title Card", description: "Full-bleed still with kinetic eyebrow, bold headline, and animated accent bar." },
  { id: "split-reveal", name: "Split A/B Reveal", description: "Animated diagonal/split wipe comparing Primary and Secondary frames." },
  { id: "lower-third", name: "Lower-Third Caption", description: "Broadcast-ready glass lower-third bar over a live moving backdrop." },
  { id: "end-card-cta", name: "End-Card CTA", description: "Hero frame backdrop with {{REF_1}} logo lockup, headline, and pill CTA button." },
];

const HTML_ESCAPE: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (value: string) => String(value || "").replace(/[&<>"']/g, (c) => HTML_ESCAPE[c] ?? c);
const safeHex = (color: string) => (/^#[0-9a-f]{6}$/i.test(color) ? color : "#b4a2ff");
const safeToken = (tok: string) => (/^\{\{(?:KEYFRAME_\d+|REF_\d+|SHOT_IMAGE)\}\}$/.test(tok) ? tok : "");

const PRESET_MARKER_RE = /<!--\s*frameby-motion-preset:(\{[\s\S]*?\})\s*-->/;

export function parseMotionPresetHtml(html: string): MotionPresetConfig | null {
  const match = PRESET_MARKER_RE.exec(html || "");
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[1]) as Partial<MotionPresetConfig>;
    if (!parsed.preset || !MOTION_PRESETS.some((p) => p.id === parsed.preset)) return null;
    return {
      preset: parsed.preset,
      headline: String(parsed.headline || "Untitled Beat").slice(0, 120),
      eyebrow: String(parsed.eyebrow || "").slice(0, 80),
      ctaText: String(parsed.ctaText || "Learn more").slice(0, 60),
      accentColor: safeHex(String(parsed.accentColor || "#b4a2ff")),
      direction: (["push-in", "pan-left", "pan-right", "rise"].includes(String(parsed.direction))
        ? parsed.direction
        : "push-in") as MotionDirection,
      primaryToken: safeToken(String(parsed.primaryToken || "")),
      secondaryToken: safeToken(String(parsed.secondaryToken || "")),
      duration: Math.max(1, Math.min(30, Number(parsed.duration) || 3)),
    };
  } catch {
    return null;
  }
}

function backdropAnim(direction: MotionDirection): string {
  switch (direction) {
    case "pan-left":
      return "@keyframes bgmove{from{transform:scale(1.08) translate3d(3%,0,0)}to{transform:scale(1.08) translate3d(-3%,0,0)}}";
    case "pan-right":
      return "@keyframes bgmove{from{transform:scale(1.08) translate3d(-3%,0,0)}to{transform:scale(1.08) translate3d(3%,0,0)}}";
    case "rise":
      return "@keyframes bgmove{from{transform:scale(1.08) translate3d(0,3%,0)}to{transform:scale(1.08) translate3d(0,-3%,0)}}";
    default:
      return "@keyframes bgmove{from{transform:scale(1) translate3d(0,0,0)}to{transform:scale(1.12) translate3d(0,-1%,0)}}";
  }
}

export function compileMotionPresetHtml(config: MotionPresetConfig): string {
  const accent = safeHex(config.accentColor);
  const dur = Math.max(1, Math.min(30, Number(config.duration) || 3));
  const primary = safeToken(config.primaryToken);
  const secondary = safeToken(config.secondaryToken);
  const headline = esc(config.headline || "Storyboard Beat");
  const eyebrow = esc(config.eyebrow || "");
  const cta = esc(config.ctaText || "Discover now");
  const metaComment = `<!-- frameby-motion-preset:${JSON.stringify({
    preset: config.preset,
    headline: config.headline,
    eyebrow: config.eyebrow,
    ctaText: config.ctaText,
    accentColor: accent,
    direction: config.direction,
    primaryToken: primary,
    secondaryToken: secondary,
    duration: dur,
  })} -->`;

  const bgLayer = primary
    ? `<img class="bg" src="${primary}" alt="">`
    : `<div class="bg fallback"></div>`;

  if (config.preset === "split-reveal") {
    const rightLayer = secondary
      ? `<img class="bg" src="${secondary}" alt="">`
      : `<div class="bg fallback2"></div>`;
    return `<!doctype html>${metaComment}<style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0d0c14;color:#f6f4ff;font:600 14px/1.3 system-ui,sans-serif}.stage{position:relative;width:100%;height:100%;overflow:hidden}.pane{position:absolute;inset:0}.bg{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;animation:bgmove ${dur}s ease-in-out infinite alternate}.fallback{background:radial-gradient(circle at 30% 30%,${accent}55,#161421 75%)}.fallback2{background:radial-gradient(circle at 75% 65%,#60a5fa55,#10131e 75%)}.pane.top{clip-path:inset(0 50% 0 0);animation:wipe ${dur}s ease-in-out infinite alternate}.divider{position:absolute;top:0;bottom:0;left:50%;width:3px;background:${accent};box-shadow:0 0 18px ${accent};animation:bar ${dur}s ease-in-out infinite alternate}.caption{position:absolute;left:5%;bottom:7%;background:#0c0b13cc;border:1px solid ${accent}88;backdrop-filter:blur(8px);padding:12px 18px;border-radius:10px}.eyebrow{display:block;font-size:11px;letter-spacing:.2em;text-transform:uppercase;color:${accent}}.title{margin:2px 0 0;font-size:clamp(16px,3.2vw,30px)}${backdropAnim(config.direction)}@keyframes wipe{0%{clip-path:inset(0 78% 0 0)}50%{clip-path:inset(0 22% 0 0)}100%{clip-path:inset(0 50% 0 0)}}@keyframes bar{0%{left:22%}50%{left:78%}100%{left:50%}}</style><div class="stage"><div class="pane">${rightLayer}</div><div class="pane top">${bgLayer}</div><div class="divider"></div><div class="caption">${eyebrow ? `<span class="eyebrow">${eyebrow}</span>` : ""}<h1 class="title">${headline}</h1></div></div>`;
  }

  if (config.preset === "lower-third") {
    return `<!doctype html>${metaComment}<style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0d0c14;color:#f6f4ff;font:600 14px/1.3 system-ui,sans-serif}.stage{position:relative;width:100%;height:100%;overflow:hidden}.bg{position:absolute;inset:-4%;width:108%;height:108%;object-fit:cover;animation:bgmove ${dur}s ease-in-out infinite alternate}.fallback{background:radial-gradient(circle at 60% 35%,${accent}55,#141320 75%)}.lt{position:absolute;left:5%;bottom:8%;display:flex;align-items:stretch;gap:12px;background:#0d0c16d8;border:1px solid #ffffff22;border-radius:10px;padding:12px 18px;animation:slide ${dur}s cubic-bezier(.22,.61,.36,1) infinite alternate}.stripe{width:4px;border-radius:4px;background:${accent}}.eyebrow{display:block;font-size:11px;letter-spacing:.18em;text-transform:uppercase;color:${accent}}.title{margin:2px 0 0;font-size:clamp(16px,3.4vw,32px)}${backdropAnim(config.direction)}@keyframes slide{from{opacity:.82;transform:translateX(-12px)}to{opacity:1;transform:translateX(0)}}</style><div class="stage">${bgLayer}<div class="lt"><div class="stripe"></div><div>${eyebrow ? `<span class="eyebrow">${eyebrow}</span>` : ""}<h1 class="title">${headline}</h1></div></div></div>`;
  }

  if (config.preset === "end-card-cta") {
    const logoLayer = secondary
      ? `<img class="logo" src="${secondary}" alt="Brand logo">`
      : `<div class="logo-dot"></div>`;
    return `<!doctype html>${metaComment}<style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0c0b12;color:#f7f5ff;font:600 14px/1.3 system-ui,sans-serif}.stage{position:relative;width:100%;height:100%;overflow:hidden;display:grid;place-items:center}.bg{position:absolute;inset:-5%;width:110%;height:110%;object-fit:cover;filter:brightness(.48) saturate(1.1);animation:bgmove ${dur}s ease-in-out infinite alternate}.fallback{background:radial-gradient(circle at 50% 35%,${accent}44,#0d0c14 75%)}.card{position:relative;z-index:2;text-align:center;display:grid;justify-items:center;gap:12px;padding:24px 32px;max-width:82%;animation:pop ${dur}s cubic-bezier(.22,.61,.36,1) infinite alternate}.logo{max-height:76px;max-width:220px;object-fit:contain;filter:drop-shadow(0 6px 20px #000a)}.logo-dot{width:48px;height:48px;border-radius:14px;background:${accent}}.eyebrow{font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:${accent}}.title{margin:0;font-size:clamp(22px,4.8vw,48px);letter-spacing:-.02em;text-shadow:0 4px 24px #000b}.cta{display:inline-flex;align-items:center;padding:10px 22px;border-radius:999px;background:${accent};color:#120f1e;font-weight:700;font-size:14px;box-shadow:0 10px 30px ${accent}55}${backdropAnim(config.direction)}@keyframes pop{from{opacity:.88;transform:translateY(8px) scale(.98)}to{opacity:1;transform:translateY(0) scale(1)}}</style><div class="stage">${bgLayer}<div class="card">${logoLayer}${eyebrow ? `<span class="eyebrow">${eyebrow}</span>` : ""}<h1 class="title">${headline}</h1><span class="cta">${cta}</span></div></div>`;
  }

  // Default: kinetic-title
  return `<!doctype html>${metaComment}<style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#0e0d15;color:#f5f2ff;font:600 14px/1.3 system-ui,sans-serif}.stage{position:relative;width:100%;height:100%;overflow:hidden}.bg{position:absolute;inset:-6%;width:112%;height:112%;object-fit:cover;animation:bgmove ${dur}s ease-in-out infinite alternate;filter:contrast(1.06) saturate(1.08)}.fallback{background:radial-gradient(circle at 65% 30%,${accent}55,#161421 70%)}.vignette{position:absolute;inset:0;background:linear-gradient(180deg,#0c0b1233 0%,#0c0b1211 55%,#0c0b12dd 100%)}.caption{position:absolute;left:6%;right:6%;bottom:8%;display:grid;gap:6px;animation:rise ${dur}s cubic-bezier(.22,.61,.36,1) infinite alternate}.eyebrow{font-size:clamp(10px,1.6vw,13px);letter-spacing:.22em;text-transform:uppercase;color:${accent}}.title{margin:0;font-size:clamp(18px,4.4vw,44px);letter-spacing:-.02em;text-shadow:0 4px 20px #0009}.bar{height:3px;width:72px;background:${accent};border-radius:3px;animation:sweep ${dur}s ease-in-out infinite}${backdropAnim(config.direction)}@keyframes rise{from{opacity:.86;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}@keyframes sweep{0%{width:24px;opacity:.6}50%{width:110px;opacity:1}100%{width:24px;opacity:.6}}</style><div class="stage">${bgLayer}<div class="vignette"></div><div class="caption">${eyebrow ? `<span class="eyebrow">${eyebrow}</span>` : ""}<h1 class="title">${headline}</h1><div class="bar"></div></div></div>`;
}

/**
 * Browser-side rasterizer for HTML motion / static clips so GIF & Animatic exports include HTML slides cleanly.
 * Uses SVG foreignObject with an animation-delay offset for frame sampling, and falls back to canvas painting if SVG rendering is blocked.
 */
export async function rasterizeHtmlFrame(
  resolvedHtml: string,
  width: number,
  height: number,
  options: { title?: string; progress?: number; fallbackImage?: HTMLImageElement | null } = {},
): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  const progress = Math.max(0, Math.min(1, options.progress ?? 0.5));

  // Inject negative animation-delay so CSS keyframes freeze at the requested progress point
  const preset = parseMotionPresetHtml(resolvedHtml);
  const dur = preset?.duration || 3;
  const delayStyle = `<style>*,*::before,*::after{animation-play-state:paused !important;animation-delay:${(-progress * dur).toFixed(3)}s !important;}</style>`;
  const bodyHtml = resolvedHtml
    .replace(/<!doctype[^>]*>/i, "")
    .replace(/<meta[^>]*>/gi, "");

  const xhtml = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;overflow:hidden;position:relative">${delayStyle}${bodyHtml}</div></foreignObject></svg>`;

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error("timeout")), 1500);
      el.onload = () => { clearTimeout(timer); resolve(el); };
      el.onerror = () => { clearTimeout(timer); reject(new Error("svg error")); };
      el.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(xhtml);
    });
    ctx.drawImage(img, 0, 0, width, height);
    // Verify canvas is not tainted
    ctx.getImageData(0, 0, 1, 1);
    return canvas;
  } catch {
    // Clean deterministic canvas fallback for preset/HTML slides (guarantees untainted RGBA for GIF/WebM)
    const accent = preset?.accentColor || "#b4a2ff";
    const grad = ctx.createLinearGradient(0, 0, width, height);
    grad.addColorStop(0, "#151323");
    grad.addColorStop(1, "#0b0a12");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    if (options.fallbackImage) {
      const scale = 1 + progress * 0.08;
      const dw = width * scale;
      const dh = height * scale;
      ctx.save();
      ctx.globalAlpha = preset?.preset === "end-card-cta" ? 0.45 : 0.85;
      ctx.drawImage(options.fallbackImage, (width - dw) / 2, (height - dh) / 2, dw, dh);
      ctx.restore();
    }
    const vig = ctx.createLinearGradient(0, height * 0.4, 0, height);
    vig.addColorStop(0, "rgba(12,11,18,0)");
    vig.addColorStop(1, "rgba(12,11,18,0.88)");
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);

    const headline = preset?.headline || options.title || "HTML Motion";
    const eyebrow = preset?.eyebrow || "MOTION GRAPHIC";
    ctx.fillStyle = accent;
    ctx.font = `700 ${Math.round(height * 0.032)}px system-ui, sans-serif`;
    ctx.fillText(eyebrow.toUpperCase(), width * 0.06, height * 0.78);
    ctx.fillStyle = "#f7f5ff";
    ctx.font = `700 ${Math.round(height * 0.07)}px system-ui, sans-serif`;
    ctx.fillText(headline.slice(0, 42), width * 0.06, height * 0.88);
    ctx.fillStyle = accent;
    ctx.fillRect(width * 0.06, height * 0.91, width * (0.08 + progress * 0.12), Math.max(3, height * 0.008));
    return canvas;
  }
}
