/**
 * Epilogue sweep: scroll through the epilogue in small steps, the way a
 * visitor does, and report how many blocks and words are on screen at each.
 *   node qa/epilogue-sweep.mjs [--url http://localhost:8850]
 */
import { chromium } from "playwright";

const URL = process.argv.includes("--url") ? process.argv[process.argv.indexOf("--url") + 1] : "http://localhost:8850";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(URL, { waitUntil: "networkidle" });
await page.waitForTimeout(3000);

const rows = [];
const STEPS = 40;
for (let s = 0; s <= STEPS; s++) {
  const f = s / STEPS;
  await page.evaluate((f) => {
    const el = document.getElementById("epilogue");
    const top = el.getBoundingClientRect().top + scrollY;
    const target = top + f * (el.offsetHeight - innerHeight);
    const step = (target - scrollY) / 6;
    for (let k = 1; k <= 6; k++) setTimeout(() => scrollTo(0, scrollY + step), k * 60);
  }, f);
  await page.waitForTimeout(900);
  const r = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll(".epi-block")];
    let shown = 0, words = 0, sample = "";
    for (const b of blocks) {
      if (getComputedStyle(b).visibility === "hidden") continue;
      const visible = [...b.querySelectorAll("span")].filter((w) => {
        const cs = getComputedStyle(w);
        return cs.visibility !== "hidden" && Number(cs.opacity) > 0.05;
      });
      if (!visible.length) continue;
      shown++;
      words += visible.length;
      if (!sample) sample = b.textContent.trim().slice(0, 50);
    }
    return { y: Math.round(scrollY), blocks: shown, words, sample };
  });
  rows.push({ f: f.toFixed(3), ...r });
  if (s === 10 || s === 20) await page.screenshot({ path: `qa/shots/epi-sweep-${s}.png` });
}
console.table(rows);
console.log(errors.length ? `errors:\n- ${errors.join("\n- ")}` : "no page errors");
await browser.close();
