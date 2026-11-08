"use client";

import { useEffect, useRef, useState } from "react";
import { useProgress } from "@react-three/drei";
import { gsap } from "@/lib/gsap";
import { onStageFrame, stage } from "@/lib/stage-store";
import { Fireflies } from "@/components/ui/fireflies";

/**
 * The one place in this build allowed to count, because it is the one place
 * where something is genuinely being waited for. It reports the loaders and
 * the clip together — the count only reaches the end once the film is in RAM,
 * so the first scroll is never a stutter — and it dismisses on a timeout
 * whether or not either ever reports done. A loading screen must never be
 * able to trap the visitor. The wait itself is the firefly field.
 */
export function Preloader() {
  const { progress, active } = useProgress();
  const [film, setFilm] = useState(0);
  const [warm, setWarm] = useState(false);
  const [gone, setGone] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const shown = useRef(performance.now());

  // the clip's buffered fraction, read off the stage a few times a second
  useEffect(() => {
    let last = -1;
    return onStageFrame(() => {
      const pct = stage.filmReady ? 1 : stage.filmPct;
      const q = Math.round(pct * 20) / 20;
      if (q !== last) {
        last = q;
        setFilm(q);
      }
      if (stage.sceneWarm) setWarm(true);
    });
  }, []);

  const total = Math.round(progress * 0.55 + film * 100 * 0.45);

  useEffect(() => {
    const dismiss = () => {
      if (gone) return;
      setGone(true);
      if (!shell.current) return;
      gsap.to(shell.current, {
        yPercent: -100,
        duration: 0.9,
        ease: "press",
        onComplete: () => shell.current?.remove(),
      });
    };

    // warm: the scene's first, expensive frames have already been drawn
    const ready = !active && progress >= 100 && film >= 1 && warm;
    const held = performance.now() - shown.current;
    let timer: number;

    if (ready) {
      timer = window.setTimeout(dismiss, Math.max(0, 620 - held));
    } else {
      // the hard ceiling: it leaves regardless
      timer = window.setTimeout(dismiss, 6500);
    }
    return () => clearTimeout(timer);
  }, [active, progress, film, warm, gone]);

  return (
    <div
      ref={shell}
      className="fixed inset-0 z-[70] bg-[var(--color-ground)]"
      role="status"
      aria-live="polite"
    >
      <Fireflies />
      <div className="relative z-10 flex h-full flex-col justify-end px-6 pb-10 md:px-10">
        <p className="display text-[clamp(3rem,13vw,12rem)] leading-[0.84]">
          reli studio
        </p>
        <div className="mt-6 flex items-baseline justify-between gap-6">
          <span className="meta">Opening the window</span>
          <span className="meta tabular-nums">{total}%</span>
        </div>
      </div>
    </div>
  );
}
