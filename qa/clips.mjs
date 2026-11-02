/**
 * The submission clips: short MP4s of the real build, one per element.
 * Frames come off Chrome's screencast with their own timestamps and are laid
 * back down at a constant frame rate, so a slow frame holds instead of jumping.
 *   node qa/clips.mjs [flight|glass|type ...] [--url https://reliwebgl.com] [--ffmpeg /path]
 */
import { execFileSync } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const argv = process.argv.slice(2);
const opt = (k, d) => (argv.includes(k) ? argv[argv.indexOf(k) + 1] : d);
const URL = opt("--url", "https://reliwebgl.com");
const FFMPEG = opt("--ffmpeg", "ffmpeg");
const OUT = opt("--out", "qa/clips");
const W = 1600, H = 1200;
/** captured at twice the output and downsampled: the 3D edges and type resolve */
const DPR = Number(opt("--dpr", "2"));
const FPS = Number(opt("--fps", "60"));
/** the submission cap is 5MB; aim under it with room for the container */
const TARGET_MB = Number(opt("--mb", "4.6"));
const wanted = argv.filter((a) => !a.startsWith("--") && !argv[argv.indexOf(a) - 1]?.startsWith("--"));

const CHROME = ".cta, #window .meta, nextjs-portal";

/**
 * A page clock that can be slowed. Everything the build animates reads time
 * through performance.now, Date.now or the rAF timestamp, so scaling those
 * (plus timers and video) slows the whole piece evenly. A capture that can
 * only manage 30 real frames a second then lands 60 or more per clip second.
 */
const CLOCK = () => {
  const realNow = performance.now.bind(performance);
  const epoch = Date.now() - realNow();
  let k = 1, base = 0, simBase = 0;
  const map = (t) => simBase + (t - base) * k;
  performance.now = () => map(realNow());
  Date.now = () => Math.round(epoch + map(realNow()));
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => raf((t) => cb(map(t)));
  const timeout = window.setTimeout.bind(window);
  window.setTimeout = (fn, ms, ...rest) => timeout(fn, (ms || 0) / k, ...rest);
  window.__clock = (next) => {
    const now = realNow();
    simBase = map(now);
    base = now;
    for (const v of document.querySelectorAll("video")) v.playbackRate *= next / k;
    k = next;
  };
};

/**
 * Sized for visitors, not for a 2x close-up: the canvas caps its pixel ratio
 * at 1.75, and the glass refracts a 1024px render of the scene — which is
 * what the whole scene is seen through, even with the sheet cleared. A
 * capture can afford both far larger, and supersamples them back down.
 */
async function raiseResolution(page, ratio, glass) {
  await page.addInitScript((r) => Object.defineProperty(window, "devicePixelRatio", { get: () => r }), ratio);
  const swaps = [
    [/dpr:\[1,[\d.]+\]/, `dpr:[1,${ratio}]`],
    [/resolution:1024,resolutionLow/, `resolution:${glass},resolutionLow`],
  ];
  await page.route(/\/_next\/static\/chunks\/.+\.js/, async (route) => {
    const res = await route.fetch();
    let text = await res.text();
    for (const [from, to] of swaps) {
      const hit = text.match(from)?.[0];
      if (!hit) continue;
      console.log(`  ${hit} -> ${to}`);
      text = text.replace(hit, to);
    }
    await route.fulfill({ response: res, body: text });
  });
}

/**
 * Scroll the page through keyframes of [seconds, fraction] inside a section,
 * one step per frame, on a monotone cubic: the speed changes between keys
 * but never drops to zero at one, so a key is not a stall. Resolves with the
 * film's playhead per frame, to catch a scrub that holds.
 */
