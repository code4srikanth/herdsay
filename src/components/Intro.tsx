"use client";
// The 4-second opening: the wordmark appears, and each letter — left to right — turns into
// voice bars ("Herd" white, "say" brown). The bars flatten into a line and the site opens
// underneath. Silent. Once per browser session; a click skips it.
import { useEffect, useRef, useState } from "react";
import { BRAND_BROWN, BRAND_WHITE } from "./brand";

const TOTAL = 4000;
const SIZE = 96; // wordmark font size, px
const WORD = "Herdsay";
const PER_LETTER = 4; // bars each letter becomes
const colourOf = (li: number) => (li < 4 ? BRAND_WHITE : BRAND_BROWN); // Herd · say

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x: number) => 1 - Math.pow(1 - clamp(x), 3);

/** `always`: play even if already seen (the /intro page). `then`: where to go afterwards. */
export function Intro({ always = false, then }: { always?: boolean; then?: string } = {}) {
  // "wait" covers the page for the first paint, so the site never flashes before the intro
  const [stage, setStage] = useState<"wait" | "play" | "off">("wait");
  const root = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLDivElement>(null);
  const letters = useRef<(HTMLSpanElement | null)[]>([]);
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const line = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const skip = (!always && sessionStorage.getItem("hs_intro")) || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    sessionStorage.setItem("hs_intro", "1");
    setStage(skip ? "off" : "play");
  }, [always]);

  useEffect(() => {
    if (stage !== "play") return;
    let raf = 0;
    const t0 = performance.now();
    const n = WORD.length * PER_LETTER;
    const seeds = Array.from({ length: n }, (_, i) => 0.5 + 0.5 * Math.abs(Math.sin(i * 12.9898)));
    const finish = () => (then ? window.location.replace(then) : setStage("off"));

    const frame = () => {
      const t = performance.now() - t0;
      // a speech-like rise and fall
      const loud = t > 500 && t < 3000 ? clamp(0.5 + 0.35 * Math.sin(t / 90) * Math.sin(t / 37)) : 0;

      // 0–500 the word arrives · 1000–2200 letters turn into bars, left to right
      // · until 3000 the voice · 3000–3500 flatten to a line · 3500–4000 the site opens
      const arrive = ease(t / 500);
      const flatten = ease((t - 3000) / 500);
      const open = ease((t - 3500) / 500);
      if (word.current) word.current.style.opacity = String(arrive);

      for (let li = 0; li < WORD.length; li++) {
        const turn = ease((t - 1000 - li * 170) / 420); // this letter's moment
        const el = letters.current[li];
        if (el) {
          el.style.opacity = String(1 - turn);
          el.style.transform = `scaleY(${1 - 0.7 * turn})`;
          el.style.filter = `blur(${turn * 4}px)`;
        }
        for (let b = 0; b < PER_LETTER; b++) {
          const i = li * PER_LETTER + b;
          const bar = bars.current[i];
          if (!bar) continue;
          const wobble = 0.55 + 0.45 * Math.sin(t / (60 + (i % 5) * 14) + i * 1.7);
          const bell = 0.45 + 0.55 * Math.sin(((i + 0.5) / n) * Math.PI); // a voice print: fuller in the middle
          const h = turn * (1 - flatten) * SIZE * 1.15 * bell * seeds[i] * (0.3 + 0.7 * loud * wobble);
          bar.style.height = `${Math.max(3, h)}px`;
          bar.style.opacity = String(turn);
        }
      }
      if (line.current) {
        line.current.style.opacity = String(flatten * (1 - open));
        line.current.style.transform = `scaleX(${0.85 + 0.15 * flatten + 3 * open})`;
      }
      if (root.current) root.current.style.opacity = String(1 - open);
      if (t < TOTAL) raf = requestAnimationFrame(frame);
      else finish();
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [stage, then]);

  if (stage === "off") return null;
  if (stage === "wait") return <div className="fixed inset-0 z-[100] bg-[#07090C]" />;
  return (
    <div
      ref={root}
      onClick={() => (then ? window.location.replace(then) : setStage("off"))}
      className="fixed inset-0 z-[100] flex cursor-pointer items-center justify-center bg-[#07090C]"
      role="presentation"
    >
      <div ref={word} aria-label="Herdsay" className="relative flex items-center opacity-0" style={{ height: SIZE * 1.4 }}>
        {WORD.split("").map((ch, li) => (
          <span key={li} className="relative inline-flex items-center justify-center">
            <span
              ref={(el) => {
                letters.current[li] = el;
              }}
              className="inline-block select-none font-black leading-none tracking-tight"
              style={{ fontSize: SIZE, color: colourOf(li) }}
            >
              {ch}
            </span>
            {/* the bars this letter becomes */}
            <span aria-hidden className="absolute inset-0 flex items-center justify-center gap-[4px]">
              {Array.from({ length: PER_LETTER }).map((_, b) => {
                const i = li * PER_LETTER + b;
                return (
                  <span
                    key={b}
                    ref={(el) => {
                      bars.current[i] = el;
                    }}
                    className="w-[7px] rounded-full opacity-0"
                    style={{ height: 3, background: colourOf(li) }}
                  />
                );
              })}
            </span>
          </span>
        ))}
        <div ref={line} aria-hidden className="absolute left-0 right-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full opacity-0" style={{ background: `linear-gradient(90deg, ${BRAND_WHITE} 55%, ${BRAND_BROWN} 55%)` }} />
      </div>
    </div>
  );
}
