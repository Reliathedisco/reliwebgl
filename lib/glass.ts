/**
 * Every dial the glass world turns on. Kept at the top of one file on purpose
 * — feel is tuned by reading these together, not by hunting through scenes.
 */

/* ── membrane: a soft body, not a rubber sheet ── */
export const STIFFNESS = 0.055;
export const DAMPING = 0.9;
/** falloff radius of a poke, in world units at the sheet's depth */
export const REACH = 0.62;
/** resting poke depth; multiplied while the pointer is held down */
export const DEPTH = 0.5;
export const PRESS_GAIN = 1.45;
export const SEGMENTS = 44;
export const MEMBRANE_Z = 1.2;

/** Three lagged samples: the press, the wake, the ghost. */
export const TRAIL_LAG = [0.5, 0.18, 0.1] as const;
export const TRAIL_WEIGHT = [1, 0.5, 0.24] as const;

/* ── transmission: water-adjacent, never diamond, never chrome ── */
export const GLASS = {
  samples: 4,
  /**
   * The sheet refracts a render of the scene, and this is that render's
   * size. At 384 the plate behind the glass was a smear — the filmed bee, a
   * few dozen pixels of dark body against sky, vanished into it. The whole
   * opening depends on watching that bee leave, so the buffer has to carry
   * it. 1024 does; the scene it re-renders is light enough now to afford it.
   */
  resolution: 1024,
  resolutionLow: 720,
  transmission: 1,
  thicknessRest: 0.34,
  thicknessPressed: 0.18,
  /**
   * Clear water, not frosted glass. The visitor has to see the film through
   * the sheet — the bee taking off, the corner it leaves by — and the pokes
   * still read because the deformation bends the plate, not because the
   * surface is cloudy.
   */
  roughnessRest: 0.07,
  roughnessPressed: 0.02,
  ior: 1.34,
  chromaticAberration: 0.04,
  anisotropicBlur: 0.1,
  /**
   * The material's own noise warp, nearly off: it bent the window's straight
   * edges into slow waves. What bends the plate now is the height field —
   * the pokes and the faint idle swell — and nothing else.
   */
  distortion: 0.012,
  distortionScale: 0.3,
  temporalDistortion: 0.015,
  color: "#f3f2f8",
  attenuationColor: "#d8d3ea",
  attenuationDistance: 3.2,
  /** what the sheet refracts where the scene is empty: pearl, not the void */
  backdrop: "#171310",
  /**
   * The sheet at its clearest. It never leaves — a translating pane was a
   * visible band crossing the frame — it thins to nothing for the perch and
   * thickens back as the page climbs over the stage.
   */
  clear: {
    thickness: 0.06,
    roughness: 0.012,
    chromaticAberration: 0.025,
    anisotropicBlur: 0.02,
  },
} as const;

/* ── click organism ── */
export const BLOOM_LIFETIME = 900;
export const BLOOM_POOL = 6;
export const BLOOM_SATELLITES = 3;
export const BLOOM_Z = 1.85;

/* ── the film plane, inside the scene so the glass actually refracts it.
      It sits IN FRONT of the depth the bee starts at: the plane is the card
      that hides the render until the bee crosses its bottom edge ── */
export const FILM_Z = -1.0;

/**
 * The plate: "Bee taking flight from a white flower" (Omri Ohana, Artlist),
 * 4608x2160 at 25fps, shipped as 1600x750 h264 with a keyframe every six
 * frames so a seek in either direction is a five-frame decode at most.
 *
 * ═══ THE SYNC FRAME ══════════════════════════════════════════════════
 * The bee lifts off the flower, climbs, then descends toward the
 * bottom-left corner. Tracked per frame by isolating its dark and amber
 * pixels (`_tools/track-bee.mjs`), normalised to the video frame:
 *
 *   4.84 (0.143, 0.715)   4.96 (0.131, 0.825)   5.08 (0.118, 0.941)
 *   4.88 (0.137, 0.753)   5.00 (0.129, 0.866)   5.12 (0.110, 0.978)
 *   4.92 (0.132, 0.788)   5.04 (0.124, 0.902)
 *
 * Fit at the edge: dy/dt ≈ 0.95 frame-heights/s, dx/dt ≈ -0.13
 * frame-widths/s, body length ≈ 0.086 of the frame width.
 *
 * The seam is an occlusion, not a cut. By the time the bee descends, the
 * plate has racked down to a window that shows the top CARD.cropY of the
 * frame, so the window's bottom edge cuts the clip at video y = cropY. The
 * render starts BEHIND the plane at the same place, width, heading and
 * linear speed as the filmed bee, and as the filmed bee runs into the edge
 * the render runs out from under it. Above the edge, the plate's bee; below
 * it, the render. There is never a frame with two.
 */
