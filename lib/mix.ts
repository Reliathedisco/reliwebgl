/**
 * The mix: a few italic letters set inside roman words.
 *
 * Grofler Piscaro's `salt` feature swaps every lowercase a–z to the face's
 * italic serif cut (U+E00A–E023 in the private-use area; setting the feature
 * rather than the codepoint keeps the real letter in the DOM for copy, find
 * and selection). That cut is drawn narrow and leans past its advance —
 * up to 0.12em on the right for the letters used here — so a lone italic
 * inside a sans word collides with whatever follows and gapes at whatever
 * precedes it. Each mixed letter carries its own margins, measured from the
 * font's outlines, so it sits in the word instead of on its neighbour.
 *
 * Deterministic: a word and a seed always choose the same letters, so the
 * server and the client compose the same page and a reload never reshuffles.
 */

/**
 * Which italic forms are worth showing, and the margins that set each one
 * optically in a roman word, in em. Measured from the outlines: the left
 * pulls the slanted stem back toward its neighbour at mid x-height (never so
 * far that the foot touches at the baseline); the right clears the lean at
 * the top and matches the roman's gap at mid x-height, whichever is more.
 *
 * Left out on purpose: f g j y swash left under the previous letter; i l t
 * are hairlines that read as a slanted roman rather than a second voice.
 */
const FORMS: Record<string, { weight: number; l: number; r: number }> = {
  a: { weight: 3, l: -0.011, r: 0.028 },
  e: { weight: 3, l: -0.003, r: 0.061 },
  r: { weight: 3, l: -0.048, r: 0.072 },
  h: { weight: 3, l: -0.023, r: 0.01 },
  n: { weight: 2, l: -0.048, r: 0.017 },
  m: { weight: 2, l: -0.048, r: 0.016 },
  k: { weight: 2, l: -0.052, r: 0.03 },
  d: { weight: 2, l: -0.011, r: 0.053 },
  o: { weight: 2, l: -0.024, r: 0.087 },
  c: { weight: 2, l: -0.024, r: 0.051 },
  s: { weight: 2, l: -0.03, r: 0.072 },
  u: { weight: 1, l: -0.046, r: 0 },
  v: { weight: 1, l: -0.009, r: 0.071 },
  w: { weight: 1, l: -0.009, r: 0.07 },
  b: { weight: 1, l: -0.023, r: 0.064 },
  p: { weight: 1, l: -0.021, r: 0.095 },
  q: { weight: 1, l: -0.028, r: 0.046 },
  x: { weight: 1, l: -0.036, r: 0.071 },
  z: { weight: 1, l: -0.032, r: 0.074 },
};

export type MixPart = { text: string; mix: boolean; l: number; r: number };

export type MixOptions = {
  /** chance that a word gets any italic at all, 0 → 1 */
  density?: number;
  /** about one italic per this many letters */
  rate?: number;
  /** words shorter than this stay roman */
  min?: number;
};

/** code-ish or shouted tokens stay roman: Next.js, GSAP, Q4 */
const LITERAL = /[A-Z]{2}|\w\.\w|\d/;

function hash(s: string, seed: number) {
  let h = (2166136261 ^ seed) >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/** mulberry32: small, fast, and the same everywhere */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const letterCount = (word: string) => word.replace(/[^A-Za-z]/g, "").length;

/** whether a word can carry an italic at all */
export function mixable(word: string, min = 4) {
  return letterCount(word) >= min && !LITERAL.test(word);
}

/**
 * For running copy: which one word of a line carries the italic. One per
 * line spreads the voice evenly through a block instead of letting chance
 * pile it into one sentence. -1 when nothing in the line can take it.
 */
export function pickWord(words: readonly string[], seed: number, min = 4) {
  const open = words.map((w, i) => (mixable(w, min) ? i : -1)).filter((i) => i >= 0);
  if (!open.length) return -1;
  return open[Math.floor(rng(hash(words.join(" "), seed))() * open.length)];
}

/** the letter positions in `word` to set italic, ascending */
export function pickMix(word: string, seed: number, opts: MixOptions = {}) {
  const { density = 1, rate = 5, min = 4 } = opts;
  const letters = letterCount(word);
  if (!mixable(word, min)) return [];

  const rand = rng(hash(word, seed));
  if (rand() >= density) return [];

  // never the first letter — the word keeps its roman anchor
  let pool = Array.from(word, (ch, i) => ({ i, w: i > 0 ? (FORMS[ch]?.weight ?? 0) : 0 }))
    .filter((c) => c.w > 0);
  let count = Math.max(1, Math.round(letters / rate + (rand() - 0.5) * 0.8));

  const chosen: number[] = [];
  while (count-- > 0 && pool.length) {
    const total = pool.reduce((n, c) => n + c.w, 0);
    let r = rand() * total;
    let pick = pool[pool.length - 1];
    for (const c of pool) {
      r -= c.w;
      if (r <= 0) {
        pick = c;
        break;
      }
    }
    chosen.push(pick.i);
    // never two together, nor one apart: at least two roman letters between
    // italics, or the word reads as a font change rather than a voice in it
    pool = pool.filter((c) => Math.abs(c.i - pick.i) > 2);
  }
  return chosen.sort((a, b) => a - b);
}

/**
 * A run of text into roman and italic parts. Whitespace is kept exactly, so
 * a phrase can be mixed word by word without disturbing its spacing.
 */
export function mix(text: string, seed: number, opts?: MixOptions): MixPart[] {
  const out: MixPart[] = [];
  const push = (t: string) => {
    const last = out[out.length - 1];
    if (last && !last.mix) last.text += t;
    else out.push({ text: t, mix: false, l: 0, r: 0 });
  };

  let w = 0;
  for (const piece of text.split(/(\s+)/)) {
    if (!piece || /^\s+$/.test(piece)) {
      if (piece) push(piece);
      continue;
    }
    const at = new Set(pickMix(piece, seed * 131 + w++, opts));
    for (let i = 0; i < piece.length; i++) {
      const ch = piece[i];
      if (at.has(i)) out.push({ text: ch, mix: true, l: FORMS[ch].l, r: FORMS[ch].r });
      else push(ch);
    }
  }
  return out;
}
