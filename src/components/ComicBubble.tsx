import { useEffect, useId, useRef, useState } from "react";
import type { DialogueBubble } from "../types/studio";

interface ComicBubbleProps {
  bubble: DialogueBubble;
  theme?: "dark" | "white" | "sepia";
  interactive?: boolean;
  selected?: boolean;
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
}

const SFX_PALETTES: Record<
  string,
  { top: string; bot: string; stroke: string }
> = {
  amber: { top: "#fef08a", bot: "#ea580c", stroke: "#0b0f19" },
  crimson: { top: "#fda4af", bot: "#be123c", stroke: "#140508" },
  ice: { top: "#e0f2fe", bot: "#0284c7", stroke: "#06111e" },
  parchment: { top: "#fef3c7", bot: "#b45309", stroke: "#1c1917" },
  ink: { top: "#f8fafc", bot: "#64748b", stroke: "#020617" },
};

function resolveFontStyle(bubble: DialogueBubble): React.CSSProperties {
  if (bubble.fontFamily === "serif") return { fontFamily: "var(--font-display)" };
  if (bubble.fontFamily === "sfx") return { fontFamily: "var(--font-sfx)" };
  if (bubble.fontFamily === "comic") return { fontFamily: "var(--font-comic)" };
  if (bubble.kind === "sfx") return { fontFamily: "var(--font-sfx)" };
  if (bubble.kind === "narration") return { fontFamily: "var(--font-sans)" };
  return { fontFamily: "var(--font-comic)" };
}

/**
 * Generates ONE seamless continuous SVG path for an authentic Korean manhwa
 * speech balloon (organic Clip Studio Paint superellipse + integrated curved tail).
 * ZERO broken seams, ZERO masked patches, ZERO rectangular chat-app look.
 */
