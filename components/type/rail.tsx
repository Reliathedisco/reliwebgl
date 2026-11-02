"use client";

import { useEffect, useRef } from "react";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { Mixed } from "@/components/type/mixed";

/**
 * The stacked rail, with the italic swap.
 *
 * One phrase per line, each its own block, all aligned to a vertical spine.
 * Lines rise into place behind a mask, one at a time — not a per-word stagger
 * across a paragraph. Scale does the talking.
 *
 * Text wrapped in square brackets is the stunt: it arrives upright with the
 * rest of the line, then settles into the face's italic serif cut a beat
 * later. Write `a season you [cannot] move` and that word is the one that
 * turns over.
 *
 * Swap whole words, not single glyphs: the single glyphs are already there.
 * Every roman run is mixed (lib/mix) — a letter or two per word set in the
 * italic, each carrying the margin its lean needs — so the swap word arrives
 * already hinting at the cut it turns into. Keep the swap at the end of its
 * line: the italic is markedly narrower, and the line visibly draws itself
 * in as the word turns.
 *
 * `fit` makes the headline the layout: the widest line is measured after the
 * face is down and the size set so it spans that fraction of the viewport.
 * Measured from the current size, never through a giant intermediate — a
 * transient overflow makes mobile browsers re-fit the layout viewport.
 */

type RailProps = {
  lines: string[];
  className?: string;
  as?: "h1" | "h2" | "p";
  /** viewport-relative display size — the starting size when `fit` is set */
  size?: string;
  align?: "left" | "right" | "center";
  /** widest line spans this fraction of the viewport width */
  fit?: number;
};

function parse(line: string) {
  // "a [b]it" -> [{text:"a ",swap:false},{text:"b",swap:true},{text:"it"…}]
  const out: { text: string; swap: boolean }[] = [];
  const re = /\[([^\]]+)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ text: line.slice(last, m.index), swap: false });
    out.push({ text: m[1], swap: true });
    last = m.index + m[0].length;
  }
  if (last < line.length) out.push({ text: line.slice(last), swap: false });
  return out;
}

export function Rail({
  lines,
  className = "",
  as: Tag = "h2",
  size = "clamp(2.75rem, 11vw, 11rem)",
  align = "left",
  fit,
}: RailProps) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;

    const inks = el.querySelectorAll<HTMLElement>(".rail-ink");
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    // Measure both cuts once the face is down, so the cell can carry the
    // glyph's advance across the turn instead of leaving a gap in the word.
    const measureSwaps = () => {
      el.querySelectorAll<HTMLElement>(".swap").forEach((s) => {
        const roman = s.querySelector<HTMLElement>(".swap-roman");
        const italic = s.querySelector<HTMLElement>(".swap-italic");
        if (!roman || !italic) return;
        s.style.setProperty("--swap-roman-w", `${roman.scrollWidth}px`);
        s.style.setProperty("--swap-italic-w", `${italic.scrollWidth}px`);
      });
    };

    const tag = el.firstElementChild as HTMLElement | null;
    const fitLines = () => {
      if (!fit || !tag) return;
      const s0 = parseFloat(getComputedStyle(tag).fontSize) || 16;
      let max = 0;
      const range = document.createRange();
      inks.forEach((ink) => {
        range.selectNodeContents(ink);
        max = Math.max(max, range.getBoundingClientRect().width);
      });
      if (max > 0) tag.style.fontSize = `${((s0 * fit * innerWidth) / max).toFixed(2)}px`;
    };

    const settle = () => {
      fitLines();
      fitLines(); // second pass converges integer rounding
      measureSwaps();
    };
    settle();
    document.fonts?.ready.then(settle);
    if (fit) addEventListener("resize", settle);

    if (reduced) {
      gsap.set(inks, { yPercent: 0 });
      el.querySelectorAll(".swap").forEach((s) => s.classList.add("settled"));
      return () => {
        if (fit) removeEventListener("resize", settle);
      };
    }

    gsap.set(inks, { yPercent: 108 });

    const trigger = ScrollTrigger.create({
      trigger: el,
      start: "top 82%",
      once: true,
      onEnter: () => {
        gsap.to(inks, {
          yPercent: 0,
          duration: 1.05,
          ease: "ooze",
          stagger: 0.11,
          onComplete: () => {
            // the swap lands after the line has arrived, never with it
            el.querySelectorAll<HTMLElement>(".rail-line").forEach((line, i) => {
              const swaps = line.querySelectorAll(".swap");
              if (!swaps.length) return;
              window.setTimeout(
                () => swaps.forEach((s) => s.classList.add("settled")),
                160 + i * 90,
              );
            });
          },
        });
      },
    });

    return () => {
      trigger.kill();
      if (fit) removeEventListener("resize", settle);
    };
  }, [lines, fit]);

  return (
    <div ref={host} className={className} style={{ textAlign: align }}>
      <Tag
        className="display m-0"
        style={{ fontSize: size }}
      >
        {lines.map((line, i) => (
          <span className="rail-line" key={i}>
            {/* The built line carries both cuts of the swapped word, so a
                screen reader would say it twice. The plain line is the one
                that gets read; the stacked one is decoration. */}
            <span className="sr-only">{line.replace(/[[\]]/g, "")} </span>
            <span className="rail-ink" aria-hidden="true" data-glass="">
              {parse(line).map((part, k) =>
                part.swap ? (
                  <span className="swap" key={k}>
                    <span className="swap-roman">
                      <Mixed text={part.text} seed={i * 17 + k} min={3} />
                    </span>
                    <span className="swap-italic">{part.text}</span>
                  </span>
                ) : (
                  <span key={k}>
                    <Mixed text={part.text} seed={i * 17 + k} min={3} />
                  </span>
                ),
              )}
            </span>
          </span>
        ))}
      </Tag>
    </div>
  );
}