const glide = (page, id, keys) =>
  page.evaluate(
    ([id, keys]) =>
      new Promise((done) => {
        const el = document.getElementById(id);
        const top = el.getBoundingClientRect().top + scrollY;
        const span = el.offsetHeight - innerHeight;
        const n = keys.length;
        const secant = keys.slice(1).map(([b, fb], i) => (fb - keys[i][1]) / (b - keys[i][0]));
        const slope = keys.map((_, i) => {
          if (i === 0) return secant[0];
          if (i === n - 1) return secant[n - 2];
          const [l, r] = [secant[i - 1], secant[i]];
          return l * r <= 0 ? 0 : (2 * l * r) / (l + r);
        });
        const at = (s) => {
          if (s >= keys[n - 1][0]) return keys[n - 1][1];
          let i = 1;
          while (s > keys[i][0]) i++;
          const [a, fa] = keys[i - 1], [b, fb] = keys[i];
          const h = b - a, u = (s - a) / h;
          const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u;
          const h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
          return h00 * fa + h10 * h * slope[i - 1] + h01 * fb + h11 * h * slope[i];
        };
        const film = document.querySelector("video");
        const log = [];
        const t0 = performance.now();
        const tick = () => {
          const s = (performance.now() - t0) / 1000;
          scrollTo(0, top + at(s) * span);
          log.push([s, film?.currentTime ?? 0]);
          if (s < keys[n - 1][0]) requestAnimationFrame(tick);
          else done(log);
        };
        tick();
      }),
    [id, keys],
  );

const park = (page, id, f) =>
  page.evaluate(
    ([id, f]) => {
      const el = document.getElementById(id);
      scrollTo(0, el.getBoundingClientRect().top + scrollY + f * (el.offsetHeight - innerHeight));
    },
    [id, f],
  );

/** the page clock's rate while a clip runs; the script's own waits follow it */
let pace = 1;

/** move the pointer along a path, each leg taking `ms` of page time */
async function trace(page, pts, ms = 600) {
  for (let k = 1; k < pts.length; k++) {
    const [ax, ay] = pts[k - 1], [bx, by] = pts[k];
    const t0 = Date.now();
    for (let t = 0; t < 1; ) {
      t = Math.min(1, ((Date.now() - t0) * pace) / ms);
      const e = t * t * (3 - 2 * t);
      await page.mouse.move(ax + (bx - ax) * e, ay + (by - ay) * e);
      await page.waitForTimeout(8);
    }
  }
}

/**
 * The perched bee shuffles a little on every load, so find it: sweep the
 * pointer over a grid and keep the points where the cursor goes hot.
 */
async function findBee(page) {
  await park(page, "window", 0.999);
  await page.waitForTimeout(2500);
  const hits = [];
  for (let y = 470; y <= 740; y += 18) {
    for (let x = 700; x <= 1060; x += 18) {
      await page.mouse.move(x, y);
      await page.waitForTimeout(34);
      if (await page.$eval(".heart", (el) => el.classList.contains("is-hot"))) hits.push([x, y]);
    }
  }
  const c = hits.reduce((a, [x, y]) => [a[0] + x / hits.length, a[1] + y / hits.length], [0, 0]);
  page.bee = hits.length ? c.map(Math.round) : [895, 612];
  console.log(`bee at ${page.bee} from ${hits.length} hot points`);
  await page.mouse.move(1600, 1200);
}

/** glide in along `approach`, press the bee three times, drift out to `exit` */
async function pressBee(page, approach, exit) {
  const [bx, by] = page.bee;
  const taps = [[bx, by], [bx - 16, by + 8], [bx + 14, by - 6]];
  await page.mouse.move(...approach[0]);
  await trace(page, [...approach, taps[0]], 650);
  let at = taps[0];
  for (const tap of taps) {
    await trace(page, [at, tap], 260);
    at = tap;
    await page.waitForTimeout(250);
    await page.mouse.down();
    await page.waitForTimeout(380);
    await page.mouse.up();
    await page.waitForTimeout(1250);
  }
  await trace(page, [at, exit], 700);
  await page.waitForTimeout(500);
}

/**
 * Two-pass x264 at the bitrate that lands the clip at TARGET_MB: the whole
 * budget goes to the picture instead of a fixed CRF guessing at it.
 */
