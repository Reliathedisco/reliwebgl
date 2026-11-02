import { clamp, lerp, smoothstep } from "./glass";

/* ═══ HOW THE BEE CONDUCTS ITSELF WHEN NOBODY IS SCROLLING ═══════════════
 * Time-based, not scroll-based. Everything here is small state stepped once
 * a frame by the bee, kept out of the component so the component stays a
 * pose, not a personality.
 */

/* ── the idle wander ────────────────────────────────────────────────────
 * Leave it long enough and the bee gets bored: a short flight out of frame
 * and back in from somewhere else, then it lands again where it was. The
 * wait is randomised so it never turns into a metronome, the exit and entry
 * directions are drawn fresh each time, and it will not go while words are
 * arriving. If the visitor starts scrolling mid-flight it hurries home.
 */
export const WANDER = {
  /** seconds of no scrolling before it goes, drawn from this range */
  waitMin: 15,
  waitMax: 25,
  /** the round trip, seconds */
  duration: 10,
  /** how much faster it flies home once the visitor is scrolling again */
  hurry: 2.2,
  /** how far out of frame it goes, in viewport widths from the perch */
  reach: 0.85,
} as const;

export type Wander = {
  /** 0 idle, else progress 0 → 1 through the trip */
  p: number;
  flying: boolean;
  /** seconds of stillness this wait requires */
  wait: number;
  /** leave and return directions, radians in screen space */
  out: number;
  back: number;
  /** what the bee reads: airborne amount, offset (viewport fractions), yaw */
  amt: number;
  dx: number;
  dy: number;
  yaw: number;
};

export function makeWander(): Wander {
  return {
    p: 0,
    flying: false,
    wait: drawWait(),
    out: 0,
    back: 0,
    amt: 0,
    dx: 0,
    dy: 0,
    yaw: 0,
  };
}

function drawWait() {
  return lerp(WANDER.waitMin, WANDER.waitMax, Math.random());
}

/**
 * One frame of the wander.
 * @param idle    seconds since the visitor last scrolled
 * @param mayGo   perched, in the epilogue, words not arriving, not lifted by a cue
 * @param scrolling  the visitor is scrolling right now
 */
export function stepWander(
  w: Wander,
  dt: number,
  idle: number,
  mayGo: boolean,
  scrolling: boolean,
) {
  if (!w.flying) {
    w.amt = 0;
    w.dx = 0;
    w.dy = 0;
    w.yaw = 0;
    if (mayGo && idle > w.wait) {
      w.flying = true;
      w.p = 0;
      // leave one way, come back another — never the same two in a row
      w.out = Math.random() * Math.PI * 2;
      w.back = w.out + Math.PI * (0.6 + Math.random() * 0.8) * (Math.random() < 0.5 ? 1 : -1);
    }
    return w;
  }

  const rate = (scrolling ? WANDER.hurry : 1) / WANDER.duration;
  w.p = Math.min(1, w.p + dt * rate);
  const p = w.p;

  // airborne: a lift at the start, a settle at the end, neither hurried
  w.amt = smoothstep(0, 0.12, p) * (1 - smoothstep(0.86, 1, p));

  // the path: perch → out of frame → (unseen) → back in → perch
  const leave = smoothstep(0.06, 0.42, p);
  const arrive = 1 - smoothstep(0.56, 0.94, p);
  const ox = Math.cos(w.out) * WANDER.reach;
  const oy = Math.sin(w.out) * WANDER.reach * 0.7;
  const bx = Math.cos(w.back) * WANDER.reach;
  const by = Math.sin(w.back) * WANDER.reach * 0.7;
  if (p < 0.5) {
    w.dx = ox * leave;
    w.dy = oy * leave;
  } else {
    w.dx = bx * arrive;
    w.dy = by * arrive;
  }
  // a bee in flight faces its travel, roughly; the sign flips on the way home
  const heading = p < 0.5 ? w.out : w.back + Math.PI;
  w.yaw = Math.sin(heading) * 0.6 * w.amt;

  if (p >= 1) {
    w.flying = false;
    w.wait = drawWait();
    w.amt = 0;
    w.dx = 0;
    w.dy = 0;
    w.yaw = 0;
  }
  return w;
}

/* ── the tickle ─────────────────────────────────────────────────────────
 * Touch the bee and it wobbles: a damped sine on its roll, eight degrees
 * at most, gone in about half a second.
 */
export const TICKLE = {
  degrees: 8,
  hz: 3.4,
  decay: 6.5,
} as const;

/** roll, radians, `s` seconds after the touch */
export function tickleRoll(s: number) {
  if (s < 0 || s > 1.2) return 0;
  return (
    (TICKLE.degrees * Math.PI) / 180 *
    Math.sin(s * TICKLE.hz * Math.PI * 2) *
    Math.exp(-TICKLE.decay * s)
  );
}

/* ── the wing settle ────────────────────────────────────────────────────
 * Every few seconds a perched bee re-seats its wings: a small open, a
 * shiver, fold. A timer, not a loop, so no two are the same distance apart.
 */
export const SETTLE = { min: 4, max: 7, length: 0.7 } as const;

export type Settle = { next: number; s: number };

export function makeSettle(): Settle {
  return { next: lerp(SETTLE.min, SETTLE.max, Math.random()), s: SETTLE.length };
}

/** returns the settle amount this frame, 0 → 1 → 0 */
export function stepSettle(st: Settle, dt: number, perched: boolean) {
  if (!perched) {
    st.s = SETTLE.length;
    return 0;
  }
  st.next -= dt;
  if (st.next <= 0) {
    st.next = lerp(SETTLE.min, SETTLE.max, Math.random());
    st.s = 0;
  }
  if (st.s >= SETTLE.length) return 0;
  st.s += dt;
  const k = clamp(st.s / SETTLE.length);
  return Math.sin(k * Math.PI) * (1 - k * 0.5);
}
