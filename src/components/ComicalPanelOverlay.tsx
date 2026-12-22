import { Bubble, Comical, type BubbleSpec, type TailSpec } from "comicaljs";
import { useEffect, useRef } from "react";
import type { DialogueBubble } from "../types/studio";
import { ComicBubble } from "./ComicBubble";

interface ComicalPanelOverlayProps {
  bubbles: DialogueBubble[];
  theme?: "dark" | "white" | "sepia";
  interactive?: boolean;
  onBubblePointerDown?: (
    bubble: DialogueBubble,
    e: React.PointerEvent<HTMLDivElement>,
  ) => void;
  onBubbleTailPointerDown?: (
    bubble: DialogueBubble,
    e: React.PointerEvent<HTMLButtonElement>,
  ) => void;
}

/**
 * Determines whether a bubble should be rendered by the open-source
 * BloomBooks/comical-js (Paper.js boolean-unioned vector balloon) engine
 * or as a specialized floating overlay (SFX, borderless void narration, RPG status window).
 */
function isComicalManaged(b: DialogueBubble, theme: "dark" | "white" | "sepia"): boolean {
  if (b.kind === "sfx") return false;
  if (b.bubbleStyle === "electronic") return false;
  if (b.kind === "narration") {
    const pk = b.palette && b.palette !== "auto" ? b.palette : theme === "dark" ? "ink" : "parchment";
    if (pk === "ink") return false; // borderless floating void text
  }
  return true;
}

function getBubbleColors(b: DialogueBubble): { fill: string; stroke: string; text: string } {
  const pk = b.palette && b.palette !== "auto" ? b.palette : "";
  const sk = b.bubbleStyle || "classic";

  if (b.kind === "narration") {
    if (pk === "crimson") return { fill: "#1d0c12", stroke: "#fb7185", text: "#ffe4e6" };
    if (pk === "ice") return { fill: "#0a1b2b", stroke: "#38bdf8", text: "#e0f2fe" };
    if (pk === "amber") return { fill: "#0e1116", stroke: "#d4af6a", text: "#faf3e3" };
    return { fill: "#ffffff", stroke: "#111827", text: "#111827" };
  }
  if (b.kind === "thought") {
    if (sk === "dark" || pk === "ink") return { fill: "#0d111a", stroke: "#e2c285", text: "#f8fafc" };
    return { fill: "#ffffff", stroke: "#111827", text: "#0f172a" };
  }
  if (sk === "dark" || pk === "ink") {
    return {
      fill: "#0b0f17",
      stroke: pk === "crimson" ? "#fb7185" : "#e2c285",
      text: "#faf5ea",
    };
  }
  if (sk === "whisper") {
    return { fill: "#ffffff", stroke: "#334155", text: "#334155" };
  }
  if (pk === "crimson") return { fill: "#fff5f5", stroke: "#7f1d1d", text: "#450a0a" };
  if (pk === "ice") return { fill: "#f0f9ff", stroke: "#0c4a6e", text: "#082f49" };
  if (pk === "parchment") return { fill: "#fcf8ee", stroke: "#292524", text: "#1c1917" };
  return { fill: "#ffffff", stroke: "#111827", text: "#0f172a" };
}

function computeDefaultTailTargetPct(b: DialogueBubble): { tx: number; ty: number } {
  const cx = b.xPercent + b.widthPercent / 2;
  const top = b.yPercent;
  const tail = b.tail || "none";
  if (tail === "left") return { tx: Math.max(4, b.xPercent + 4), ty: Math.min(94, top + 24) };
  if (tail === "right") return { tx: Math.min(96, b.xPercent + b.widthPercent - 4), ty: Math.min(94, top + 24) };
  if (tail === "top-left") return { tx: Math.max(4, b.xPercent + 6), ty: Math.max(4, top - 8) };
  if (tail === "top-right") return { tx: Math.min(96, b.xPercent + b.widthPercent - 6), ty: Math.max(4, top - 8) };
  return { tx: Math.max(4, Math.min(96, cx + 2)), ty: Math.min(94, top + 24) };
}

