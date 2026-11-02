/**
 * Seam proof at several aspects.
 *
 * The seam is an occlusion: the filmed bee runs into the window's bottom
 * edge while the render runs out from under it. So the proof is a line, not
 * a pair: two plate frames before the sync give the filmed bee's position
 * and velocity per unit of scroll; a frame after the crossing gives the
 * render; the render has to sit where the line predicts, at the same size.
 *   node qa/seam.mjs
 */
import { mkdir, writeFile } from "node:fs/promises";
import { PNG } from "pngjs";
import { chromium } from "playwright";

// lib/glass.ts, by hand: syncU = fastShare + (syncAt-slowFrom)/(duration-slowFrom) * (1-fastShare)
const SYNC_U = 0.72 + ((5.04 - 4.3) / (5.68 - 4.3)) * 0.28;
const P_SYNC = 0.5 * SYNC_U;
const A1 = P_SYNC - 0.01;
const A2 = P_SYNC - 0.002;
const B = P_SYNC + 0.012;

const ASPECTS = [
  ["16x10", 1440, 900],
  ["16x9", 1920, 1080],
  ["5x4", 1280, 1024],
  ["phone", 390, 844],
];

const find = (buf, W, H) => {
  const png = PNG.sync.read(buf);
  const { data } = png;
  let sx = 0, sy = 0, n = 0, minX = 1e9, maxX = -1, minY = 1e9, maxY = -1;
  const xMax = (W * (W < 600 ? 0.9 : 0.45)) | 0;
  for (let y = (H * 0.1) | 0; y < H; y++) for (let x = 0; x < xMax; x++) {
    if (x < 90 && y > H - 110) continue; // the dev badge
    const p = (y * png.width + x) * 4; const r = data[p], g = data[p + 1], b = data[p + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const amber = r > b + 30 && r > 110 && g > 60 && b < 120 && mn < 150;
    // the page ground around the window is near-black; the bee's dark parts are not
    const dark = mx < 90 && mx > 30;
    if (!amber && !dark) continue;
    sx += x; sy += y; n++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
  }
  if (n < 40) return null;
  return { x: sx / n, y: sy / n, len: maxX - minX + 1, n };
};

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--force-device-scale-factor=1"] });
await mkdir("qa/seam", { recursive: true });
const rows = [];
for (const [name, w, h] of ASPECTS) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, isMobile: name === "phone", hasTouch: name === "phone" });
  await page.goto("http://localhost:8850", { waitUntil: "networkidle" });
  await page.waitForTimeout(3200);
  const place = async (p) => {
    await page.evaluate((p) => { const el = document.getElementById("window"); scrollTo(0, el.offsetTop + p * (el.offsetHeight - innerHeight)); }, p);
    await page.waitForTimeout(1400);
  };
  const shot = async (p, tag) => {
    await place(p);
    const buf = await page.screenshot({ type: "png" });
    await writeFile(`qa/seam/${name}-${tag}.png`, buf);
    const st = await page.evaluate(() => ({ t: +document.querySelector("video").currentTime.toFixed(3), f: +window.stage.flight.toFixed(4) }));
    return { ...st, bee: find(buf, w, h) };
  };
  const a1 = await shot(A1, "a1");
  const a2 = await shot(A2, "a2-sync");
  const b = await shot(B, "b-render");
  let row = { aspect: name, tA2: a2.t, tB: b.t, fB: b.f };
  if (a1.bee && a2.bee && b.bee) {
    const vx = (a2.bee.x - a1.bee.x) / (A2 - A1), vy = (a2.bee.y - a1.bee.y) / (A2 - A1);
    const ex = a2.bee.x + vx * (B - A2), ey = a2.bee.y + vy * (B - A2);
    row = { ...row, plate: `${a2.bee.x | 0},${a2.bee.y | 0}`, expected: `${ex | 0},${ey | 0}`, render: `${b.bee.x | 0},${b.bee.y | 0}`, dx: Math.round(b.bee.x - ex), dy: Math.round(b.bee.y - ey), lenRatio: +(b.bee.len / a2.bee.len).toFixed(2) };
  } else row = { ...row, plate: a2.bee ? "ok" : "none", render: b.bee ? "ok" : "none" };
  rows.push(row);
  await page.close();
}
await browser.close();
console.table(rows);
