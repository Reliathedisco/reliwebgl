/**
 * The return flight, and how a bee is put together.
 *
 * The filmed bee descends out of the bottom-left corner of the plate. This
 * describes what happens next: the rendered one comes back in through that
 * same corner, banks over, drives at the camera until it fills the frame,
 * then brakes, turns, drops its legs and perches on the blossom.
 *
 * The whole return is one parameter. Splitting it into "enter", "approach" and
 * "land" triggers would leave dead zones at the seams where nothing moves;
 * `flight` runs 0 → 1 and every pose is a curve sampled off it.
 */
import { clamp, lerp, smoothstep } from "./glass";

export type Key = readonly [t: number, v: number];

/** Sample a keyframe track with smooth (not linear) interpolation. */
export function track(keys: readonly Key[], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  const last = keys[keys.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t > t1) continue;
    const [t0, v0] = keys[i - 1];
    return lerp(v0, v1, smoothstep(t0, t1, t));
  }
  return last[1];
}

/**
 * Screen-space path. sx/sy are viewport fractions, w is the bee's on-screen
 * length as a fraction of viewport width, z is depth in world units — positive
 * is toward the camera.
 *
 * The head of the path is not these keys: for the first SEAM.span of the
 * flight the render continues the footage's own straight line out from
 * under the window's edge (lib/glass.ts, FILM.bee, seamSeconds), and blends
 * onto these keys as that line runs out. The tail only has to get close:
 * from LAND.from the pose blends onto the perch the blossom carries, and
 * that blend owns the last of it.
 */
export const PATH = {
  sx: [
    [0.0, 0.24],
    [0.14, 0.23],
    [0.3, 0.3],
    [0.46, 0.4],
    [0.6, 0.47],
    [0.72, 0.52],
    [0.84, 0.56],
    [1.0, 0.58],
  ],
  sy: [
    [0.0, 0.97],
    [0.14, 0.98],
    [0.3, 0.84],
    [0.46, 0.64],
    [0.6, 0.5],
    [0.72, 0.45],
    [0.84, 0.44],
    [1.0, 0.47],
  ],
  /** it gets big — the point of the shot is that it comes at you */
  w: [
    [0.0, 0.1],
    [0.14, 0.1],
    [0.3, 0.13],
    [0.46, 0.22],
    [0.6, 0.38],
    [0.72, 0.46],
    [0.84, 0.28],
    [1.0, 0.11],
  ],
  z: [
    [0.0, -1.5],
    [0.14, -1.5],
    [0.3, -1.0],
    [0.46, -0.3],
    [0.6, 0.3],
    [0.72, 0.5],
    [0.84, 0.1],
    [1.0, -0.2],
  ],
} satisfies Record<string, readonly Key[]>;

/**
 * Attitudes, in radians.
 *
 * The model faces +Z with +Y up, and its left flank is +X. A yaw of +π/2 puts
 * its head at screen-right showing its right flank — which is how the plate's
 * bee drops out of the frame: it backs off the blossom, so it is falling
 * left and down while still turned back toward the flower it left. The return
 * starts on that read, then swings round through the camera (yaw ≈ 0) as it
 * drives forward, and keeps turning the same way into the flower it lands on.
 *
 * That makes the whole yaw one continuous turn, which is why there is no key
 * here that reverses it.
 */
export const ATTITUDE = {
  yaw: [
    [0.0, 1.62],
    [0.22, 1.35],
    [0.46, 0.72],
    [0.66, 0.22],
    [0.8, 0.05],
    [0.92, -0.5],
    [1.0, -0.95],
  ],
  pitch: [
    [0.0, -0.34],
    [0.2, -0.12],
    [0.5, 0.06],
    [0.72, 0.02],
    [0.86, 0.3],
    [1.0, 0.52],
  ],
  roll: [
    [0.0, 0.18],
    [0.18, 0.24],
    [0.4, -0.2],
    [0.6, 0.14],
    [0.78, -0.08],
    [1.0, 0.03],
  ],
} satisfies Record<string, readonly Key[]>;

/** The blossom rises into frame under the bee and takes the right of screen. */
export const BLOSSOM = {
  sx: [
    [0.0, 0.72],
    [0.5, 0.68],
    [1.0, 0.66],
  ],
  sy: [
    [0.0, 1.7],
    [0.45, 1.1],
    [0.78, 0.66],
    [1.0, 0.6],
  ],
  w: [
    [0.0, 0.4],
    [0.6, 0.52],
    [1.0, 0.62],
  ],
} satisfies Record<string, readonly Key[]>;

