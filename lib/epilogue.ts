/**
 * The epilogue: everything after the bee lands.
 *
 * The opening is the idea — filmed bee, rendered bee, a landing on a flower
 * that breathes, under glass. So nothing after it is allowed to become a
 * page. The stage stays; the writing arrives on top of it, word by word,
 * scrubbed by the scroll, like the cards at the end of a film. Slow and
 * patient. Reading speed is scroll speed, and scrolling back un-reads it.
 *
 * Every number the epilogue runs on lives here, so the whole thing can be
 * retuned by reading one file: the copy, where each block sits, how a block's
 * scroll range is divided, and what the bee is doing in the gaps.
 */
import { clamp, lerp, smoothstep } from "./glass";

/* ═══ THE COPY ══════════════════════════════════════════════════════════
 * One block per beat. Lines are clusters, composed like a short poem, never
 * more than about thirty words. A word in [brackets] is the one that
 * stutters on arrival — a single ghost before it settles — and it is set in
 * the face's italic cut, so the eye is told which word the block is about.
 */
export type Block = {
  id: string;
  lines: readonly string[];
  /** the block's anchor, as fractions of the viewport */
  x: number;
  y: number;
  align: "left" | "right";
  /** widest the block may run, as a fraction of the viewport width */
  width: number;
  /** per-line indent, in em — the poem's shape */
  indents: readonly number[];
  /** where the block is, in NDC x, for the bee to turn toward */
  face: number;
};

export const BLOCKS: readonly Block[] = [
  {
    id: "intro",
    lines: [
      "Shirrel Ziv.",
      "Freelance creative developer.",
      "3D, WebGL, [motion].",
      "Three.js, Next.js.",
    ],
    x: 0.08,
    y: 0.3,
    align: "left",
    width: 0.5,
    indents: [0, 1.6, 0.8, 2.4],
    face: -0.6,
  },
  {
    id: "do",
    lines: [
      "I build the front end.",
      "Next.js, React, Tailwind, Three.js, WebGL.",
      "Complex, interactive, [fast].",
    ],
    x: 0.08,
    y: 0.38,
    align: "left",
    width: 0.54,
    indents: [0, 1.4, 0],
    face: -0.5,
  },
  {
    id: "footage",
    lines: [
      "You send footage or 3D assets.",
      "I extract, optimize, and make them interactive in the browser.",
      "That’s what the [bee] is.",
    ],
    x: 0.1,
    y: 0.24,
    align: "left",
    width: 0.6,
    indents: [0, 0.9, 1.8],
    face: -0.55,
  },
  {
    id: "figma",
    lines: [
      "Approved Figma files, built exactly as designed.",
      "GSAP or Framer Motion on top.",
      "Pixel-perfect, and it [moves].",
    ],
    x: 0.08,
    y: 0.44,
    align: "left",
    width: 0.56,
    indents: [0, 0, 1.8],
    face: -0.5,
  },
  {
    id: "studios",
    lines: [
      "White-label.",
      "I work inside your team on Slack or email",
      "with your CD, lead designer, or PM.",
      "Your name on it. Your code to [keep].",
    ],
    x: 0.08,
    y: 0.12,
    align: "right",
    width: 0.54,
    indents: [0, 1.4, 0, 0.7],
    face: 0.55,
  },
  {
    id: "brands",
    lines: ["Full websites, start to finish.", "Concept, footage, 3D, build, [launch]."],
    x: 0.1,
    y: 0.5,
    align: "left",
    width: 0.52,
    indents: [0, 1.4],
    face: -0.5,
  },
  {
    id: "close",
    lines: ["Availability for [Q4] launches.", "Tell me what you’re building."],
    x: 0.08,
    y: 0.4,
    align: "left",
    width: 0.56,
    indents: [0, 0.9],
    face: -0.55,
  },
] as const;

export const BLOCK_COUNT = BLOCKS.length;

/* ═══ THE TIMELINE ══════════════════════════════════════════════════════
 * A lead of one block, then each block owns an equal share of the epilogue's
 * scroll. Within a block's share, as a fraction 0 → 1:
 *
 *   0 ─ gap ─ 0.12 ─ words arrive, one per step ─ ≤0.55 ─ hold ─ 0.78 ─ exit ─ 0.88 ─ gap ─ 1
 *
 * The hold is the dead zone: fully assembled, nothing changing, at least
 * 23% of the range even for the longest block, so a fast scroller still gets
 * a beat with the whole thought in front of them. The gaps either side —
 * 24% of a block, end to start, about 38vh — are where the bee is allowed to
 * move; the scene itself moves only in the lead.
 */