function buildTailSpec(
  el: HTMLElement,
  parentW: number,
  parentH: number,
  bubble: DialogueBubble,
  tail: NonNullable<DialogueBubble["tail"]>,
  isThought: boolean,
): TailSpec | null {
  if (tail === "none") return null;
  const left = el.offsetLeft;
  const top = el.offsetTop;
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const cx = left + w / 2;
  const cy = top + h / 2;
  const reachY = Math.min(48, Math.max(28, h * 0.56));
  const reachX = Math.min(46, Math.max(22, w * 0.28));

  let tipX = cx;
  let tipY = top + h + reachY;
  let midX = cx;
  let midY = top + h + reachY * 0.48;

  if (typeof bubble.tailTargetX === "number" && typeof bubble.tailTargetY === "number") {
    tipX = Math.max(6, Math.min(parentW - 6, (bubble.tailTargetX / 100) * parentW));
    tipY = Math.max(6, Math.min(parentH - 6, (bubble.tailTargetY / 100) * parentH));
    midX = cx + (tipX - cx) * 0.62;
    midY = cy + (tipY - cy) * 0.62;
  } else if (tail === "left") {
    tipX = Math.max(10, left + w * 0.14 - reachX * 0.45);
    tipY = Math.min(parentH - 8, top + h + reachY);
    midX = left + w * 0.28;
    midY = top + h + reachY * 0.42;
  } else if (tail === "right") {
    tipX = Math.min(parentW - 10, left + w * 0.86 + reachX * 0.45);
    tipY = Math.min(parentH - 8, top + h + reachY);
    midX = left + w * 0.72;
    midY = top + h + reachY * 0.42;
  } else if (tail === "top-left") {
    tipX = Math.max(10, left + w * 0.16 - reachX * 0.35);
    tipY = Math.max(8, top - reachY);
    midX = left + w * 0.28;
    midY = top - reachY * 0.42;
  } else if (tail === "top-right") {
    tipX = Math.min(parentW - 10, left + w * 0.84 + reachX * 0.35);
    tipY = Math.max(8, top - reachY);
    midX = left + w * 0.72;
    midY = top - reachY * 0.42;
  } else {
    // center
    tipX = Math.min(parentW - 10, Math.max(10, cx + 6));
    tipY = Math.min(parentH - 8, top + h + reachY * 0.92);
    midX = cx - 4;
    midY = top + h + reachY * 0.46;
  }

  // Keep thought dot tails slightly closer so they don't wander off faces
  if (isThought && typeof bubble.tailTargetX !== "number") {
    tipX = cx + (tipX - cx) * 0.75;
    tipY = cy + (tipY - cy) * 0.82;
    midX = cx + (midX - cx) * 0.65;
    midY = cy + (midY - cy) * 0.68;
  }

  return {
    tipX: Math.round(tipX),
    tipY: Math.round(tipY),
    midpointX: Math.round(midX),
    midpointY: Math.round(midY),
    autoCurve: !isThought,
  };
}

function resolveFontFamily(b: DialogueBubble): string {
  if (b.fontFamily === "serif") return "var(--font-display)";
  if (b.fontFamily === "sfx") return "var(--font-sfx)";
  if (b.kind === "narration") return "var(--font-sans)";
  return "var(--font-comic)";
}

/**
 * Renders comic panel balloons using the open-source GitHub library
 * BloomBooks/comical-js (MIT License, Paper.js boolean-unioned SVG balloons & curved tails).
 */
