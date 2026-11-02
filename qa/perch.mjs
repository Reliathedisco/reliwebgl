/**
 * Perch tuning: park the page on the landed frame with the anchor marker on,
 * try a set of candidate perches, and shoot each. No reload between guesses.
 *   node qa/perch.mjs
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const CANDIDATES = {
  A: { x: -0.29, y: -0.02, z: 0.95, normal: [0.1, 0.3, 0.95], heading: [-0.7, -0.6, -0.2] },
  B: { x: -0.29, y: -0.02, z: 0.85, normal: [0.3, 0.4, 0.85], heading: [-0.6, -0.5, -0.3] },
  C: { x: -0.25, y: 0.14, z: 0.98, normal: [-0.2, 0.3, 0.93], heading: [0.6, 0.7, -0.2] },
  D: { x: -0.36, y: -0.1, z: 1.0, normal: [0.0, 0.25, 0.97], heading: [-0.5, -0.7, -0.2] },
};

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--force-device-scale-factor=1"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await mkdir("qa/perch", { recursive: true });
await page.goto("http://localhost:8850/?perch", { waitUntil: "networkidle" });
await page.waitForTimeout(3000);
await page.evaluate(() => {
  const el = document.getElementById("window");
  scrollTo(0, el.offsetTop + 0.999 * (el.offsetHeight - innerHeight));
});
await page.waitForTimeout(1500);
await page.screenshot({ path: "qa/perch/00-current.png" });
for (const [name, c] of Object.entries(CANDIDATES)) {
  await page.evaluate((c) => Object.assign(window.__perch, c), c);
  await page.waitForTimeout(500);
  await page.screenshot({ path: `qa/perch/${name}.png` });
}
// and the opening, with the plate under the title
await page.evaluate(() => scrollTo(0, 0));
await page.waitForTimeout(1200);
await page.screenshot({ path: "qa/perch/open.png" });
await page.evaluate(() => { const el = document.getElementById("window"); scrollTo(0, el.offsetTop + 0.335 * (el.offsetHeight - innerHeight)); });
await page.waitForTimeout(1200);
await page.screenshot({ path: "qa/perch/exit.png" });
await browser.close();
console.log("shots in qa/perch");
