"use client";

import { useEffect, useRef } from "react";
import { gsap } from "@/lib/gsap";
import { drainHearts } from "@/lib/hearts";
import { onStageFrame } from "@/lib/stage-store";
import { HEART_PATH } from "./mark";

const POOL = 5;

/**
 * The hearts the bee gives back.
 *
 * A pool of five small filled hearts. Each one the scene asks for rises
 * 30–40px from above the bee's head, drifts a little sideways, and fades
 * over about a second. If all five are in the air the ask is dropped — that
 * is the cap, and it is what keeps this a gesture rather than an effect.
 */
export function Hearts() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = root.current;
    if (!host) return;
    const els = Array.from(host.children) as HTMLElement[];
    const busy = new Array<boolean>(els.length).fill(false);

    return onStageFrame(() => {
      const drops = drainHearts();
      for (const d of drops) {
        const i = busy.indexOf(false);
        if (i < 0) return;
        busy[i] = true;
        const el = els[i];
        const rise = 30 + Math.random() * 10;
        const drift = (Math.random() - 0.5) * 18;
        const scale = 0.85 + Math.random() * 0.3;
        gsap.killTweensOf(el);
        gsap.set(el, { x: d.x, y: d.y, xPercent: -50, yPercent: -50, opacity: 0, scale: 0.4 });
        gsap
          .timeline({
            onComplete: () => {
              busy[i] = false;
            },
          })
          .to(el, { opacity: 1, scale, duration: 0.18, ease: "press" }, 0)
          .to(el, { y: d.y - rise, x: d.x + drift, duration: 1.05, ease: "settle" }, 0)
          .to(el, { opacity: 0, duration: 0.55, ease: "power1.in" }, 0.5);
      }
    });
  }, []);

  return (
    <div ref={root} aria-hidden className="pointer-events-none fixed inset-0 z-50">
      {Array.from({ length: POOL }, (_, i) => (
        <div key={i} className="heart-drop">
          <svg viewBox="0 0 24 24">
            <path d={HEART_PATH} />
          </svg>
        </div>
      ))}
    </div>
  );
}
