"use client";

import { useEffect, useRef, useState } from "react";
import { GLASS_SLOTS, useGlassType } from "@/hooks/use-glass-type";

/** noise stays whole; only its share of the bend changes per frame */
const ALPHA_ONE = "1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0 1";

/**
 * The type under the glass.
 *
 * The words live in the DOM above the canvas, so the membrane's refraction
 * cannot reach them. This gives them the same pointer instead: a lens-shaped
 * displacement (hooks/use-glass-type) that swells the letters under the
 * cursor, wobbles with its speed and rings outward on a press.
 *
 * Each filter: a neutral field, the lens placed at the pointer over it, a
 * little noise let through only where the lens is, the two summed, and the
 * type displaced by the result. sRGB throughout — in linear light the
 * neutral 0.5 is not neutral and the whole line would drift.
 *
 * Fine pointers only, never under reduced motion: touch has no hover to
 * follow, and the membrane itself is off in both cases.
 */
export function GlassType() {
  const svg = useRef<SVGSVGElement>(null);
  const [on, setOn] = useState(false);

  useEffect(() => {
    const fine = matchMedia("(pointer: fine)");
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setOn(fine.matches && !still.matches);
    read();
    fine.addEventListener("change", read);
    still.addEventListener("change", read);
    return () => {
      fine.removeEventListener("change", read);
      still.removeEventListener("change", read);
    };
  }, []);

  useGlassType(svg, on);

  if (!on) return null;

  return (
    <svg ref={svg} aria-hidden width="0" height="0" className="pointer-events-none absolute">
      <defs>
        {Array.from({ length: GLASS_SLOTS }, (_, i) => (
          <filter
            key={i}
            id={`glass-type-${i}`}
            filterUnits="userSpaceOnUse"
            primitiveUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feFlood floodColor="rgb(128,128,128)" result="level" />
            <feImage preserveAspectRatio="none" result="lens" />
            <feMerge result="bend">
              <feMergeNode in="level" />
              <feMergeNode in="lens" />
            </feMerge>
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.014"
              numOctaves={2}
              seed={i + 3}
              result="noise"
            />
            <feColorMatrix in="noise" type="matrix" values={ALPHA_ONE} result="grain" />
            <feComposite in="grain" in2="lens" operator="in" result="wake" />
            <feMerge result="ripple">
              <feMergeNode in="level" />
              <feMergeNode in="wake" />
            </feMerge>
            <feComposite
              in="bend"
              in2="ripple"
              operator="arithmetic"
              k1={0}
              k2={1}
              k3={0.25}
              k4={-0.125}
              result="field"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="field"
              scale={0}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        ))}
      </defs>
    </svg>
  );
}
