"use client";

import { useEffect, useRef } from "react";
import { onStageFrame, stage } from "@/lib/stage-store";

/** one heart outline, centred on the origin */
export const HEART_PATH =
  "M12 20.5c-.3 0-.6-.1-.8-.3l-6.6-6.3A5.3 5.3 0 0 1 3 10.1C3 7.3 5.2 5 7.9 5c1.6 0 3.1.8 4.1 2.1A5 5 0 0 1 16.1 5C18.8 5 21 7.3 21 10.1c0 1.4-.6 2.8-1.6 3.8l-6.6 6.3c-.2.2-.5.3-.8.3z";

/**
 * The cursor.
 *
 * The OS arrow is hidden on fine pointers and replaced with a small heart
 * that follows the pointer with the same slight lag the rest of the build
 * has. It is an outline by default; over anything you can press — the one
 * button, the bee — it fills and grows a little. On touch it is not drawn.
 */
export function Mark() {
  const heart = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (matchMedia("(pointer: coarse)").matches) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let overControl = false;
    const onOver = (e: PointerEvent) => {
      const t = e.target as Element | null;
      overControl = !!t?.closest?.("a, button, [role=button]");
    };
    addEventListener("pointerover", onOver, { passive: true });

    let hot = false;
    const stop = onStageFrame(() => {
      const el = heart.current;
      if (!el) return;
      const x = ((stage.px + 1) / 2) * innerWidth;
      const y = ((1 - stage.py) / 2) * innerHeight;
      const wantHot = overControl || stage.beeHover;
      if (wantHot !== hot) {
        hot = wantHot;
        el.classList.toggle("is-hot", hot);
      }
      const s = (hot ? 1.25 : 1) * (stage.pressed ? 0.85 : 1);
      el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) scale(${s})`;
    });

    return () => {
      stop();
      removeEventListener("pointerover", onOver);
    };
  }, []);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-50">
      <div ref={heart} className="heart">
        <svg viewBox="0 0 24 24">
          <path d={HEART_PATH} />
        </svg>
      </div>
    </div>
  );
}
