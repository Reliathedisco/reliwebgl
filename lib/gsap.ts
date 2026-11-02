import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { CustomEase } from "gsap/CustomEase";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger, CustomEase);
}

/** The house eases. Everything directed uses one of these three. */
export const PRESS = "0.2, 0.8, 0.2, 1";
export const OOZE = "0.22, 1, 0.36, 1";
export const JELLY = "0.34, 1.4, 0.64, 1";
/** The handoff's own: the plate racking down to a window, and a settle. */
export const RACK = "0.72, 0, 0.16, 1";
export const SETTLE = "0.16, 1, 0.3, 1";

if (typeof window !== "undefined" && !CustomEase.get("press")) {
  CustomEase.create("press", `M0,0 C${PRESS} 1,1`);
  CustomEase.create("ooze", `M0,0 C${OOZE} 1,1`);
  CustomEase.create("jelly", `M0,0 C${JELLY} 1,1`);
  CustomEase.create("rack", `M0,0 C${RACK} 1,1`);
  CustomEase.create("settle", `M0,0 C${SETTLE} 1,1`);
}

export { gsap, ScrollTrigger };
