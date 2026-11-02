"use client";

import { useEffect } from "react";
import { gsap } from "@/lib/gsap";
import { FILM, clamp, damp, filmTime } from "@/lib/glass";
import { landOf, smoothstep } from "@/lib/bee";
import { cueAt, handOverAt, relightAt, spinAt } from "@/lib/epilogue";
import { emitStageFrame, spawnBloom, stage } from "@/lib/stage-store";
import { perchTune } from "@/lib/anchors";

/**
 * The single rAF loop. It reads the pointer, drives the clip, samples the
 * film's own light, and publishes one frame of state; the scene and the
 * overlays only ever read what it wrote. GSAP owns the scrubbed scalars and
 * writes them into the same object, so there is exactly one source of truth
 * per frame.
 */
export function useGlassEngine(video: HTMLVideoElement | null) {
  useEffect(() => {
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    const coarse = matchMedia("(pointer: coarse)");

    const readEnv = () => {
      stage.reduced = media.matches;
      stage.coarse = coarse.matches;
      const mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
      stage.lowPower = mem < 4 || coarse.matches;
      document.documentElement.classList.toggle(
        "has-mark",
        !stage.coarse && !stage.reduced,
      );
    };
    readEnv();
    media.addEventListener("change", readEnv);
    coarse.addEventListener("change", readEnv);

    // A scrubbed flight is hard to inspect from the outside: everything the
    // scene does is one frame of a mutable object. Expose it while developing
    // so the stage can be questioned instead of guessed at.
    if (process.env.NODE_ENV !== "production") {
      const w = window as unknown as { stage: typeof stage; __perch: typeof perchTune };
      w.stage = stage;
      w.__perch = perchTune;
    }

    /* ── the clip: one gated seek in flight ────────────────────────────
     * Never `currentTime = p * duration` on every frame. One seek is allowed
     * out at a time; the next waits for `seeked`, and a 320ms watchdog frees
     * the gate if the decoder swallows the event. A half-frame deadband stops
     * the wheel's jitter from re-seeking the same frame. Once the clip can
     * play it is pulled into RAM as a blob, so a reverse scrub decodes from
     * memory instead of the network.
     */
    const film = video;
    let duration = 0;
    let seekBusy = false;
    let seekAt = 0;

    const onMeta = () => {
      duration = film?.duration || FILM.duration;
    };
    const onFrame = () => {
      seekBusy = false;
      stage.frameSerial++;
    };
    const onError = () => {
      seekBusy = false;
    };
    const onBuffer = () => {
      if (film?.buffered.length && film.duration) {
        stage.filmPct = Math.min(
          0.99,
          film.buffered.end(film.buffered.length - 1) / film.duration,
        );
      }
    };
    /*
     * The clip is fetched once, straight into RAM, and the decoder is handed
     * the blob. Streaming it into the element first and then fetching it
     * again for RAM downloaded every byte twice. The stream is only the
     * fallback: if the fetch fails, or the connection is slow enough that
     * the preloader's ceiling would lift before the blob lands, the element
     * streams the file as before and the blob swaps in under it later.
     */
    const src = stage.coarse ? "/video/bee-1100.mp4" : "/video/bee-1600.mp4";
    const pull = new AbortController();
    let streaming = false;
    const stream = () => {
      if (!film || streaming || stage.filmReady) return;
      streaming = true;
      film.src = src;
      film.load();
    };
    const adopt = (b: Blob) => {
      if (!film) return;
      const t = film.currentTime;
      film.src = URL.createObjectURL(b);
      film.load();
      film.addEventListener(
        "loadedmetadata",
        () => {
          stage.filmReady = true;
          stage.filmPct = 1;
          if (!streaming) return;
          try {
            film.currentTime = t;
          } catch {
            /* the next driven seek lands it */
          }
        },
        { once: true },
      );
    };
    const fetchOnce = async () => {
      const r = await fetch(src, { signal: pull.signal });
      if (!r.ok || !r.body) throw new Error(String(r.status));
      const total = Number(r.headers.get("content-length")) || 0;
      const reader = r.body.getReader();
      const parts: Uint8Array[] = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value);
        got += value.length;
        if (total && !streaming) stage.filmPct = Math.min(0.99, got / total);
      }
      return new Blob(parts as BlobPart[], { type: "video/mp4" });
    };
    const slowLine = window.setTimeout(stream, 6000);

    if (film) {
      film.addEventListener("loadedmetadata", onMeta);
      film.addEventListener("loadeddata", onFrame);
      film.addEventListener("seeked", onFrame);
      film.addEventListener("error", onError);
      film.addEventListener("progress", onBuffer);
      fetchOnce()
        .then((b) => {
          clearTimeout(slowLine);
          adopt(b);
        })
        .catch((e) => {
          if (!pull.signal.aborted) stream();
          return e;
        });
    }

    const driveClip = () => {
      if (!film || !duration || film.readyState < 1) return;
      const want = stage.reduced ? FILM.parkAt : filmTime(stage.filmT);
      const target = clamp(want, 0.02, duration - 0.05);
      if (!film.paused) film.pause();
      if (Math.abs(target - film.currentTime) < 0.021) return; // half a frame
      const stuck = seekBusy && performance.now() - seekAt > 320;
      if (!seekBusy || stuck) {
        seekBusy = true;
        seekAt = performance.now();
        try {
          film.currentTime = target;
        } catch {
          seekBusy = false;
        }
      }
    };

    /* ── pointer: raw target, damped into the published value ── */
    let targetX = 0;
    let targetY = 0;
    let lastX = 0;
    let lastY = 0;

    const place = (e: PointerEvent) => {
      targetX = (e.clientX / innerWidth) * 2 - 1;
      targetY = -((e.clientY / innerHeight) * 2 - 1);
      stage.rawX = targetX;
      stage.rawY = targetY;
    };
    const onMove = (e: PointerEvent) => {
      place(e);
      if (!stage.poked) stage.poked = true;
    };
    const onDown = (e: PointerEvent) => {
      // a tap places the pointer too — on touch this is the only placement
      place(e);
      stage.pressed = true;
      stage.tapSerial++;
      spawnBloom(targetX, targetY);
    };
    const onUp = () => {
      stage.pressed = false;
    };

    // The bee's wander waits for the visitor to stop scrolling. Lenis moves
    // the real window, so the native event is the honest signal.
    let lastScroll = performance.now();
    const onScroll = () => {
      lastScroll = performance.now();
    };

    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("pointerdown", onDown, { passive: true });
    addEventListener("pointerup", onUp, { passive: true });
    addEventListener("pointercancel", onUp, { passive: true });
    addEventListener("scroll", onScroll, { passive: true });

    /* ── the film's light ──────────────────────────────────────────────
     * The plate is the only daylight in the build, so the 3D has to be lit by
     * it or the join reads as a sticker. Whenever a new frame lands, the
     * video is drawn into a tiny offscreen canvas and averaged; the brightest
     * cell gives a key direction, so when the bee crosses the bright sky it
     * is rimmed from that side.
     */
    const LW = 16;
    const LH = 9;
    const probe = document.createElement("canvas");
    probe.width = LW;
    probe.height = LH;
    const ctx = probe.getContext("2d", { willReadFrequently: true });
    let sampledSerial = -1;
    const sampled = { r: 0.55, g: 0.72, b: 0.8, level: 0.5, kx: -0.2, ky: 0.1 };

    const sampleFilm = () => {
      if (!ctx || !video || video.readyState < 2) return;
      if (sampledSerial === stage.frameSerial) return;
      sampledSerial = stage.frameSerial;
      try {
        ctx.drawImage(video, 0, 0, LW, LH);
      } catch {
        return;
      }
      const { data } = ctx.getImageData(0, 0, LW, LH);
      let r = 0;
      let g = 0;
      let b = 0;
      let best = -1;
      let bx = 0;
      let by = 0;
      for (let y = 0; y < LH; y++) {
        for (let x = 0; x < LW; x++) {
          const p = (y * LW + x) * 4;
          r += data[p];
          g += data[p + 1];
          b += data[p + 2];
          const lum = data[p] * 0.21 + data[p + 1] * 0.72 + data[p + 2] * 0.07;
          if (lum > best) {
            best = lum;
            bx = x;
            by = y;
          }
        }
      }
      const count = LW * LH;
      sampled.r = r / count / 255;
      sampled.g = g / count / 255;
      sampled.b = b / count / 255;
      sampled.level = clamp(sampled.r * 0.21 + sampled.g * 0.72 + sampled.b * 0.07);
      sampled.kx = (bx / (LW - 1)) * 2 - 1;
      sampled.ky = -((by / (LH - 1)) * 2 - 1);
    };

    const root = document.documentElement.style;
    const publishLight = (dt: number) => {
      stage.lightR = damp(stage.lightR, sampled.r, 7, dt);
      stage.lightG = damp(stage.lightG, sampled.g, 7, dt);
      stage.lightB = damp(stage.lightB, sampled.b, 7, dt);
      stage.lightLevel = damp(stage.lightLevel, sampled.level, 7, dt);
      stage.keyX = damp(stage.keyX, sampled.kx, 4, dt);
      stage.keyY = damp(stage.keyY, sampled.ky, 4, dt);
      // hand the same light to CSS so the page glows with the plate
      root.setProperty("--film-r", String(Math.round(stage.lightR * 255)));
      root.setProperty("--film-g", String(Math.round(stage.lightG * 255)));
      root.setProperty("--film-b", String(Math.round(stage.lightB * 255)));
      root.setProperty("--film-level", stage.lightLevel.toFixed(3));
    };

    /* ── the loop ── */
    let prev = performance.now();

    const tick = () => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - prev) / 1000);
      prev = now;
      stage.dt = dt;
      stage.t = now / 1000;

      driveClip();

      const nx = damp(stage.px, targetX, 14, dt);
      const ny = damp(stage.py, targetY, 14, dt);
      const moved = Math.hypot(nx - lastX, ny - lastY) / Math.max(dt, 1e-4);
      lastX = nx;
      lastY = ny;
      stage.px = nx;
      stage.py = ny;
      stage.pSpeed = damp(stage.pSpeed, clamp(moved * 0.42, 0, 1.6), 9, dt);

      stage.land = landOf(stage.flight);
      stage.idle = (now - lastScroll) / 1000;

      // The epilogue, read off its one scrubbed scalar: which block, how far
      // through it, whether words are arriving, what the bee is cued to do.
      stage.cue = cueAt(stage.epi);
      // The room rearranges for the writing across the epilogue's lead —
      // once the landing is complete, before the first word — then holds.
      // Scrubbed, but through a short time constant, so a flick of the wheel
      // still moves the flower like a flower and not like a slide change.
      stage.handOver = damp(stage.handOver, handOverAt(stage.epi), 3.2, dt);
      // The blossom's turn on its stem rides the same short time constant.
      // Reduced motion keeps the flower facing the way it landed.
      stage.spin = stage.reduced ? 0 : damp(stage.spin, spinAt(stage.epi), 3.2, dt);
      // The light coming back for the writing: scrubbed, and softened the same
      // way unless motion is reduced, where it simply follows the scroll.
      const relight = relightAt(stage.epi);
      stage.relight = stage.reduced ? relight : damp(stage.relight, relight, 3.2, dt);

      /**
       * The sheet clears for the approach and the perch.
       *
       * This is the one moment the bee is meant to be the clearest thing on
       * screen — it has come through the glass at the visitor. The membrane
       * thins to nothing as the bee closes, and comes partly back once the
       * writing starts, so the scene the words sit over is still under glass
       * — but never so thick that the bee behind it goes soft again.
       */
      const perch = smoothstep(0.56, 0.88, stage.flight);
      stage.membraneOut = perch * (1 - 0.45 * stage.handOver);
      stage.glassIn = 1 - stage.membraneOut;

      // the stage is never covered now; the canvas never sleeps
      stage.covered = false;

      stage.act =
        stage.epi > 0
          ? "epilogue"
          : stage.land > 0.5
            ? "perch"
            : stage.flight > 0.02
              ? "return"
              : "film";

      sampleFilm();
      publishLight(dt);

      emitStageFrame();
    };

    gsap.ticker.add(tick);

    return () => {
      gsap.ticker.remove(tick);
      media.removeEventListener("change", readEnv);
      coarse.removeEventListener("change", readEnv);
      removeEventListener("pointermove", onMove);
      removeEventListener("pointerdown", onDown);
      removeEventListener("pointerup", onUp);
      removeEventListener("pointercancel", onUp);
      removeEventListener("scroll", onScroll);
      pull.abort();
      clearTimeout(slowLine);
      if (film) {
        film.removeEventListener("loadedmetadata", onMeta);
        film.removeEventListener("loadeddata", onFrame);
        film.removeEventListener("seeked", onFrame);
        film.removeEventListener("error", onError);
        film.removeEventListener("progress", onBuffer);
      }
    };
  }, [video]);
}