export const EPI = {
  /** scroll length per block, in viewport heights */
  blockVh: 160,
  /** touch gets half again: the same beats, more thumb */
  blockVhCoarse: 240,
  /**
   * The lead: scroll before block 0, in blocks, in which the scene
   * rearranges itself for the writing — the plate recedes, the blossom
   * settles back and to the side, the room dims. A whole block's worth, so
   * it reads as the room changing and not as a cut.
   */
  lead: 1,
  /** first word lands here */
  revealFrom: 0.12,
  /** scroll between one word landing and the next, at most */
  wordStep: 0.04,
  /** the arrival of the last word may not run past revealFrom + this */
  revealSpan: 0.4,
  /** how much scroll one word takes to go from nothing to landed */
  ramp: 0.032,
  /** the exit: faster than the arrival, and softer — no offset, no stutter */
  exitFrom: 0.78,
  exitTo: 0.88,
  /** each line leaves a little after the one above it */
  exitLineLag: 0.014,
} as const;

/** the whole epilogue, in blocks: the lead plus every block */
export const SPAN = BLOCK_COUNT + EPI.lead;

/**
 * Epilogue progress (0 → 1) into block space: negative through the lead,
 * then block index + local progress.
 */
export function blockSpace(e: number) {
  return clamp(e) * SPAN - EPI.lead;
}

/** smoother than smoothstep: zero curvature at both ends, so the start and
 *  the settle are both imperceptible */
const ease5 = (x: number) => x * x * x * (x * (x * 6 - 15) + 10);

/** the room's rearrangement for the writing, 0 → 1 across the lead */
export function handOverAt(e: number) {
  return ease5(clamp((blockSpace(e) + EPI.lead) / (EPI.lead - 0.04)));
}

/**
 * The scene's two other moves, in block space (−1 is the start of the lead,
 * 0 is block 0's first gap). The blossom turns once on its stem across most
 * of the lead, and the light comes back onto it and the bee as the first
 * words arrive — full by block 0's hold, then it stays.
 */
export const SCENE = {
  turnFrom: -0.94,
  turnTo: -0.12,
  relightFrom: -0.3,
  relightTo: 0.5,
} as const;

/** 0 → 1 the blossom's turn on its stem */
export function spinAt(e: number) {
  const g = blockSpace(e);
  return ease5(clamp((g - SCENE.turnFrom) / (SCENE.turnTo - SCENE.turnFrom)));
}

/** 0 → 1 the light coming back onto the flower and the bee */
export function relightAt(e: number) {
  const g = blockSpace(e);
  return ease5(clamp((g - SCENE.relightFrom) / (SCENE.relightTo - SCENE.relightFrom)));
}

export type Token = { text: string; stutter: boolean };

/**
 * A line into the units that arrive one at a time. A bracketed phrase is one
 * unit — a `[two word]` phrase lands together and stutters once — so the block
 * still has exactly one stutter, and it is the phrase the block is about.
 */
export function tokens(line: string): Token[] {
  const out: Token[] = [];
  // a bracketed phrase keeps whatever punctuation follows it — "seam." is
  // one unit, not a word and then a stray full stop
  const re = /\[([^\]]+)\]([^\s[]*)|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[1] !== undefined) out.push({ text: m[1] + (m[2] ?? ""), stutter: true });
    else out.push({ text: m[3], stutter: false });
  }
  return out;
}

/** how many units arrive in this block */
export function wordCount(block: Block) {
  return block.lines.reduce((n, line) => n + tokens(line).length, 0);
}

/** scroll between words for this block, so the last word still lands in time */
export function stepFor(block: Block) {
  const n = wordCount(block);
  return n > 1 ? Math.min(EPI.wordStep, EPI.revealSpan / (n - 1)) : EPI.wordStep;
}

/** local progress at which this block is fully assembled */
export function revealEnd(block: Block) {
  return EPI.revealFrom + (wordCount(block) - 1) * stepFor(block) + EPI.ramp;
}

/**
 * Small, deterministic scatter per word: a few pixels in some direction, so
 * the words land in their reading positions from slightly different places.
 * Hashed, not random, so a reload composes the same page.
 */
export function scatter(seed: number) {
  const a = Math.sin(seed * 12.9898) * 43758.5453;
  const b = Math.sin(seed * 78.233) * 12345.6789;
  const fx = a - Math.floor(a);
  const fy = b - Math.floor(b);
  return { dx: (fx * 2 - 1) * 7, dy: (fy * 2 - 1) * 7 };
}

/**
 * One word's state at local progress u. `arrive` is the smoothed arrival
 * (drives offset and blur), `alpha` the opacity including the stutter
 * word's ghost, `exit` the leaving.
 */
export function wordState(
  u: number,
  index: number,
  line: number,
  step: number,
  stutter: boolean,
) {
  const at = EPI.revealFrom + index * step;
  const raw = clamp((u - at) / EPI.ramp);
  const arrive = raw * raw * (3 - 2 * raw);

  let alpha = arrive;
  if (stutter && raw < 1) {
    // a single ghost: it shows faintly, drops out, then comes in for real
    if (raw < 0.3) alpha = (raw / 0.3) * 0.28;
    else if (raw < 0.44) alpha = lerp(0.28, 0.05, (raw - 0.3) / 0.14);
    else alpha = smoothstep(0.44, 1, raw);
  }

  const exit = smoothstep(
    EPI.exitFrom + line * EPI.exitLineLag,
    EPI.exitTo + line * EPI.exitLineLag,
    u,
  );

  return { arrive, alpha: alpha * (1 - exit), exit };
}

