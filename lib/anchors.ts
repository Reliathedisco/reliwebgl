import type * as THREE from "three";
import { PERCH } from "./bee";

/**
 * Objects one part of the scene plants for another to find. The blossom
 * places the perch — an empty at the petal the bee lands on — and the bee
 * reads its world transform every frame, so the landing is parented to the
 * flower without React ever passing a ref through the tree.
 */
export const anchors: { perch: THREE.Object3D | null } = { perch: null };

/**
 * The plate's live placement, published by the film plane every frame:
 * where the plane's group sits, its scale, and its size, so a video-frame
 * coordinate can be turned into the viewport fraction the plate is painting
 * it at — full-bleed, mid-rack, or settled as the window.
 */
export const filmMap = {
  ready: false,
  gx: 0,
  gy: 0,
  sc: 1,
  /** plane width, full-frame height, and shown (cropped) height, world units */
  w: 1,
  h: 1,
  hc: 1,
  /** the viewport at the plane's depth */
  vw: 1,
  vh: 1,
  /** video x (0 → 1) to a viewport fraction */
  sx(vx: number) {
    return 0.5 + (this.gx + (vx - 0.5) * this.w * this.sc) / this.vw;
  },
  /** video y (0 → 1, top-anchored) to a viewport fraction */
  sy(vy: number) {
    return 0.5 - (this.gy + (this.hc / 2 - vy * this.h) * this.sc) / this.vh;
  },
  /** frame width / viewport width, as painted */
  get kx() {
    return (this.w * this.sc) / this.vw;
  },
  /** frame height / viewport height, as painted */
  get ky() {
    return (this.h * this.sc) / this.vh;
  },
};

/**
 * The perch, live. Seeded from PERCH and read every frame by both the
 * blossom (where the empty sits) and the bee (how it stands on it), so the
 * landing can be tuned in the browser with `window.__perch` while
 * developing, without a reload between guesses.
 */
export const perchTune = {
  x: PERCH.x,
  y: PERCH.y,
  z: PERCH.z,
  rel: PERCH.rel,
  lift: PERCH.lift,
  normal: [...PERCH.normal] as [number, number, number],
  heading: [...PERCH.heading] as [number, number, number],
};
