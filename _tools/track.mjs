/**
 * Track the filmed bee so the render can take over its exact pose.
 *
 * The camera is locked and the bee is the only thing moving, so an abs-diff
 * against a frame six back isolates it. Sky (turquoise) and petal (near-white)
 * pixels are rejected, which leaves the bee's own dark/amber body; the centroid
 * and bounding box of what survives give position and apparent width per frame.
 */
import { PNG } from "pngjs";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("./work/frames/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".png")).sort();
const load = (i) => PNG.sync.read(readFileSync(new URL(files[i], dir)));

const LAG = 6;
const probe = load(0);
const W = probe.width;
const H = probe.height;

console.log(`${files.length} frames at ${W}x${H}`);
console.log("  t     frame   x      y      w      h     px");

for (let i = LAG; i < files.length; i++) {
  const a = load(i);
  const b = load(i - LAG);
  let sx = 0;
  let sy = 0;
  let count = 0;
  let minX = 1e9;
  let maxX = -1;
  let minY = 1e9;
  let maxY = -1;

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      const d =
        Math.abs(a.data[p] - b.data[p]) +
        Math.abs(a.data[p + 1] - b.data[p + 1]) +
        Math.abs(a.data[p + 2] - b.data[p + 2]);
      if (d < 95) continue;
      const r = a.data[p];
      const g = a.data[p + 1];
      const bl = a.data[p + 2];
      if (bl > r + 45) continue; // sky
      if (Math.min(r, g, bl) > 172) continue; // petal
      sx += x;
      sy += y;
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }

  const t = i / 25;
  if (count < 40) {
    console.log(`${t.toFixed(2)}  ${String(i).padStart(4)}   --- (${count})`);
    continue;
  }
  console.log(
    `${t.toFixed(2)}  ${String(i).padStart(4)}  ` +
      `${(sx / count / W).toFixed(3)}  ${(sy / count / H).toFixed(3)}  ` +
      `${((maxX - minX + 1) / W).toFixed(3)}  ${((maxY - minY + 1) / H).toFixed(3)}  ${count}`,
  );
}
