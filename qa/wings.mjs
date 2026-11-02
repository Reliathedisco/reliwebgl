/**
 * Wing check: shoot the bee at the frames where its wings are most exposed —
 * the close approach, touchdown, and perched — and a crop around the bee.
 *   node qa/wings.mjs [tag]
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const tag = process.argv[2] ?? "now";
const FRAMES = { approach: 0.62, closest: 0.72, touchdown: 0.9, perched: 0.999 };

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=metal", "--enable-gpu"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await mkdir("qa/wings", { recursive: true });
await page.goto("http://localhost:8850/", { waitUntil: "networkidle" });
await page.waitForTimeout(8000);
for (const [name, at] of Object.entries(FRAMES)) {
  await page.evaluate((at) => {
    const el = document.getElementById("window");
    scrollTo(0, el.offsetTop + at * (el.offsetHeight - innerHeight));
  }, at);
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `qa/wings/${tag}-${name}.png`, scale: "css" });
}
await page.screenshot({ path: `qa/wings/${tag}-perched-crop.png`, clip: { x: 610, y: 340, width: 260, height: 200 } });
await browser.close();
console.log("shots in qa/wings");