export function ComicalPanelOverlay({
  bubbles,
  theme = "dark",
  interactive = false,
  onBubblePointerDown,
  onBubbleTailPointerDown,
}: ComicalPanelOverlayProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const comicalBubbles = bubbles.filter((b) => isComicalManaged(b, theme));
  const overlayBubbles = bubbles.filter((b) => !isComicalManaged(b, theme));

  // Serialize bubble signature so we rebuild Comical vector shapes cleanly on any change
  const signature = JSON.stringify(
    comicalBubbles.map((b) => ({
      id: b.id,
      kind: b.kind,
      text: b.text,
      x: b.xPercent,
      y: b.yPercent,
      w: b.widthPercent,
      tail: b.tail,
      tx: b.tailTargetX,
      ty: b.tailTargetY,
      style: b.bubbleStyle,
      pal: b.palette,
      fs: b.fontSize,
      sp: b.showSpeaker ? b.speaker : "",
      rot: b.rotation,
    })),
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container || comicalBubbles.length === 0) return;

    let rafId = 0;
    let timerId = 0;
    let cancelled = false;

    const cleanupComical = () => {
      try {
        if (Comical.activeContainers.has(container)) {
          Comical.activeContainers.delete(container);
        }
      } catch {
        // ignore cleanup errors
      }
      container
        .querySelectorAll("canvas.comical-editing, canvas, svg.comical-generated")
        .forEach((node) => node.remove());
    };

    const renderComical = () => {
      if (cancelled) return;
      const pw = container.offsetWidth;
      const ph = container.offsetHeight;
      if (pw < 40 || ph < 40) return;

      cleanupComical();
      Bubble.defaultBorderWidth = 2.2;

      const bubbleEls = Array.from(
        container.querySelectorAll<HTMLElement>("[data-sifr-bubble-id]"),
      );
      if (bubbleEls.length === 0) return;

      bubbleEls.forEach((el, idx) => {
        const bid = el.getAttribute("data-sifr-bubble-id");
        const b = comicalBubbles.find((item) => item.id === bid);
        if (!b) return;
        const colors = getBubbleColors(b);
        const sk = b.bubbleStyle || "classic";
        const isThought = b.kind === "thought";

        let style: BubbleSpec["style"] = "speech";
        if (b.kind === "narration") {
          style = "caption";
        } else if (isThought) {
          style = "thought";
        } else if (sk === "shout") {
          style = "shout";
        } else if (sk === "dark" && (!b.tail || b.tail === "none")) {
          style = "pointedArcs";
        } else if (sk === "whisper") {
          style = "ellipse";
        }

        const effectiveTail: NonNullable<DialogueBubble["tail"]> =
          b.kind === "narration" || sk === "shout"
            ? "none"
            : b.tail
              ? b.tail
              : isThought
                ? "center"
                : "none";

        const tailSpec = buildTailSpec(el, pw, ph, b, effectiveTail, isThought);
        const spec: BubbleSpec = {
          version: Comical.bubbleVersion || "1.0",
          style,
          tails: tailSpec ? [tailSpec] : [],
          level: idx + 1,
          backgroundColors: [colors.fill],
          outerBorderColor: colors.stroke,
          cornerRadiusX: b.kind === "narration" ? 2 : 12,
          cornerRadiusY: b.kind === "narration" ? 2 : 12,
          shadowOffset: b.kind === "narration" ? 2 : 0,
        };
        el.setAttribute("data-bubble", JSON.stringify(spec).replace(/"/g, "`"));
      });

      try {
        Comical.convertBubbleJsonToCanvas(container);
        // Convert Paper.js canvas to crisp standalone inline SVG after layout settles
        if (!interactive) {
          rafId = window.requestAnimationFrame(() => {
            timerId = window.setTimeout(() => {
              if (cancelled) return;
              try {
                if (Comical.activeContainers.has(container)) {
                  Comical.convertCanvasToSvgImg(container);
                  // Keep SVG non-interactive behind Arabic typography
                  container
                    .querySelectorAll<SVGElement>("svg.comical-generated")
                    .forEach((svg) => {
                      svg.style.position = "absolute";
                      svg.style.inset = "0";
                      svg.style.width = "100%";
                      svg.style.height = "100%";
                      svg.style.pointerEvents = "none";
                      svg.style.zIndex = "1";
                    });
                }
              } catch {
                // Keep canvas visible if SVG export throws
              }
            }, 90);
          });
        } else {
          // Ensure live editor canvas stays behind draggable text bubbles
          container
            .querySelectorAll<HTMLCanvasElement>("canvas")
            .forEach((cv) => {
              cv.style.position = "absolute";
              cv.style.inset = "0";
              cv.style.width = "100%";
              cv.style.height = "100%";
              cv.style.pointerEvents = "none";
              cv.style.zIndex = "1";
            });
        }
      } catch {
        // Fallback silently if Paper.js fails to attach in headless envs
      }
    };

    // Wait a frame for RTL font metrics & container aspect ratio to settle
    rafId = window.requestAnimationFrame(renderComical);

    let lastW = container.offsetWidth;
    const ro = new ResizeObserver(() => {
      const nextW = container.offsetWidth;
      if (Math.abs(nextW - lastW) > 8) {
        lastW = nextW;
        window.clearTimeout(timerId);
        timerId = window.setTimeout(renderComical, 80);
      }
    });
    ro.observe(container);

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
      ro.disconnect();
      cleanupComical();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, theme, interactive]);

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Comical-JS Paper.js Vector Balloons & Seamless Curved Tails */}
      <div
        ref={containerRef}
        className="comical-panel-stage absolute inset-0"
        data-comical-engine="bloombooks-comical-js"
      >
        {comicalBubbles.map((b) => {
          const colors = getBubbleColors(b);
          const fontSizeCls =
            b.fontSize === "lg"
              ? "text-[14px] md:text-[15.5px]"
              : b.fontSize === "sm"
                ? "text-[11px] md:text-[12px]"
                : "text-[12.5px] md:text-[13.5px]";
          const padCls =
            b.bubbleStyle === "shout"
              ? "px-5 py-4"
              : b.kind === "thought"
                ? "px-5 py-3.5"
                : b.kind === "narration"
                  ? "px-3.5 py-2"
                  : "px-4 py-3";
          const rot = typeof b.rotation === "number" ? b.rotation : 0;

          return (
            <div
              key={b.id}
              data-sifr-bubble-id={b.id}
              dir="rtl"
              onPointerDown={(e) => {
                if (interactive && onBubblePointerDown) {
                  onBubblePointerDown(b, e);
                }
              }}
              style={{
                position: "absolute",
                left: `${b.xPercent}%`,
                top: `${b.yPercent}%`,
                width: `${b.widthPercent}%`,
                zIndex: 2,
                color: colors.text,
                fontFamily: resolveFontFamily(b),
                background: "transparent",
                transform: rot !== 0 ? `rotate(${rot}deg)` : undefined,
              }}
              className={`text-center whitespace-pre-line text-balance leading-[1.48] select-none min-w-[78px] ${
                b.bubbleStyle === "shout" ? "font-extrabold" : "font-semibold"
              } ${fontSizeCls} ${padCls} ${
                interactive ? "pointer-events-auto cursor-move touch-none" : "pointer-events-none"
              }`}
            >
              {b.showSpeaker && b.speaker ? (
                <span className="font-bold opacity-75 ml-1">{b.speaker}:</span>
              ) : null}
              {b.text}
            </div>
          );
        })}
      </div>

      {/* Interactive draggable tail-aim dots (Comical-JS custom tail target) */}
      {interactive &&
        onBubbleTailPointerDown &&
        comicalBubbles.map((b) => {
          const sk = b.bubbleStyle || "classic";
          const hasTail =
            b.kind !== "narration" && sk !== "shout" && Boolean(b.tail && b.tail !== "none");
          if (!hasTail) return null;
          const defaults = computeDefaultTailTargetPct(b);
          const tx = typeof b.tailTargetX === "number" ? b.tailTargetX : defaults.tx;
          const ty = typeof b.tailTargetY === "number" ? b.tailTargetY : defaults.ty;
          return (
            <button
              key={`tail-handle-${b.id}`}
              type="button"
              title="اسحب لتوجيه ذيل الفقاعة نحو فم الشخصية"
              aria-label="توجيه ذيل الفقاعة"
              onPointerDown={(e) => {
                e.stopPropagation();
                onBubbleTailPointerDown(b, e);
              }}
              style={{ left: `${tx}%`, top: `${ty}%`, zIndex: 15 }}
              className="absolute -translate-x-1/2 -translate-y-1/2 w-3.5 h-3.5 rounded-full bg-amber-400 border-2 border-slate-950 shadow-md pointer-events-auto cursor-grab active:cursor-grabbing hover:scale-125 transition-transform"
            />
          );
        })}

      {/* Specialized Floating Overlays: SFX, Void Narration, RPG System Windows */}
      {overlayBubbles.map((b) => (
        <ComicBubble
          key={b.id}
          bubble={b}
          theme={theme}
          interactive={interactive}
          onPointerDown={(e) => {
            if (interactive && onBubblePointerDown) {
              onBubblePointerDown(b, e);
            }
          }}
        />
      ))}
    </div>
  );
}
