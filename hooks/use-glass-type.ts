"use client";

import { useEffect, type RefObject } from "react";
import { clamp, damp, lerp } from "@/lib/glass";
import { lensMap } from "@/lib/lens-map";
import { onStageFrame, stage } from "@/lib/stage-store";

/** filters in the pool: at most this many lines are ever bent at once */
export const GLASS_SLOTS = 4;

type Target = { el: HTMLElement; gate: HTMLElement | null; slot: number };
type Slot = {
  filter: SVGFilterElement;
  lens: SVGFEImageElement;
  mix: SVGFECompositeElement;
  map: SVGFEDisplacementMapElement;
};

/** the shadow and the words' own scatter both live outside the line box */
const BLEED = 40;

/**
 * Bends the display type under the pointer as if it sat beneath the glass.
 *
 * Only lines the lens overlaps get a filter, each its own slot (the lens is
 * placed in that line's coordinates), and only while the pointer is moving
 * or pressed. At rest every filter is removed, so type at rest is plain,
 * sharp and selectable, and the page pays nothing.
 */
export function useGlassType(svg: RefObject<SVGSVGElement | null>, on: boolean) {
  useEffect(() => {
    const root = svg.current;
    if (!on || !root) return;

    const url = lensMap();
    const slots: Slot[] = Array.from(root.querySelectorAll("filter"), (filter) => ({
      filter,
      lens: filter.querySelector("feImage") as SVGFEImageElement,
      mix: filter.querySelector("feComposite[operator=arithmetic]") as SVGFECompositeElement,
      map: filter.querySelector("feDisplacementMap") as SVGFEDisplacementMapElement,
    }));
    slots.forEach((s) => {
      s.lens.setAttribute("href", url);
      s.lens.setAttributeNS("http://www.w3.org/1999/xlink", "xlink:href", url);
    });

    const targets: Target[] = Array.from(
      document.querySelectorAll<HTMLElement>("[data-glass]"),
      (el) => ({ el, gate: el.closest<HTMLElement>(".epi-block"), slot: -1 }),
    );
    const release = (t: Target) => {
      if (t.slot < 0) return;
      t.el.style.filter = "";
      t.slot = -1;
    };

    let energy = 0;
    let pulse = 0;
    let wasPressed = false;
    let lit = false;

    const frame = () => {
      const dt = stage.dt;
      if (stage.pressed && !wasPressed) pulse = 1;
      wasPressed = stage.pressed;
      pulse *= Math.exp(-dt * 1.8);
      const moving = stage.poked ? clamp(stage.pSpeed * 0.9) : 0;
      energy = damp(energy, moving, moving > energy ? 12 : 2.4, dt);
      const amp = Math.max(energy, stage.pressed ? 0.5 : 0, pulse * 1.3);

      if (amp < 0.012) {
        if (lit) targets.forEach(release);
        lit = false;
        return;
      }
      lit = true;

      // the lens matches the sheet's poke; a press rings outward from it
      const base = clamp(innerHeight * 0.26, 120, 300);
      const r = lerp(base, base * (2 - pulse), clamp(pulse * 4));
      const cx = (stage.px + 1) * 0.5 * innerWidth;
      const cy = (1 - stage.py) * 0.5 * innerHeight;
      const scale = (base * 0.16 * amp).toFixed(2);
      const ripple = 0.25 + 0.55 * pulse + 0.2 * energy;

      let next = 0;
      for (const t of targets) {
        if (next >= GLASS_SLOTS || t.gate?.style.visibility === "hidden") {
          release(t);
          continue;
        }
        const b = t.el.getBoundingClientRect();
        const near =
          b.width > 0 && b.right > cx - r && b.left < cx + r && b.bottom > cy - r && b.top < cy + r;
        if (!near) {
          release(t);
          continue;
        }
        const s = slots[next];
        const f = s.filter;
        f.setAttribute("x", String(-BLEED));
        f.setAttribute("y", String(-BLEED));
        f.setAttribute("width", String(Math.ceil(b.width + BLEED * 2)));
        f.setAttribute("height", String(Math.ceil(b.height + BLEED * 2)));
        s.lens.setAttribute("x", (cx - b.left - r).toFixed(1));
        s.lens.setAttribute("y", (cy - b.top - r).toFixed(1));
        s.lens.setAttribute("width", (r * 2).toFixed(1));
        s.lens.setAttribute("height", (r * 2).toFixed(1));
        s.mix.setAttribute("k3", ripple.toFixed(3));
        s.mix.setAttribute("k4", (-0.5 * ripple).toFixed(3));
        s.map.setAttribute("scale", scale);
        if (t.slot !== next) {
          t.el.style.filter = `url(#glass-type-${next})`;
          t.slot = next;
        }
        next++;
      }
    };

    const off = onStageFrame(frame);
    return () => {
      off();
      targets.forEach(release);
    };
  }, [svg, on]);
}