function buildSeamlessOvalBalloonPath(
  w: number,
  h: number,
  pad: number,
  tail: NonNullable<DialogueBubble["tail"]>,
): string {
  const x0 = pad;
  const y0 = pad;
  const x1 = w - pad;
  const y1 = h - pad;
  const cx = w / 2;
  const cy = h / 2;
  const rx = (x1 - x0) / 2;
  const ry = (y1 - y0) / 2;
  // Slightly squarer than a rigid ellipse — matches real Clip Studio Paint manhwa balloons
  const k = 0.62;
  const tl = tail === "top-left";
  const tr = tail === "top-right";
  const bl = tail === "left";
  const br = tail === "right";
  const bc = tail === "center";
  const tailLen = Math.min(20, Math.max(13, h * 0.24));

  // Build clockwise from top-center
  const pts: string[] = [];

  if (tr) {
    const txBase1 = cx + rx * 0.24;
    const txTip = cx + rx * 0.64;
    const txBase2 = cx + rx * 0.56;
    pts.push(`M ${cx.toFixed(1)},${y0.toFixed(1)}`);
    pts.push(`Q ${txBase1.toFixed(1)},${y0.toFixed(1)} ${txBase1.toFixed(1)},${(y0 + 1).toFixed(1)}`);
    pts.push(`Q ${(txBase1 + 6).toFixed(1)},${(y0 - tailLen * 0.55).toFixed(1)} ${txTip.toFixed(1)},${(y0 - tailLen).toFixed(1)}`);
    pts.push(`Q ${(txBase2 + 4).toFixed(1)},${(y0 - tailLen * 0.45).toFixed(1)} ${txBase2.toFixed(1)},${(y0 + ry * 0.1).toFixed(1)}`);
    pts.push(`C ${(x1 - rx * (1 - k) * 0.2).toFixed(1)},${(y0 + ry * 0.22).toFixed(1)} ${x1.toFixed(1)},${(cy - ry * k).toFixed(1)} ${x1.toFixed(1)},${cy.toFixed(1)}`);
  } else {
    pts.push(`M ${cx.toFixed(1)},${y0.toFixed(1)}`);
    pts.push(`C ${(cx + rx * k).toFixed(1)},${y0.toFixed(1)} ${x1.toFixed(1)},${(cy - ry * k).toFixed(1)} ${x1.toFixed(1)},${cy.toFixed(1)}`);
  }

  // Right -> Bottom
  if (br) {
    const txBase1 = cx + rx * 0.56;
    const txTip = cx + rx * 0.66;
    const txBase2 = cx + rx * 0.24;
    pts.push(`C ${x1.toFixed(1)},${(cy + ry * k).toFixed(1)} ${(x1 - rx * (1 - k) * 0.25).toFixed(1)},${(y1 - ry * 0.2).toFixed(1)} ${txBase1.toFixed(1)},${(y1 - ry * 0.08).toFixed(1)}`);
    pts.push(`Q ${(txBase1 + 3).toFixed(1)},${(y1 + tailLen * 0.5).toFixed(1)} ${txTip.toFixed(1)},${(y1 + tailLen).toFixed(1)}`);
    pts.push(`Q ${(txBase2 + 10).toFixed(1)},${(y1 + tailLen * 0.55).toFixed(1)} ${txBase2.toFixed(1)},${(y1 - 0.5).toFixed(1)}`);
    pts.push(`Q ${(cx + rx * 0.12).toFixed(1)},${y1.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)}`);
  } else if (bc) {
    const spread = Math.min(14, rx * 0.16);
    pts.push(`C ${x1.toFixed(1)},${(cy + ry * k).toFixed(1)} ${(cx + rx * k).toFixed(1)},${y1.toFixed(1)} ${(cx + spread).toFixed(1)},${(y1 - 0.5).toFixed(1)}`);
    pts.push(`Q ${(cx + spread * 0.45).toFixed(1)},${(y1 + tailLen * 0.55).toFixed(1)} ${(cx - 1).toFixed(1)},${(y1 + tailLen).toFixed(1)}`);
    pts.push(`Q ${(cx - spread * 0.18).toFixed(1)},${(y1 + tailLen * 0.5).toFixed(1)} ${(cx - spread * 0.85).toFixed(1)},${(y1 - 0.5).toFixed(1)}`);
  } else {
    pts.push(`C ${x1.toFixed(1)},${(cy + ry * k).toFixed(1)} ${(cx + rx * k).toFixed(1)},${y1.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)}`);
  }

  // Bottom -> Left
  if (bl) {
    const txBase1 = cx - rx * 0.24;
    const txTip = cx - rx * 0.66;
    const txBase2 = cx - rx * 0.56;
    pts.push(`Q ${(cx - rx * 0.12).toFixed(1)},${y1.toFixed(1)} ${txBase1.toFixed(1)},${(y1 - 0.5).toFixed(1)}`);
    pts.push(`Q ${(txBase1 - 10).toFixed(1)},${(y1 + tailLen * 0.55).toFixed(1)} ${txTip.toFixed(1)},${(y1 + tailLen).toFixed(1)}`);
    pts.push(`Q ${(txBase2 - 3).toFixed(1)},${(y1 + tailLen * 0.5).toFixed(1)} ${txBase2.toFixed(1)},${(y1 - ry * 0.08).toFixed(1)}`);
    pts.push(`C ${(x0 + rx * (1 - k) * 0.25).toFixed(1)},${(y1 - ry * 0.2).toFixed(1)} ${x0.toFixed(1)},${(cy + ry * k).toFixed(1)} ${x0.toFixed(1)},${cy.toFixed(1)}`);
  } else {
    pts.push(`C ${(cx - rx * k).toFixed(1)},${y1.toFixed(1)} ${x0.toFixed(1)},${(cy + ry * k).toFixed(1)} ${x0.toFixed(1)},${cy.toFixed(1)}`);
  }

  // Left -> Top
  if (tl) {
    const txBase1 = cx - rx * 0.56;
    const txTip = cx - rx * 0.64;
    const txBase2 = cx - rx * 0.24;
    pts.push(`C ${x0.toFixed(1)},${(cy - ry * k).toFixed(1)} ${(x0 + rx * (1 - k) * 0.2).toFixed(1)},${(y0 + ry * 0.22).toFixed(1)} ${txBase1.toFixed(1)},${(y0 + ry * 0.1).toFixed(1)}`);
    pts.push(`Q ${(txBase1 - 4).toFixed(1)},${(y0 - tailLen * 0.45).toFixed(1)} ${txTip.toFixed(1)},${(y0 - tailLen).toFixed(1)}`);
    pts.push(`Q ${(txBase2 - 6).toFixed(1)},${(y0 - tailLen * 0.55).toFixed(1)} ${txBase2.toFixed(1)},${(y0 + 1).toFixed(1)}`);
    pts.push(`Q ${(cx - rx * 0.12).toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y0.toFixed(1)}`);
  } else {
    pts.push(`C ${x0.toFixed(1)},${(cy - ry * k).toFixed(1)} ${(cx - rx * k).toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y0.toFixed(1)}`);
  }

  pts.push("Z");
  return pts.join(" ");
}