/* ═══ THE BEE'S CUES ════════════════════════════════════════════════════
 * Three layers, so the bee never reads as a loop:
 *   1. idle — always on, small (bee.tsx: antennae, abdomen, a wing settle)
 *   2. scrubbed — turns to face the next block, walks a few steps between
 *      blocks, lifts off for "studios" and comes back down for "close"
 *   3. wander — time-based, when the visitor has stopped (lib/wander.ts)
 * Rule: nothing big while words are arriving. Big moves live in the gaps.
 */
export const CUE = {
  /** blocks the bee spends in the air, inclusive */
  airFrom: 4,
  airTo: 5,
  /**
   * Where it hovers during each airborne block, as viewport-fraction offsets
   * from the perch (y up) — always clear of that block's text: "studios" is
   * set right and high, so the bee drops left; "brands" is set left and low,
   * so it rises right.
   */
  hover: {
    4: { x: -0.22, y: -0.12 },
    5: { x: 0.1, y: 0.24 },
  } as Record<number, { x: number; y: number }>,
  /**
   * Where it stands on the petal for each block, sideways along the petal,
   * in body lengths. It walks between these in the gaps.
   */
  walk: [0, 0.38, -0.22, 0.46, 0, 0, 0.3] as readonly number[],
  /** steps taken per walk */
  steps: 3,
  /** how far it turns toward a block, radians, at full facing */
  turn: 0.55,
} as const;

export type Cue = {
  /** which block owns this scroll, and the local progress through it */
  block: number;
  u: number;
  /** words are arriving — nothing big may move */
  reading: boolean;
  /** the block is fully assembled and holding */
  holding: boolean;
  /** in a gap between blocks: 0 → 1 across it, else -1 */
  gap: number;
  /** NDC x the bee should be facing */
  face: number;
  /** sideways standing offset, body lengths */
  walk: number;
  /** leg-step phase, 0 → steps×2π across a walk */
  step: number;
  /** airborne amount, 0 → 1 */
  air: number;
  /** hover offset from the perch, viewport fractions */
  hx: number;
  hy: number;
};

const GAP_LEN = 1 - EPI.exitTo + EPI.revealFrom;

/**
 * Everything the bee needs to know about the epilogue at progress e (0 → 1
 * over the whole epilogue). Before the epilogue e is 0: block 0, gap 0.
 */
export function cueAt(e: number): Cue {
  const n = BLOCK_COUNT;
  const g = blockSpace(e);
  // through the lead this is block 0 with a negative u: standing, not
  // reading, in the gap before its first word
  const block = Math.max(0, Math.min(n - 1, Math.floor(g)));
  const u = g - block;

  const cur = BLOCKS[block];
  const end = revealEnd(cur);
  const reading = u >= EPI.revealFrom - 0.02 && u < end;
  const holding = u >= end && u < EPI.exitFrom;

  // the gap runs from one block's exit to the next block's first word; which
  // pair of blocks it sits between depends on which side of the seam we are
  let gap = -1;
  let from = block;
  let to = block;
  if (u >= EPI.exitTo) {
    gap = (u - EPI.exitTo) / GAP_LEN;
    to = Math.min(n - 1, block + 1);
  } else if (u < EPI.revealFrom) {
    gap = clamp((1 - EPI.exitTo + u) / GAP_LEN);
    from = Math.max(0, block - 1);
  }
  if (block === n - 1 && u >= EPI.exitTo) gap = -1; // the last block just ends

  const facingBlock = gap >= 0 ? to : block;
  const face = BLOCKS[facingBlock].face;

  const eased = gap >= 0 ? smoothstep(0, 1, gap) : 0;
  const walk = gap >= 0 ? lerp(CUE.walk[from], CUE.walk[to], eased) : CUE.walk[block];
  const step = gap >= 0 && CUE.walk[from] !== CUE.walk[to] ? gap * CUE.steps * Math.PI * 2 : 0;

  // airborne: up during the gap into airFrom, down during the gap into airTo+1
  const airOf = (b: number) => (b >= CUE.airFrom && b <= CUE.airTo ? 1 : 0);
  const air = gap >= 0 ? lerp(airOf(from), airOf(to), eased) : airOf(block);

  const hoverOf = (b: number) => CUE.hover[b] ?? { x: 0, y: 0 };
  const ha = hoverOf(from);
  const hb = hoverOf(to);
  const hx = gap >= 0 ? lerp(ha.x, hb.x, eased) : hoverOf(block).x;
  const hy = gap >= 0 ? lerp(ha.y, hb.y, eased) : hoverOf(block).y;

  return { block, u, reading, holding, gap, face, walk, step, air, hx, hy };
}

/** where "Skip the opening" lands: block 0 fully assembled, mid-hold */
export const READ_AT = (EPI.lead + revealEnd(BLOCKS[0]) + 0.04) / SPAN;
