"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { gsap, ScrollTrigger } from "@/lib/gsap";

/**
 * One scroll authority. Lenis stops running its own rAF and rides the GSAP
 * ticker instead, so smoothing and every ScrollTrigger resolve on the same
 * frame — two loops would fight and the stage would judder.
 *
 * A short lerp, not a long duration: the wheel should feel attached to the
 * playhead. The old one-second ease, stacked on a scrubbed trigger's own
 * smoothing, was most of why the page felt slow to the hand.
 */
export function SmoothScroll() {
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const lenis = new Lenis({
      autoRaf: false,
      lerp: 0.11,
      smoothWheel: true,
      touchMultiplier: 1.4,
      anchors: true,
    });

    lenis.on("scroll", ScrollTrigger.update);
    const drive = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(drive);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(drive);
      lenis.destroy();
    };
  }, []);

  return null;
}
