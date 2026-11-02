/**
 * Verification runs through system Chrome: Playwright's bundled Chromium has no
 * H.264 decoder, so every plate check would silently pass on a frozen frame.
 *
 *   node qa/walkthrough.mjs [--out qa/shots] [--url http://localhost:8850] [--mode desktop|mobile|reduced]
 *
 * Reports, per stop: the clip's playhead, the stage scalars, frame rate, and
 * any console error the page produced. Then proves the reverse scrub and
 * benchmarks seek latency on the shipped encode.
 */
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const args = process.argv.slice(2);
const arg = (k, d) => {
  const i = args.indexOf(k);
  return i === -1 ? d : args[i + 1];
};
const OUT = arg("--out", "qa/shots");
const URL = arg("--url", "http://localhost:8850");
const MODE = arg("--mode", "desktop");
const BENCH = args.includes("--bench");
const DPR = Number(arg("--dpr", "1"));

const STOPS = [
  ["01-open", "window", 0.02],
  ["02-plate", "window", 0.1],
  ["03-rack", "window", 0.23],
  ["04-window", "window", 0.32],
  ["05-descent", "window", 0.4],
  ["06-sync", "window", 0.434],
  ["07-crossing", "window", 0.441],
  ["08-out", "window", 0.45],
  ["09-fall", "window", 0.5],
  ["10-approach", "window", 0.6],
  ["11-closest", "window", 0.76],
  ["12-touchdown", "window", 0.93],
  ["13-perched", "window", 0.999],
  ["14-read", "doc", "#read"],
  ["15-epilogue-early", "epilogue", 0.25],
  ["16-epilogue-mid", "epilogue", 0.5],
  ["17-epilogue-late", "epilogue", 0.8],
  ["18-end", "epilogue", 1],
];

const errors = [];
const browser = await chromium.launch({
  channel: "chrome",
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required", `--force-device-scale-factor=${DPR}`],
});
const page = await browser.newPage({
  viewport: MODE === "mobile" ? { width: 390, height: 844 } : { width: 1440, height: 900 },
  deviceScaleFactor: DPR,
  isMobile: MODE === "mobile",
  hasTouch: MODE === "mobile",
  reducedMotion: MODE === "reduced" ? "reduce" : "no-preference",
});
page.on("console", (m) => {
  if (m.type() === "error") errors.push(m.text());
});
page.on("pageerror", (e) => errors.push(String(e)));

await mkdir(OUT, { recursive: true });
const t0 = performance.now();
await page.goto(URL, { waitUntil: "networkidle" });
const loadMs = Math.round(performance.now() - t0);
await page.waitForTimeout(3000);

const place = async (kind, p) => {
  await page.evaluate(
    ([kind, p]) => {
      let target = 0;
      if (kind === "doc") target = document.querySelector(p).getBoundingClientRect().top + scrollY;
      else {
        const el = document.getElementById(kind);
        target = el.offsetTop + p * (el.offsetHeight - innerHeight);
      }
      scrollTo(0, target);
    },
    [kind, p],
  );
  await page.waitForTimeout(1300);
};

const read = () =>
  page.evaluate(async () => {
    const v = document.querySelector("video");
    const s = window.stage;
    // one second of frames
    const fps = await new Promise((r) => {
      let n = 0;
      const t0 = performance.now();
      const f = () => {
        n++;
        if (performance.now() - t0 < 1000) requestAnimationFrame(f);
        else r(n);
      };
      requestAnimationFrame(f);
    });
    const r = (x) => (typeof x === "number" ? Number(x.toFixed(3)) : x);
    return {
      t: v ? r(v.currentTime) : null,
      filmT: r(s?.filmT),
      card: r(s?.cardS),
      flight: r(s?.flight),
      land: r(s?.land),
      epi: r(s?.epi),
      act: s?.act,
      fps,
      y: Math.round(scrollY),
    };
  });

const rows = [];
for (const [name, kind, p] of STOPS) {
  await place(kind, p);
  const state = await read();
  rows.push({ stop: name, ...state });
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

// reverse scrub: the playhead must come back
await place("window", 0.3);
const forward = (await read()).t;
await place("window", 0.1);
const backward = (await read()).t;

console.table(rows);
console.log(`mode: ${MODE}  load: ${loadMs}ms  src: ${await page.evaluate(() => document.querySelector("video")?.currentSrc)}`);
console.log(
  `reverse scrub: t ${forward} -> ${backward} (${backward < forward ? "ok" : MODE === "reduced" ? "not scrubbed, as intended" : "FAILED"})`,
);

if (BENCH) {
  // seek latency per encode: twelve alternating seeks, median + worst
  for (const src of ["/video/bee-1600.mp4", "/video/bee-1100.mp4"]) {
    const res = await page.evaluate(async (src) => {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.src = src;
      document.body.appendChild(v);
      await new Promise((r) => {
        v.addEventListener("canplaythrough", r, { once: true });
        setTimeout(r, 8000);
      });
      const times = [];
      const targets = [4.5, 1.2, 5.1, 2.0, 5.5, 0.4, 3.3, 4.9, 1.9, 5.3, 2.7, 4.2];
      for (const t of targets) {
        const t0 = performance.now();
        await new Promise((r) => {
          v.addEventListener("seeked", r, { once: true });
          v.currentTime = t;
          setTimeout(r, 3000);
        });
        times.push(performance.now() - t0);
      }
      v.remove();
      times.sort((a, b) => a - b);
      return { median: Math.round(times[6]), worst: Math.round(times[11]), best: Math.round(times[0]) };
    }, src);
    console.log(`seek ${src}: median ${res.median}ms  worst ${res.worst}ms  best ${res.best}ms`);
  }
}

console.log(errors.length ? `\nconsole errors:\n- ${errors.join("\n- ")}` : "\nno console errors");
await browser.close();
