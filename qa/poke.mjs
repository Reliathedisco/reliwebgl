/**
 * The perch poke. Park on the landed frame, sweep the pointer fast across the
 * bee, and catch it mid-flinch — wings open, antennae back — then settled.
 *   node qa/poke.mjs
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--force-device-scale-factor=1"] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await mkdir("qa/poke", { recursive: true });
await page.goto("http://localhost:8850", { waitUntil: "networkidle" });
await page.waitForTimeout(3000);
await page.evaluate(() => { const el = document.getElementById("window"); scrollTo(0, el.offsetTop + 0.999 * (el.offsetHeight - innerHeight)); });
await page.waitForTimeout(1600);
await page.mouse.move(600, 300);
await page.waitForTimeout(400);
await page.screenshot({ path: "qa/poke/0-rest.png" });
// a fast sweep through the bee at roughly (820, 470)
for (let i = 0; i <= 14; i++) {
  await page.mouse.move(700 + i * 20, 400 + i * 10);
  await page.waitForTimeout(16);
}
await page.waitForTimeout(60);
await page.screenshot({ path: "qa/poke/1-flinch.png" });
const mid = await page.evaluate(() => ({ speed: window.stage.pSpeed.toFixed(2), land: window.stage.land }));
await page.waitForTimeout(1400);
await page.screenshot({ path: "qa/poke/2-settled.png" });
// and a press right on it: the sheet must not fold the bee
await page.mouse.move(840, 470);
await page.mouse.down();
await page.waitForTimeout(350);
await page.screenshot({ path: "qa/poke/3-press.png" });
await page.mouse.up();
console.log("sweep speed", mid.speed, "land", mid.land, "— shots in qa/poke");
await browser.close();