async function encode(dir, seconds, mp4) {
  const kbps = Math.floor((TARGET_MB * 8e6) / seconds / 1000);
  const base = [
    "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", `${dir}/list.txt`,
    "-vf", `fps=${FPS},scale=${W}:${H}:flags=lanczos,format=yuv420p`,
    "-c:v", "libx264", "-preset", "veryslow", "-tune", "film", "-profile:v", "high",
    "-b:v", `${kbps}k`, "-passlogfile", `${dir}/x264`, "-an",
  ];
  execFileSync(FFMPEG, [...base, "-pass", "1", "-f", "mp4", "/dev/null"]);
  execFileSync(FFMPEG, [...base, "-pass", "2", "-movflags", "+faststart", mp4]);
}

const CLIPS = {
  /** Element 1: the filmed bee leaves the footage and lands, rendered, on the blossom */
  flight: {
    hide: `${CHROME}, .heart, .heart-drop`,
    setup: (page) => park(page, "window", 0.26),
    /**
     * The footage is 25fps and the site slows the descent against scroll, so
     * a slow scrub through it steps a frame at a time and the bee jitters at
     * the edge. Through the film this runs the playhead at about real time
     * (~12s of footage per unit before 0.36, ~10s after), then slows for the
     * render's flight.
     */
    run: async (page) => {
      const log = await glide(page, "window", [
        [0, 0.26], [1.3, 0.36], [2.15, 0.44], [3.6, 0.6], [6.5, 0.86], [8.6, 0.999], [9.3, 0.999],
      ]);
      // the playhead only moves while the film owns the scroll
      let hold = 0, worst = 0;
      for (let i = 1; i < log.length && log[i][0] < 2.3; i++) {
        hold = log[i][1] === log[i - 1][1] ? hold + log[i][0] - log[i - 1][0] : 0;
        worst = Math.max(worst, hold);
      }
      console.log(`flight: longest film hold ${(worst * 1000).toFixed(0)}ms`);
    },
  },
  /** Element 2: the glass over the opening title, pressed, held and dragged */
  glass: {
    hide: ".cta, nextjs-portal",
    setup: async (page) => {
      await park(page, "window", 0);
      await page.mouse.move(260, 980);
    },
    run: async (page) => {
      await trace(page, [[260, 980], [620, 520], [1040, 470]], 900);
      await page.waitForTimeout(300);
      await page.mouse.down();
      await page.waitForTimeout(1100);
      await page.mouse.up();
      await page.waitForTimeout(900);
      await trace(page, [[1040, 470], [700, 640]], 600);
      await page.mouse.down();
      await page.waitForTimeout(400);
      await trace(page, [[700, 640], [480, 470], [820, 380], [1120, 620]], 1000);
      await page.mouse.up();
      await page.waitForTimeout(1100);
    },
  },
  /** Element 2, alternate: the perched bee tickled by a passing cursor */
  tickle: {
    hide: CHROME,
    setup: async (page) => {
      await park(page, "window", 0.999);
      await page.mouse.move(420, 980);
    },
    run: async (page) => {
      // where the perched bee sits at 1600×1200
      const [bx, by] = [895, 612];
      await trace(page, [[420, 980], [bx - 220, by + 150]], 900);
      await trace(page, [[bx - 220, by + 150], [bx, by]], 500);
      await page.waitForTimeout(1300);
      await trace(page, [[bx, by], [bx - 200, by + 120]], 350);
      await page.waitForTimeout(400);
      await trace(page, [[bx - 200, by + 120], [bx + 10, by - 6]], 300);
      await page.waitForTimeout(1600);
    },
  },
  /** Element 2, alternate: the perched bee pressed — a bloom, a wobble and a heart each time */
  "press-bee": {
    hide: CHROME,
    canvas: 3,
    glass: 4096,
    slow: 0.15,
    setup: findBee,
    run: (page) => pressBee(page, [[1240, 960], [1010, 720]], [1180, 900]),
  },
  /** The same presses, framed 2x closer: Chrome re-rasters the region, so it stays sharp */
  "press-bee-close": {
    hide: CHROME,
    canvas: 4,
    glass: 6144,
    slow: 0.0625,
    setup: findBee,
    zoom: (page) => ({ x: page.bee[0] - 420, y: page.bee[1] - 300, width: 800, height: 600, scale: 2 }),
    run: (page) => {
      const [bx, by] = page.bee;
      return pressBee(page, [[bx + 330, by + 260], [bx + 150, by + 120]], [bx + 300, by + 240]);
    },
  },
  /** Element 3: one block of writing scattering in, word by word */
  type: {
    hide: `${CHROME}, .heart, .heart-drop`,
    setup: (page) => park(page, "epilogue", 0.376),
    run: (page) => glide(page, "epilogue", [[0, 0.376], [2.6, 0.414], [5.2, 0.452], [6.8, 0.452]]),
  },
};

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--autoplay-policy=no-user-gesture-required"] });
await mkdir(OUT, { recursive: true });