/**
 * The turn on the stem, across the epilogue's lead. A whole number of turns,
 * so the perch — and the bee standing on it — comes back to the landed pose.
 * The axis is the stem's, not the box centre: the stem base sits a little
 * left of centre, as fractions of the blossom's box.
 */
export const SPIN = {
  turns: 1,
  axisX: -0.07,
  axisZ: 0.01,
} as const;

/**
 * ═══ THE PERCH ═══════════════════════════════════════════════════════
 * Where the bee ends up, expressed in the blossom's own space so it rides
 * the flower's sway and can never sink into a petal that moved.
 *
 * The landing is not a position the flight path happens to reach. From
 * LAND.from the flight pose blends onto an empty the blossom carries; by
 * LAND.to the bee is entirely the flower's. Position, rotation and scale
 * blend together on one smoothstep, so nothing pops.
 */
export const PERCH = {
  /** the empty, as fractions of the blossom's box (x, y) and of its front depth (z) */
  x: -0.25,
  y: 0.14,
  z: 0.98,
  /**
   * Bee scale relative to the blossom's. Both models arrive at about the
   * same native size, and a real bee is a third of a flower — this puts it
   * at half a flower, which is the heroic end of honest.
   */
  rel: 0.19,
  /** the petal it stands on, blossom-local; tilted so we read its back and flank */
  normal: [-0.2, 0.3, 0.93] as const,
  /** where the head points once down, blossom-local: into the flower's centre */
  heading: [0.6, 0.7, -0.2] as const,
  /** lift along that normal, in bee lengths, so the feet meet the petal */
  lift: 0.16,
} as const;

export const LAND = { from: 0.76, to: 0.985 } as const;

/** Touchdown blend. Legs reach before contact; wings stop after it. */
export const landOf = (flight: number) => smoothstep(LAND.from, LAND.to, flight);
/** How airborne the bee is — drives wingbeat rate and leg tuck. It is in
 *  full flight from the first frame: it is the filmed bee, mid-descent. */
export const airOf = (flight: number) => 1 - smoothstep(0.8, 0.96, flight);

/* ── wings ───────────────────────────────────────────────────────────
 * A honeybee beats about 230 times a second, which no display can show.
 * Driving the bones at a visible rate and letting the membrane go mostly
 * transparent while it moves reads as the blur a real one leaves; a literal
 * 230Hz would alias into random jitter, and so does anything near the frame
 * rate — 7.5Hz is eight frames a stroke, slow enough to read as a stroke.
 */
export const WING = {
  hz: 7.5,
  /** stroke sweep, peak to peak, about the shoulder */
  amplitude: 1.18,
  /** the tip is always behind the shoulder — this is what makes it look soft */
  lagMid: 0.17,
  lagTip: 0.36,
  /** pronation: the wing twists about its own span as it reverses */
  twist: 0.62,
  /** folded back over the abdomen once perched */
  restStroke: -0.3,
  restTwist: 0.2,
  /** swept back along the body at rest — a perched bee's wings lie flat */
  restSweep: 0.95,
  opacityFlight: 0.22,
  opacityRest: 0.36,
} as const;

/* ── legs ────────────────────────────────────────────────────────────
 * Tucked up under the body in cruise, dropped and spread on the approach,
 * then flexed as they take the bee's weight.
 */
export const LEG = {
  tuck: 0.95,
  reach: -0.22,
  grip: 0.16,
  /** knee follows the hip, a little deeper */
  kneeGain: 1.35,
  /** reaching starts before contact — a bee lands legs-first */
  reachAt: [0.6, 0.86] as const,
} as const;

/* ── antennae ────────────────────────────────────────────────────────
 * Never still. They sweep on their own, lean toward wherever the visitor's
 * pointer is, and probe hard once the bee is standing on the flower.
 */
export const ANTENNA = {
  sweepHz: 0.62,
  sweep: 0.26,
  nodHz: 1.05,
  nod: 0.14,
  pointer: 0.3,
  probeHz: 2.6,
  probe: 0.34,
} as const;

/** The abdomen pumps — this is the bee breathing, and it never stops. */
export const ABDOMEN = {
  hz: 0.78,
  pump: 0.055,
  /** it curls under as the bee banks and again as it reaches to land */
  curl: 0.34,
} as const;

export const HEAD = {
  pointer: 0.2,
  dip: 0.46,
  hz: 0.4,
  idle: 0.05,
} as const;

export { clamp, lerp, smoothstep };
