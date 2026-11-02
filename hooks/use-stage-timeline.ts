"use client";

import { useEffect } from "react";
import { gsap } from "@/lib/gsap";
import { CARD, RUNWAY } from "@/lib/glass";
import { stage } from "@/lib/stage-store";

/**
 * One trigger owns the stage.
 *
 * Scrolling the opening section is the projector: the first stretch runs the
 * plate through to the moment its bee drops out of the bottom-left corner,
 * and the rest is the return — back in through that same corner, out at the
 * camera, down onto the blossom. Keeping it under a single scrubbed trigger
 * means there is no seam between two timelines for the motion to fall into.
 *
 * Everything here is linear. Scrubbed values never take an ease; the shape of
 * the flight lives in the keyframe tracks, not in the scroll mapping. And
 * the scrub is direct — Lenis already smooths the wheel, and a second
 * smoothing on top of it was most of why the page felt slow to the hand.
 */
export function useStageTimeline() {
  useEffect(() => {
    const hero = document.getElementById("window");
    if (!hero) return;

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

    const ctx = gsap.context(() => {
      if (reduced) {
        // A cut, not a fade: the resolved frame, parked. The plate stays
        // full-bleed as the lamp, the bee is on the blossom in front of it.
        stage.filmT = 0;
        stage.cardS = 0;
        stage.flight = 1;
      } else {
        gsap.timeline({
          scrollTrigger: {
            trigger: hero,
            start: "top top",
            end: "bottom bottom",
            scrub: true,
          },
          defaults: { ease: "none" },
        })
          // the plate, start to end
          .fromTo(stage, { filmT: 0 }, { filmT: 1, duration: RUNWAY.film }, 0)
          // full-bleed racks down to the window — the one eased value on
          // the timeline, and the ease is rack and only rack
          .fromTo(
            stage,
            { cardS: 0 },
            { cardS: 1, duration: CARD.end - CARD.start, ease: "rack" },
            CARD.start,
          )
          // the render starts behind the window's edge on the sync frame
          .fromTo(
            stage,
            { flight: 0 },
            { flight: 1, duration: 1 - RUNWAY.returnAt },
            RUNWAY.returnAt,
          );
      }

      // The epilogue: one more scrubbed scalar over one tall section. Every
      // block reads its own share of it; the bee reads the gaps between. It
      // is linear like everything else scrubbed — the shape lives in
      // lib/epilogue, not in the mapping.
      const epilogue = document.getElementById("epilogue");
      if (epilogue) {
        if (reduced) {
          stage.epi = 1;
        } else {
          gsap.fromTo(
            stage,
            { epi: 0 },
            {
              epi: 1,
              ease: "none",
              scrollTrigger: {
                trigger: epilogue,
                start: "top top",
                end: "bottom bottom",
                scrub: true,
              },
            },
          );
        }
      }
    });

    return () => ctx.revert();
  }, []);
}