/**
 * Generates an authentic sharp irregular Korean manhwa shout/explosion starburst polygon.
 */
function buildShoutBurstPath(w: number, h: number, seedHash: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 - 2;
  const ry = h / 2 - 2;
  const spikes = 18;
  const total = spikes * 2;
  const d: string[] = [];
  for (let i = 0; i < total; i++) {
    const angle = (i / total) * Math.PI * 2 - Math.PI / 2;
    const isOuter = i % 2 === 0;
    const jitter = Math.sin(i * 4.7 + seedHash) * 0.08;
    const factor = isOuter ? 1.0 + jitter * 0.6 : 0.72 + jitter * 0.5;
    const px = cx + Math.cos(angle) * rx * factor;
    const py = cy + Math.sin(angle) * ry * factor;
    d.push(`${i === 0 ? "M" : "L"} ${px.toFixed(1)},${py.toFixed(1)}`);
  }
  d.push("Z");
  return d.join(" ");
}

/**
 * Generates delicate radiating speed-lines around a thought oval
 * (the signature Korean manhwa internal-monologue "flash" balloon).
 */
function buildThoughtFlashRays(w: number, h: number): string[] {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 - 3;
  const ry = h / 2 - 3;
  const rays: string[] = [];
  const count = 48;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const isLong = i % 3 === 0;
    const innerMul = isLong ? 0.8 : 0.88;
    const outerMul = isLong ? 1.04 : 0.99;
    const x1 = cx + Math.cos(angle) * rx * innerMul;
    const y1 = cy + Math.sin(angle) * ry * innerMul;
    const x2 = cx + Math.cos(angle) * rx * outerMul;
    const y2 = cy + Math.sin(angle) * ry * outerMul;
    rays.push(`M ${x1.toFixed(1)},${y1.toFixed(1)} L ${x2.toFixed(1)},${y2.toFixed(1)}`);
  }
  return rays;
}

/**
 * Simple wavy dark-aura speech oval for tense/menacing dialogue in manhwa.
 */
function buildDarkAuraPath(w: number, h: number, seedHash: number): string {
  const cx = w / 2;
  const cy = h / 2;
  const rx = w / 2 - 4;
  const ry = h / 2 - 4;
  const steps = 28;
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2;
    const wave = 0.93 + Math.sin(i * 3.1 + seedHash) * 0.055;
    pts.push({
      x: cx + Math.cos(angle) * rx * wave,
      y: cy + Math.sin(angle) * ry * wave,
    });
  }
  let d = `M ${((pts[steps - 1].x + pts[0].x) / 2).toFixed(1)},${((pts[steps - 1].y + pts[0].y) / 2).toFixed(1)}`;
  for (let i = 0; i < steps; i++) {
    const next = pts[(i + 1) % steps];
    const mx = (pts[i].x + next.x) / 2;
    const my = (pts[i].y + next.y) / 2;
    d += ` Q ${pts[i].x.toFixed(1)},${pts[i].y.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)}`;
  }
  return d + " Z";
}

