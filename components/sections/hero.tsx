"use client";

import { useEffect, useRef } from "react";
import { gsap, ScrollTrigger } from "@/lib/gsap";
import { Rail } from "@/components/type/rail";

/**
 * The opening. Scrolling this section is the projector: the plate runs to the
 * moment its bee drops out of the bottom-left corner, and the rendered one
 * comes back through the same corner and out at the camera.
 *
 * The title sits in the middle of the window, at the size of the window —
 * the widest line is fitted to the viewport after the face is down. It has
 * to get out of the way when the bee moves: it lifts, on a transform, and
 * comes back if the visitor scrolls up. No fade, nothing irreversible.
 *
 * Under it, the plate is dimmed so cream type reads over white petals; the
 * dim lifts with the title, and the film is the lamp again.
 *
 * No eyebrow: the plate line under the title already says what this is. The
 * one label left is the corner hint, set small and still, and it drops out
 * of the window with the title.
 */
export function Hero() {
  const type = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const hint = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const el = type.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const ctx = gsap.context(() => {
      gsap.to(el, {
        yPercent: -120,
        ease: "none",
        scrollTrigger: {
          trigger: "#window",
          start: "top top",
          end: "16% top",
          scrub: true,
        },
      });
      if (veil.current) {
        gsap.to(veil.current, {
          opacity: 0,
          ease: "none",
          scrollTrigger: {
            trigger: "#window",
            start: "top top",
            end: "12% top",
            scrub: true,
          },
        });
      }
      if (hint.current) {
        gsap.to(hint.current, {
          yPercent: 160,
          ease: "none",
          scrollTrigger: {
            trigger: "#window",
            start: "top top",
            end: "12% top",
            scrub: true,
          },
        });
      }
    });

    ScrollTrigger.refresh();
    return () => ctx.revert();
  }, []);

  return (
    <section id="window" className="relative h-[460vh]">
      <div className="sticky top-0 h-screen overflow-hidden">
        <div
          ref={veil}
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[var(--color-ground)]"
          style={{ opacity: 0.5 }}
        />

        <div
          ref={type}
          className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center md:px-10"
        >
          <Rail
            as="h1"
            lines={["immersive", "web", "experiences"]}
            size="clamp(2.4rem, 11vw, 13rem)"
            align="center"
            fit={0.86}
          />
          <p className="hero-line mt-8 max-w-[46ch] text-center text-[15px] leading-relaxed md:text-[16px]">
            Creative development with WebGL, 3D, and scroll-driven motion.
          </p>
        </div>

        <p
          ref={hint}
          className="meta pointer-events-none absolute bottom-12 left-6 m-0 flex gap-6 md:left-10"
        >
          <span className="fine-only">Press the glass</span>
          <span>Scroll to explore</span>
        </p>
      </div>
    </section>
  );
}
