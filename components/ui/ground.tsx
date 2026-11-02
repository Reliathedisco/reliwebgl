"use client";

import { useEffect, useRef } from "react";
import { onStageFrame, stage } from "@/lib/stage-store";

/**
 * The ground the writing stands on.
 *
 * The stage never switches off — the bee and the blossom stay on screen to the
 * last word, which is the point. But a plate shot in full sun is a hard thing
 * to set a line of type over. This sits between the canvas and the writing
 * and comes up a little once the words start, so the scene is dimmed the way
 * a cinema is dimmed: still the whole picture, just quieter than the caption.
 *
 * Then, as the first block arrives, the house lights come back up on the
 * flower: the veil eases off overall and thins further in a soft pool around
 * the bee, so the pair read bright behind the type while the side the
 * writing sits on stays quiet.
 *
 * Opacity is the one thing that moves every frame, and it is a material
 * property of a veil rather than an entrance animation. The pool only
 * repaints when it actually moves, which after the lead is never.
 */
const VEIL = 0.4;
/** the veil over the rest of the frame once the light is back */
const VEIL_LIT = 0.3;
/** how much of the veil clears at the heart of the pool, at full relight */
const POOL = 0.62;

export function Ground() {
  const el = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let painted = "";
    return onStageFrame(() => {
      const node = el.current;
      if (!node) return;
      const lit = stage.relight;
      node.style.opacity = (stage.handOver * (VEIL + (VEIL_LIT - VEIL) * lit)).toFixed(3);

      let pool = "";
      if (lit > 0.01) {
        // whole percents: the pool is soft enough that the stem's sway
        // under it need not repaint the page
        const x = Math.round(stage.focusX * 100);
        const y = Math.round(stage.focusY * 100);
        const keep = Math.round(100 - POOL * lit * 100);
        pool = `radial-gradient(ellipse 38vmax 44vmax at ${x}% ${y}%, color-mix(in srgb, var(--color-ground) ${keep}%, transparent) 0%, var(--color-ground) 100%)`;
      }
      if (pool === painted) return;
      painted = pool;
      node.style.backgroundImage = pool;
      node.style.backgroundColor = pool ? "transparent" : "";
    });
  }, []);

  return (
    <div
      ref={el}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-30 bg-[var(--color-ground)]"
      style={{ opacity: 0 }}
    />
  );
}
