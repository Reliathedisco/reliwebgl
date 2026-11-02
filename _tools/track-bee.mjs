/**
 * Track the filmed bee itself through its descent, for the seam.
 *
 * track.mjs used frame differencing and caught the whole flower breathing.
 * This isolates the bee by colour — dark body and amber against sky and
 * petal — inside a window that follows the previous centroid, and reports
 * centroid, apparent length (long side of the box) and the body's axis
 * angle from the pixel covariance, all normalised to the frame.
 *
 *   node track-bee.mjs [first] [last]
 */
import { PNG } from "pngjs";
import { readFileSync, writeFileSync } from "node:fs";

// seed: the frame and normalised position to start from; tracked both ways
const [a = "108", b = "129", seedArg = "121,0.13,0.70"] = process.argv.slice(2);
const [seedFrame, seedX, seedY] = seedArg.split(",").map(Number);
const R = 80;
const dir = new URL("./work/frames/", import.meta.url);
const load = (i) => PNG.sync.read(readFileSync(new URL(`f_${String(i).padStart(3, "0")}.png`, dir)));

const rows = [];
const order = [];
for (let i = seedFrame; i <= Number(b); i++) order.push(i);
for (let i = seedFrame - 1; i >= Number(a); i--) order.push(i);
const seen = new Map();
for (const i of order) {
  const img = load(i);
  const { width: W, height: H, data } = img;
  const from = i >= seedFrame ? seen.get(i - 1) : seen.get(i + 1);
  const prev = from ?? { x: seedX * W, y: seedY * H };
  const win = { x0: prev.x - R, x1: prev.x + R, y0: prev.y - R, y1: prev.y + R };
  let sx = 0, sy = 0, n = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
  let sxx = 0, syy = 0, sxy = 0;
  const pts = [];
  for (let y = Math.max(0, win.y0 | 0); y < Math.min(H, win.y1); y++) {
    for (let x = Math.max(0, win.x0 | 0); x < Math.min(W, win.x1); x++) {
      const p = (y * W + x) * 4;
      const r = data[p], g = data[p + 1], bl = data[p + 2];
      const mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
      const amber = r > bl + 30 && r > 110 && g > 60 && bl < 120 && mn < 150;
      const dark = mx < 90;
      if (!amber && !dark) continue;
      sx += x; sy += y; n++; pts.push(x, y);
      if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
  }
  if (n < 30) { console.log(`${i}: --- (${n})`); continue; }
  const cx = sx / n, cy = sy / n;
  for (let k = 0; k < pts.length; k += 2) { const dx = pts[k] - cx, dy = pts[k + 1] - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy); // principal axis, radians, screen coords (y down)
  const len = Math.max(maxX - minX + 1, maxY - minY + 1);
  seen.set(i, { x: cx, y: cy });
  rows.push({ frame: i, t: +(i / 25).toFixed(2), x: +(cx / W).toFixed(4), y: +(cy / H).toFixed(4), len: +(len / W).toFixed(4), w: +((maxX - minX + 1) / W).toFixed(4), h: +((maxY - minY + 1) / H).toFixed(4), angle: +angle.toFixed(3), px: n });
  // debug overlay
  if ([116, 119, 121, 123, 125, 127].includes(i)) {
    for (let x = minX; x <= maxX; x++) for (const y of [minY, maxY]) { const p = (y * W + x) * 4; data[p] = 255; data[p + 1] = 0; data[p + 2] = 0; }
    for (let y = minY; y <= maxY; y++) for (const x of [minX, maxX]) { const p = (y * W + x) * 4; data[p] = 255; data[p + 1] = 0; data[p + 2] = 0; }
    writeFileSync(new URL(`./work/bee-track-${i}.png`, import.meta.url), PNG.sync.write(img));
  }
}
rows.sort((p, q) => p.frame - q.frame);
console.table(rows);
writeFileSync(new URL("./work/bee-track.json", import.meta.url), JSON.stringify(rows, null, 1));
