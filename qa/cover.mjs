/**
 * The cover: the main image for award and showcase submissions, 1600×1200.
 * Shot at 2× and resampled down, from the real build, with the chrome off —
 * the CTA, the scroll hint and the heart cursor. One candidate per moment
 * that could carry the site on its own.
 *   node qa/cover.mjs [--url https://reliwebgl.com]
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import sharp from "sharp";

const URL = process.argv.includes("--url") ? process.argv[process.argv.indexOf("--url") + 1] : "https://reliwebgl.com";
const W = 1600, H = 1200;
const MOMENTS = process.argv.includes("--fine")
  ? Object.fromEntries([0.64, 0.67, 0.7, 0.74, 0.77, 0.8, 0.84].map((f) => [`f${Math.round(f * 100)}`, f]))
  : {
      open: 0.0,
      plate: 0.1,
      window: 0.32,
      crossing: 0.441,
      approach: 0.6,
      closest: 0.72,
      touchdown: 0.9,
      perched: 0.999,
    };

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 2 });
await mkdir("qa/cover", { recursive: true });
await page.goto(URL, { waitUntil: "networkidle" });
await page.addStyleTag({
  content: ".cta, .heart, .heart-drop, #window .meta, nextjs-portal { display: none !important }",
});
await page.waitForTimeout(8000);

for (const [name, at] of Object.entries(MOMENTS)) {
  await page.evaluate((at) => {
    const el = document.getElementById("window");
    const target = el.offsetTop + at * (el.offsetHeight - innerHeight);
    const step = (target - scrollY) / 8;
    for (let k = 1; k <= 8; k++) setTimeout(() => scrollTo(0, scrollY + step), k * 50);
  }, at);
  await page.waitForTimeout(2600);
  const png = await page.screenshot({ type: "png" });
  await sharp(png).resize(W, H, { kernel: "lanczos3" }).png().toFile(`qa/cover/${name}.png`);
}
await browser.close();
console.log("candidates in qa/cover");
