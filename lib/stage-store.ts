/**
 * One mutable frame of stage state. The engine writes it from a single rAF
 * loop; the R3F scene only ever reads it. Nothing here goes through React
 * state — at 60fps that would re-render the tree every frame.
 */
import { type Cue, cueAt } from "./epilogue";

export type Act = "film" | "return" | "perch" | "epilogue";

export const stage = {
  act: "film" as Act,

  /* ── scrubbed by one ScrollTrigger, written by GSAP ── */
  /** 0 → 1 across the plate's runway; the engine maps it to a playhead */
  filmT: 0,
  /** 0 → 1 the plate racking from full-bleed down to the window (eased) */
  cardS: 0,
  /**
   * One parameter for the whole return: off-frame at 0, back in from the
   * bottom-left corner, out at the camera, down onto the blossom at 1. Kept
   * as a single scalar so there is no seam between triggers to fall into.
   */
  flight: 0,
  /** derived from flight — the touchdown blend the poses read */
  land: 0,
  /**
   * 0 → 1 the room rearranging for the writing once the bee is down: the
   * plate recedes, the blossom shifts right, a veil comes up. It completes
   * in the first gap of the epilogue and then holds — the stage never leaves.
   */
  handOver: 0,
  /** 0 → 1 the blossom's turn on its stem across the lead (SPIN.turns) */
  spin: 0,
  /** 0 → 1 the light coming back onto the flower and the bee for the writing */
  relight: 0,
  /** where the bee stands, as viewport fractions (y down) — the veil clears here */
  focusX: 0.75,
  focusY: 0.6,
  /** 0 → 1 across the whole epilogue; every block reads its share of it */
  epi: 0,
  /** what the epilogue is doing at this scroll, derived from epi each frame */
  cue: cueAt(0) as Cue,

  /* ── the bee, as the page sees it ── */
  /** the pointer is over the bee */
  beeHover: false,
  /** bumped on every pointerdown; the bee reads it to take a tap */
  tapSerial: 0,
  /** seconds since the visitor last scrolled */
  idle: 0,

  /* ── the clip ── */
  /** bumped every time a new frame lands in the decoder */
  frameSerial: 0,
  /** buffered fraction, 0 → 1 */
  filmPct: 0,
  /** the clip is in RAM; reverse seeks are free */
  filmReady: false,
  /** the scene has compiled and drawn a few frames under the preloader */
  sceneWarm: false,

  /* ── the glass ── */
  /** 0 → 1 the membrane thinning to nothing for the perch */
  membraneOut: 0,
  glassIn: 1,

  /* ── the film's own light, sampled from its pixels each frame ── */
  lightR: 0.55,
  lightG: 0.72,
  lightB: 0.8,
  /** overall luminance of the plate, 0 → 1 */
  lightLevel: 0.5,
  /** where the brightest part of the frame sits, in NDC */
  keyX: -0.2,
  keyY: 0.1,

  /* ── pointer ── */
  /** damped, NDC — what the glass and the cursor follow */
  px: 0,
  py: 0,
  /** raw, NDC — this frame's actual pointer, for hit tests */
  rawX: 0,
  rawY: 0,
  pSpeed: 0,
  pressed: false,
  /** the visitor has disturbed the sheet at least once */
  poked: false,

  /* ── environment ── */
  reduced: false,
  coarse: false,
  lowPower: false,
  /** the page has fully covered the stage; the canvas sleeps */
  covered: false,
  /** seconds since the previous frame, clamped */
  dt: 1 / 60,
  t: 0,
};

/** One tick, one broadcast. Overlays read here instead of starting a loop. */
const subscribers = new Set<() => void>();

export function onStageFrame(fn: () => void) {
  subscribers.add(fn);
  return () => {
    subscribers.delete(fn);
  };
}

export function emitStageFrame() {
  for (const fn of subscribers) fn();
}

export type BloomSeed = { id: number; x: number; y: number; born: number };

let seedId = 0;
const seeds: BloomSeed[] = [];

/** A click develops an organism at the pointer. Capped; oldest evicted. */
export function spawnBloom(x: number, y: number, cap = 6) {
  seeds.push({ id: ++seedId, x, y, born: performance.now() });
  if (seeds.length > cap) seeds.shift();
}

export function bloomSeeds() {
  return seeds;
}

export function reapBlooms(lifetimeMs: number) {
  const now = performance.now();
  while (seeds.length && now - seeds[0].born > lifetimeMs) seeds.shift();
}