export const FILM = {
  duration: 5.68,
  aspect: 1600 / 750,
  /** the sync frame: the render starts moving behind the edge here */
  syncAt: 5.04,
  /** the filmed bee at the sync frame, in video-frame units */
  bee: {
    x: 0.1237,
    y: 0.9023,
    /** body length as a fraction of the frame width */
    len: 0.086,
    /** linear velocity, frame-widths and frame-heights per second */
    vx: -0.13,
    vy: 0.95,
  },
  /**
   * The descent is a dozen frames in the source and at a linear scrub it
   * is over in a flick of the wheel. From here the playhead runs slower
   * against scroll. Two linear rates, no ease, fully reversible.
   */
  slowFrom: 4.3,
  /** share of the film's runway spent before slowFrom */
  fastShare: 0.72,
  /** reduced motion parks here: the bee on the flower, wings up */
  parkAt: 0.36,
  /**
   * Full-bleed, the plate is 2.13:1 and the viewport is not, so cover crops
   * the sides. This is the share of the cropped width kept on the left:
   * 0.5 is centred. The whole descent happens inside the window, so the
   * full-bleed crop only has to hold the take-off.
   */
  anchorX: 0.3,
  /** plate kept beyond the window's left edge for the glass to bend into */
  edgeMargin: 0.04,
} as const;

/**
 * ═══ THE WINDOW ══════════════════════════════════════════════════════
 * Full-bleed racks down to a window as the bee climbs, on the `rack` ease
 * and only that ease, about a point a little above centre. The window
 * shows the top `cropY` of the frame, so its bottom edge cuts the clip at
 * the line the filmed bee crosses. Portrait viewports would otherwise show
 * the whole frame and the filmed bee would still be inside the window
 * while the render is already out under it.
 */
export const CARD = {
  /** hero progress: the rack begins and settles */
  start: 0.16,
  end: 0.3,
  /** window width as a fraction of the viewport; wider on a narrow frame */
  width: 0.62,
  widthNarrow: 0.92,
  /** the window's centre, as a fraction of the viewport height */
  y: 0.42,
  /** share of the frame's height the window shows, top-anchored */
  cropY: 0.94,
} as const;

/**
 * ═══ THE SEAM'S OWN DIALS ════════════════════════════════════════════
 * span   — how much of the flight the render spends on the footage's own
 *          straight line before the return path takes it.
 * match  — the first share of that span runs at exactly the footage's
 *          scroll rate (the crossing itself); after it the line
 *          decelerates to a stop with its velocity continuous.
 * cover  — the render is drawn this much larger than the filmed bee, so
 *          its defocus halo is under the render, not around it.
 */
export const SEAM = {
  span: 0.1,
  match: 0.25,
  cover: 1.15,
  /** depth the render starts at: behind the plane */
  z: -1.5,
  /**
   * The tracked centroid is the filmed bee's dark body; the model's pivot is
   * the centre of its box, wings and legs included. These move the pivot so
   * the two centroids coincide, in body lengths — measured by qa/seam.mjs.
   */
  centreX: 0.03,
  centreY: 0.24,
} as const;

/**
 * The opening runway, as fractions of the hero section's scroll.
 *
 *   0 ─── full-bleed ─── 0.16 rack 0.3 ─── window ─── 0.5 (film ends)
 *                                    0.435 ─── render, out of the edge ─── 1
 *
 * The return begins on the sync frame: film u at syncAt → progress.
 */
const syncU =
  FILM.fastShare +
  ((FILM.syncAt - FILM.slowFrom) / (FILM.duration - FILM.slowFrom)) *
    (1 - FILM.fastShare);
export const RUNWAY = {
  film: 0.5,
  returnAt: 0.5 * syncU,
} as const;

/** footage seconds per unit of hero progress on the slow stretch */
export const FILM_RATE =
  (FILM.duration - FILM.slowFrom) / ((1 - FILM.fastShare) * RUNWAY.film);

export const clamp = (v: number, lo = 0, hi = 1) =>
  v < lo ? lo : v > hi ? hi : v;

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/**
 * Film progress (0 → 1 of its runway) to a playhead: linear to slowFrom,
 * then slower to the end of the clip.
 */
export function filmTime(u: number) {
  const x = clamp(u);
  const { slowFrom, duration, fastShare } = FILM;
  return x < fastShare
    ? (x / fastShare) * slowFrom
    : slowFrom + ((x - fastShare) / (1 - fastShare)) * (duration - slowFrom);
}

/**
 * Footage seconds the render has travelled along the filmed bee's line, for
 * a point c (0 → 1) through SEAM.span of the flight. The first SEAM.match
 * of it runs at the footage's own scroll rate, so render and plate cross
 * the edge together; the rest decelerates to a stop with the velocity
 * continuous at the join.
 */
export function seamSeconds(c: number) {
  const a = SEAM.match;
  const tm = FILM_RATE * a * SEAM.span * (1 - RUNWAY.returnAt);
  const x = clamp(c);
  if (x <= a) return tm * (x / a);
  const u = (x - a) / (1 - a);
  const q = (1 - a) / (2 * a);
  return tm * (1 + q * (1 - (1 - u) * (1 - u)));
}

/** Frame-rate independent damping — the Elva recipe, applied everywhere. */
export const damp = (current: number, target: number, lambda: number, dt: number) =>
  lerp(current, target, 1 - Math.exp(-lambda * dt));
