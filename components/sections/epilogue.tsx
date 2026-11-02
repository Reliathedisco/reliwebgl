"use client";

import { useEffect, useRef, useState } from "react";
import {
  BLOCKS,
  EPI,
  READ_AT,
  SPAN,
  blockSpace,
  scatter,
  stepFor,
  tokens,
  wordState,
} from "@/lib/epilogue";
import { onStageFrame, stage } from "@/lib/stage-store";
import { pickWord } from "@/lib/mix";
import { Mixed } from "@/components/type/mixed";

/**
 * A line's units with their built ink. The writing is long, so the mix is a
 * voice in it rather than in every word: one word per line takes an italic
 * letter or two, and the stutter word is already wholly italic.
 */
function built(line: string, b: number, l: number) {
  const units = tokens(line);
  const pick = pickWord(units.map((t) => (t.stutter ? "" : t.text)), b * 7 + l);
  return units.map((t, k) => ({
    ...t,
    ink: k === pick ? <Mixed text={t.text} seed={b * 97 + l * 13 + k} rate={8} /> : t.text,
  }));
}

/**
 * The writing, on top of the scene, word by word.
 *
 * This section is scroll length and nothing else: one fixed layer holds
 * every block, and each block is painted from the one scrubbed scalar the
 * timeline writes. There are no triggers here. A word's opacity is a
 * function of where the scroll is, so scrolling back un-reads it, and a
 * word half-arrived stays half-arrived if the visitor stops.
 *
 * Arrival: each word lands in its reading position from a few pixels off,
 * with a quick blur-and-opacity pop. One word per block ghosts once before it
 * settles. Exit: opacity down, blur up, nothing else — quicker and softer
 * than the arrival, so it reads as the moment passing rather than a toggle.
 *
 * Reduced motion gets the same words, stacked, still. Touch gets the same
 * scrub over a longer runway and without the blur, which it cannot afford.
 */
export function Epilogue() {
  const layer = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    setStill(matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  useEffect(() => {
    if (still) return;
    const root = layer.current;
    if (!root) return;

    const blur = !matchMedia("(pointer: coarse)").matches;

    // gather once; the DOM never changes after mount
    const blocks = Array.from(root.querySelectorAll<HTMLElement>(".epi-block")).map(
      (el, b) => {
        const step = stepFor(BLOCKS[b]);
        const words = Array.from(el.querySelectorAll<HTMLElement>(".epi-word")).map(
          (w, i) => ({
            el: w,
            i,
            line: Number(w.dataset.line),
            stutter: w.dataset.stutter === "1",
            ...scatter(b * 131 + i * 7.3),
          }),
        );
        return { el, step, words, shown: true };
      },
    );

    let lastEpi = -1;

    const paint = () => {
      const e = stage.epi;
      if (e === lastEpi) return;
      lastEpi = e;
      const g = blockSpace(e);

      for (let b = 0; b < blocks.length; b++) {
        const block = blocks[b];
        const u = g - b;
        // a block only exists on screen from just before its first word to
        // just after its last has gone
        const live = u > EPI.revealFrom - 0.05 && u < EPI.exitTo + 0.08;
        if (!live) {
          if (block.shown) {
            block.el.style.visibility = "hidden";
            block.shown = false;
          }
          continue;
        }
        if (!block.shown) {
          block.el.style.visibility = "visible";
          block.shown = true;
        }
        for (const w of block.words) {
          const s = wordState(u, w.i, w.line, block.step, w.stutter);
          const off = 1 - s.arrive;
          w.el.style.opacity = s.alpha.toFixed(3);
          w.el.style.transform =
            off > 0.001
              ? `translate3d(${(w.dx * off).toFixed(2)}px, ${(w.dy * off).toFixed(2)}px, 0)`
              : "none";
          if (blur) {
            const px = off * 5 + s.exit * 9;
            w.el.style.filter = px > 0.05 ? `blur(${px.toFixed(2)}px)` : "none";
          }
        }
      }
    };

    paint();
    return onStageFrame(paint);
  }, [still]);

  if (still) {
    // A cut, not a scrub: the same words, stacked, in reading order.
    return (
      <section id="epilogue" className="relative px-6 py-24 md:px-10 md:py-32">
        <span id="read" aria-hidden className="absolute left-0 top-0 h-px w-px" />
        <div className="mx-auto flex max-w-[1100px] flex-col gap-20">
          {BLOCKS.map((block, b) => (
            <div key={block.id} className="epi-copy max-w-[30ch]">
              {block.lines.map((line, l) => (
                <p key={l} className="m-0" style={{ marginLeft: `${block.indents[l] ?? 0}em` }}>
                  {built(line, b, l).map((t, k) => (
                    <span key={k} className={t.stutter ? "epi-stutter" : undefined}>
                      {t.ink}{" "}
                    </span>
                  ))}
                </p>
              ))}
            </div>
          ))}
        </div>
      </section>
    );
  }

  return (
    <section
      id="epilogue"
      className="epilogue relative"
      style={
        {
          "--blocks": SPAN,
          "--block-vh": EPI.blockVh,
          "--block-vh-coarse": EPI.blockVhCoarse,
          "--read-at": READ_AT.toFixed(4),
        } as React.CSSProperties
      }
    >
      {/* where "Skip the opening" lands: the first thought fully assembled */}
      <span id="read" aria-hidden className="absolute left-0 h-px w-px" />

      <div ref={layer} className="pointer-events-none fixed inset-0 z-40">
        {BLOCKS.map((block, b) => {
          let index = 0;
          return (
            <div
              key={block.id}
              className="epi-block epi-copy absolute"
              style={{
                top: `${block.y * 100}%`,
                [block.align === "left" ? "left" : "right"]: `${block.x * 100}%`,
                maxWidth: `${block.width * 100}vw`,
                textAlign: block.align,
                visibility: "hidden",
              }}
            >
              {/* one plain copy for the reader; the built one is decoration */}
              <p className="sr-only">{block.lines.join(" ").replace(/[[\]]/g, "")}</p>
              {block.lines.map((line, l) => (
                <p
                  key={l}
                  aria-hidden
                  data-glass=""
                  className="epi-line m-0"
                  style={{
                    [block.align === "left" ? "marginLeft" : "marginRight"]:
                      `${block.indents[l] ?? 0}em`,
                  }}
                >
                  {built(line, b, l).map((t, k) => {
                    const i = index++;
                    return (
                      <span key={k}>
                        <span
                          className={`epi-word${t.stutter ? " epi-stutter" : ""}`}
                          data-i={i}
                          data-line={l}
                          data-stutter={t.stutter ? "1" : "0"}
                          style={{ opacity: 0 }}
                        >
                          {t.ink}
                        </span>{" "}
                      </span>
                    );
                  })}
                </p>
              ))}
            </div>
          );
        })}
      </div>
    </section>
  );
}