function useBoxSize<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return { ref, size };
}

function hashId(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) - h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h % 97) * 0.37;
}

export function ComicBubble({
  bubble,
  theme = "dark",
  interactive = false,
  selected = false,
  onPointerDown,
}: ComicBubbleProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const { ref, size } = useBoxSize<HTMLDivElement>();
  const seedHash = hashId(bubble.id);

  const rotation =
    typeof bubble.rotation === "number"
      ? bubble.rotation
      : bubble.kind === "sfx"
        ? -7
        : 0;

  // Authentic bold readable Arabic manhwa lettering
  const sizeClass =
    bubble.fontSize === "lg"
      ? "text-[14px] md:text-[16px]"
      : bubble.fontSize === "sm"
        ? "text-[11px] md:text-[12.5px]"
        : "text-[12.5px] md:text-[14px]";

  const basePosStyle: React.CSSProperties = {
    left: `${bubble.xPercent}%`,
    top: `${bubble.yPercent}%`,
    width: `${bubble.widthPercent}%`,
    transform: rotation !== 0 ? `rotate(${rotation}deg)` : undefined,
  };

  const cursorClass = interactive ? "cursor-move touch-none" : "";
  const selectRing = selected
    ? "ring-2 ring-accent ring-offset-2 ring-offset-transparent rounded-xl"
    : "";
  const fontStyle = resolveFontStyle(bubble);
  const paletteKey = bubble.palette && bubble.palette !== "auto" ? bubble.palette : "";

  /* ── 1. AUTHENTIC DYNAMIC MANHWA SFX ── */
  if (bubble.kind === "sfx") {
    const pal = SFX_PALETTES[paletteKey || "amber"] || SFX_PALETTES.amber;
    const svgFontSize =
      bubble.fontSize === "sm" ? "36px" : bubble.fontSize === "lg" ? "56px" : "46px";
    return (
      <div
        dir="rtl"
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب المؤثر الصوتي لتحريكه بحرية" : undefined}
        className={`absolute select-none ${interactive ? "" : "pointer-events-none"} ${cursorClass} ${selectRing}`}
      >
        <svg
          viewBox="0 0 280 96"
          className="w-full h-auto overflow-visible"
          style={{ filter: "drop-shadow(0px 3px 4px rgba(0,0,0,0.65))" }}
          aria-label={bubble.text}
        >
          <defs>
            <linearGradient id={`sfx-g-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={pal.top} />
              <stop offset="100%" stopColor={pal.bot} />
            </linearGradient>
          </defs>
          <text
            x="140"
            y="64"
            textAnchor="middle"
            direction="rtl"
            fill={`url(#sfx-g-${uid})`}
            stroke={pal.stroke}
            strokeWidth="7.5"
            strokeLinejoin="round"
            paintOrder="stroke fill"
            style={{ ...fontStyle, fontSize: svgFontSize, fontWeight: 700 }}
          >
            {bubble.text}
          </text>
        </svg>
      </div>
    );
  }

  /* ── 2. AUTHENTIC MANHWA NARRATION (Sharp crisp rectangular caption OR borderless void text) ── */
  if (bubble.kind === "narration") {
    const tone = paletteKey || (theme === "dark" ? "ink" : "parchment");
    if (tone === "ink") {
      return (
        <div
          dir="rtl"
          style={{
            ...basePosStyle,
            ...fontStyle,
            textShadow: "0 2px 10px rgba(0,0,0,0.95), 0 0 22px rgba(0,0,0,0.8)",
          }}
          onPointerDown={onPointerDown}
          title={interactive ? "اسحب نص السرد لتحريكه بحرية" : undefined}
          className={`absolute select-none px-2 py-1 text-center text-[#f8f6f0] font-semibold leading-[1.7] whitespace-pre-line text-balance ${sizeClass === "text-[11px] md:text-[12.5px]" ? "text-[12.5px] md:text-[13.5px]" : "text-[13.5px] md:text-[15.5px]"} ${cursorClass} ${selectRing}`}
        >
          {bubble.showSpeaker && bubble.speaker ? (
            <span className="opacity-80 ml-1">{bubble.speaker}:</span>
          ) : null}
          {bubble.text}
        </div>
      );
    }

    const boxStyle: React.CSSProperties =
      tone === "crimson"
        ? { background: "#1b0b10", color: "#ffe4e6", border: "1.8px solid #fb7185" }
        : tone === "ice"
          ? { background: "#091826", color: "#e0f2fe", border: "1.8px solid #38bdf8" }
          : tone === "amber"
            ? { background: "#0e1116", color: "#faf3e3", border: "1.8px solid #d4af6a" }
            : { background: "#ffffff", color: "#111827", border: "1.8px solid #111827" };

    return (
      <div
        dir="rtl"
        style={{ ...basePosStyle, ...fontStyle, ...boxStyle }}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب صندوق السرد لتحريكه بحرية" : undefined}
        className={`absolute select-none px-3.5 py-2 text-center font-semibold leading-[1.55] whitespace-pre-line rounded-[2px] shadow-[0_3px_0_rgba(0,0,0,0.28)] text-balance ${sizeClass} ${cursorClass} ${selectRing}`}
      >
        {bubble.showSpeaker && bubble.speaker ? (
          <span className="opacity-75 ml-1">{bubble.speaker}:</span>
        ) : null}
        {bubble.text}
      </div>
    );
  }

  /* ── 3. AUTHENTIC MANHWA INTERNAL MONOLOGUE (Iconic Radial-Line Flash Oval!) ── */
  if (bubble.kind === "thought") {
    const isDark = bubble.bubbleStyle === "dark" || paletteKey === "ink";
    const fill = isDark ? "#0d111a" : "#ffffff";
    const rayColor = isDark ? "#cbd5e1" : "#111827";
    const textCls = isDark ? "text-slate-100" : "text-[#111827]";
    const rays = size.w > 0 && size.h > 0 ? buildThoughtFlashRays(size.w, size.h) : [];

    return (
      <div
        ref={ref}
        dir="rtl"
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب فقاعة التفكير الداخلي لتحريكها بحرية" : undefined}
        className={`absolute select-none ${cursorClass} ${selectRing}`}
      >
        <div
          className="relative px-6 py-4 flex items-center justify-center"
          style={{ filter: "drop-shadow(0 3px 10px rgba(0,0,0,0.35))" }}
        >
          {size.w > 0 && size.h > 0 ? (
            <svg
              width={size.w}
              height={size.h}
              viewBox={`0 0 ${size.w} ${size.h}`}
              className="absolute inset-0 overflow-visible pointer-events-none"
              aria-hidden="true"
            >
              <ellipse
                cx={size.w / 2}
                cy={size.h / 2}
                rx={Math.max(10, size.w / 2 - 4)}
                ry={Math.max(10, size.h / 2 - 4)}
                fill={fill}
              />
              {rays.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  stroke={rayColor}
                  strokeWidth={i % 3 === 0 ? "1.35" : "0.95"}
                  strokeLinecap="round"
                />
              ))}
            </svg>
          ) : (
            <div
              className="absolute inset-0 rounded-[50%]"
              style={{ background: fill, border: `1.8px solid ${rayColor}` }}
            />
          )}
          <div
            style={fontStyle}
            className={`relative z-10 text-center leading-[1.45] whitespace-pre-line font-medium text-balance ${textCls} ${sizeClass}`}
          >
            {bubble.showSpeaker && bubble.speaker ? (
              <span className="font-bold ml-1 opacity-75">{bubble.speaker}:</span>
            ) : null}
            {bubble.text}
          </div>
        </div>
      </div>
    );
  }

  /* ── 4. AUTHENTIC KOREAN MANHWA SPEECH BALLOONS ── */
  const styleKind = bubble.bubbleStyle || "classic";
  const tail = bubble.tail || "none";

  let fill = "#ffffff";
  let stroke = "#111827";
  let textColor = "#0f172a";

  if (styleKind === "dark" || paletteKey === "ink") {
    fill = "#0a0d14";
    stroke = paletteKey === "crimson" ? "#fb7185" : "#e2c285";
    textColor = "#f8f4ea";
  } else if (styleKind === "electronic") {
    fill = "rgba(7,19,36,0.94)";
    stroke = "#38bdf8";
    textColor = "#e0f2fe";
  } else if (styleKind === "whisper") {
    fill = "#ffffff";
    stroke = "#334155";
    textColor = "#334155";
  } else if (paletteKey === "crimson") {
    fill = "#fff5f5";
    stroke = "#7f1d1d";
    textColor = "#450a0a";
  } else if (paletteKey === "ice") {
    fill = "#f0f9ff";
    stroke = "#0c4a6e";
    textColor = "#082f49";
  } else if (paletteKey === "parchment") {
    fill = "#fcf8ee";
    stroke = "#292524";
    textColor = "#1c1917";
  }

  // 4A. DRAMATIC MANHWA SHOUT STARBURST
  if (styleKind === "shout") {
    const burstPath =
      size.w > 0 && size.h > 0 ? buildShoutBurstPath(size.w, size.h, seedHash) : "";
    return (
      <div
        ref={ref}
        dir="rtl"
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب فقاعة الصرخة لتحريكها بحرية" : undefined}
        className={`absolute select-none ${cursorClass} ${selectRing}`}
      >
        <div
          className="relative px-7 py-5 flex items-center justify-center"
          style={{ filter: "drop-shadow(0 4px 10px rgba(0,0,0,0.42))" }}
        >
          {burstPath && (
            <svg
              width={size.w}
              height={size.h}
              viewBox={`0 0 ${size.w} ${size.h}`}
              className="absolute inset-0 overflow-visible pointer-events-none"
              aria-hidden="true"
            >
              <path
                d={burstPath}
                fill={fill}
                stroke={stroke}
                strokeWidth="2.4"
                strokeLinejoin="miter"
              />
            </svg>
          )}
          <div
            style={{ ...fontStyle, color: textColor }}
            className={`relative z-10 text-center font-extrabold whitespace-pre-line leading-[1.36] text-balance ${sizeClass}`}
          >
            {bubble.showSpeaker && bubble.speaker ? (
              <span className="font-bold ml-1 opacity-80">{bubble.speaker}:</span>
            ) : null}
            {bubble.text}
          </div>
        </div>
      </div>
    );
  }

  // 4B. KOREAN RPG / SYSTEM STATUS WINDOW
  if (styleKind === "electronic") {
    return (
      <div
        dir="rtl"
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب نافذة النظام لتحريكها بحرية" : undefined}
        className={`absolute select-none ${cursorClass} ${selectRing}`}
      >
        <div
          style={{
            background: fill,
            borderColor: stroke,
            color: textColor,
            ...fontStyle,
          }}
          className={`relative border-[1.8px] rounded-[4px] px-4 py-3 text-center font-semibold whitespace-pre-line leading-[1.5] text-balance backdrop-blur-[4px] shadow-[0_0_20px_rgba(56,189,248,0.28),inset_0_0_0_3px_rgba(56,189,248,0.16)] ${sizeClass}`}
        >
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 border-t-2 border-r-2 border-sky-300 pointer-events-none" />
          <span className="absolute -top-0.5 -left-0.5 w-2.5 h-2.5 border-t-2 border-l-2 border-sky-300 pointer-events-none" />
          <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 border-b-2 border-r-2 border-sky-300 pointer-events-none" />
          <span className="absolute -bottom-0.5 -left-0.5 w-2.5 h-2.5 border-b-2 border-l-2 border-sky-300 pointer-events-none" />
          {bubble.showSpeaker && bubble.speaker ? (
            <span className="font-bold ml-1 text-sky-300">[{bubble.speaker}]</span>
          ) : null}
          {bubble.text}
        </div>
      </div>
    );
  }

  // 4C. MENACING DARK AURA BALLOON
  if (styleKind === "dark" && tail === "none") {
    const auraPath =
      size.w > 0 && size.h > 0 ? buildDarkAuraPath(size.w, size.h, seedHash) : "";
    return (
      <div
        ref={ref}
        dir="rtl"
        style={basePosStyle}
        onPointerDown={onPointerDown}
        title={interactive ? "اسحب فقاعة التوتر لتحريكها بحرية" : undefined}
        className={`absolute select-none ${cursorClass} ${selectRing}`}
      >
        <div
          className="relative px-5 py-3.5 flex items-center justify-center"
          style={{ filter: "drop-shadow(0 4px 16px rgba(0,0,0,0.65))" }}
        >
          {auraPath && (
            <svg
              width={size.w}
              height={size.h}
              viewBox={`0 0 ${size.w} ${size.h}`}
              className="absolute inset-0 overflow-visible pointer-events-none"
              aria-hidden="true"
            >
              <path
                d={auraPath}
                fill={fill}
                stroke={stroke}
                strokeWidth="1.9"
                strokeLinejoin="round"
              />
            </svg>
          )}
          <div
            style={{ ...fontStyle, color: textColor }}
            className={`relative z-10 text-center font-bold whitespace-pre-line leading-[1.46] text-balance ${sizeClass}`}
          >
            {bubble.showSpeaker && bubble.speaker ? (
              <span className="font-semibold ml-1 opacity-75">{bubble.speaker}:</span>
            ) : null}
            {bubble.text}
          </div>
        </div>
      </div>
    );
  }

  // 4D. CLASSIC / WHISPER / DARK-WITH-TAIL: TRUE SEAMLESS SINGLE-PATH SVG MANHWA OVAL BALLOON
  const pathD =
    size.w > 0 && size.h > 0
      ? buildSeamlessOvalBalloonPath(size.w, size.h, 2, tail)
      : "";

  return (
    <div
      ref={ref}
      dir="rtl"
      style={basePosStyle}
      onPointerDown={onPointerDown}
      title={interactive ? "اسحب فقاعة الحوار لتحريكها بحرية" : undefined}
      className={`absolute select-none ${cursorClass} ${selectRing}`}
    >
      <div
        className="relative px-5 py-3.5 flex items-center justify-center"
        style={{ filter: "drop-shadow(0 3px 9px rgba(0,0,0,0.34))" }}
      >
        {pathD ? (
          <svg
            width={size.w}
            height={size.h}
            viewBox={`0 0 ${size.w} ${size.h}`}
            className="absolute inset-0 overflow-visible pointer-events-none"
            aria-hidden="true"
          >
            <path
              d={pathD}
              fill={fill}
              stroke={stroke}
              strokeWidth={styleKind === "whisper" ? "1.6" : "2.15"}
              strokeDasharray={styleKind === "whisper" ? "6 4" : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          <div
            className="absolute inset-0 rounded-[50%]"
            style={{
              background: fill,
              border: `${styleKind === "whisper" ? "1.6px dashed" : "2.15px solid"} ${stroke}`,
            }}
          />
        )}
        <div
          style={{ ...fontStyle, color: textColor }}
          className={`relative z-10 text-center font-semibold whitespace-pre-line leading-[1.46] text-balance ${sizeClass}`}
        >
          {bubble.showSpeaker && bubble.speaker ? (
            <span className="font-bold ml-1 opacity-70">{bubble.speaker}:</span>
          ) : null}
          {bubble.text}
        </div>
      </div>
    </div>
  );
}