for (const [name, clip] of Object.entries(CLIPS)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  const canvas = Number(opt("--canvas", clip.canvas ?? 0));
  const slow = Number(opt("--slow", clip.slow ?? 1));
  await page.addInitScript(CLOCK);
  if (canvas) await raiseResolution(page, canvas, Number(opt("--glass", clip.glass ?? 1024)));
  await page.goto(URL, { waitUntil: "networkidle" });
  await page.addStyleTag({
    content: `${clip.hide} { display: none !important } * { user-select: none !important }`,
  });
  await page.waitForTimeout(8000);
  if (canvas) {
    const px = await page.evaluate(() => Math.max(...[...document.querySelectorAll("canvas")].map((c) => c.width)));
    console.log(`${name}: canvas ${px}px wide`);
  }
  await clip.setup(page);
  await page.waitForTimeout(2500);

  const dir = `${OUT}/${name}-frames`;
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const cdp = await page.context().newCDPSession(page);
  if (clip.zoom) {
    const v = clip.zoom(page);
    const scrollY = await page.evaluate(() => scrollY);
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: W, height: H, deviceScaleFactor: DPR, mobile: false,
      viewport: { ...v, y: v.y + scrollY },
    });
    await page.waitForTimeout(800);
  }
  const frames = [];
  const writes = [];
  cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    const file = `${dir}/${String(frames.length).padStart(5, "0")}.jpg`;
    frames.push({ file, ts: metadata.timestamp });
    writes.push(writeFile(file, Buffer.from(data, "base64")));
    cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  if (slow !== 1) {
    await page.evaluate((k) => window.__clock(k), slow);
    await cdp.send("Animation.enable");
    await cdp.send("Animation.setPlaybackRate", { playbackRate: slow });
    pace = slow;
    const wait = page.waitForTimeout.bind(page);
    page.waitForTimeout = (ms) => wait(ms / slow);
  }
  await cdp.send("Page.startScreencast", {
    format: "jpeg", quality: 100, maxWidth: W * DPR, maxHeight: H * DPR, everyNthFrame: 1,
  });
  await page.waitForTimeout(300);
  await clip.run(page);
  await page.waitForTimeout(200);
  await cdp.send("Page.stopScreencast");
  await Promise.all(writes);
  await page.close();
  pace = 1;

  // screencast timestamps are wall clock; the clip runs on page time
  const list = frames
    .map((f, i) => {
      const next = frames[i + 1]?.ts ?? f.ts + 1 / 30 / slow;
      return `file '${f.file.split("/").pop()}'\nduration ${Math.max(0.001, (next - f.ts) * slow).toFixed(4)}`;
    })
    .join("\n");
  await writeFile(`${dir}/list.txt`, `${list}\nfile '${frames[frames.length - 1].file.split("/").pop()}'\n`);
  const seconds = (frames[frames.length - 1].ts - frames[0].ts) * slow;
  const mp4 = `${OUT}/${name}.mp4`;
  await encode(dir, seconds, mp4);
  console.log(`${name}: ${frames.length} frames over ${seconds.toFixed(1)}s (${(frames.length / seconds).toFixed(0)} fps per clip second) -> ${mp4}`);
}
await browser.close();
