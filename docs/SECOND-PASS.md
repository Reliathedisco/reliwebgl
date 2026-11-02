# Bloomwake — second pass

Date: 2026-09-01. Reference engine: `~/.cursor/skills/handoff-gold`.

## The four asks

| Ask | State |
|---|---|
| The bee falls out of frame naturally | Done. The plate is legible through the glass now, the crop is pinned to the exit corner, and the last 1.38s of the clip scrubs 2.2× slower so the descent can be watched. |
| No glitches when it lands | Done. The perch is an empty inside the blossom's swaying group; position, rotation and scale blend onto it over flight 0.76→0.985. The glass no longer slides out of frame; it thins. Wings sweep back at rest. |
| The site is slow | Done. One keyframe per clip → one every six frames; gated seek + blob buffer; models 13.2MB → 2.4MB; no CDN HDR; the film only uploads a frame when one has landed; the canvas sleeps once the page covers it; Lenis lerp 0.11 with a direct scrub. |
| Title in the middle, big, same face | Done. Centred, widest line fitted to 86vw after the face is down, Grofler Piscaro with the italic swap, a veil under it that lifts by 16% of the runway. |

## Measured

| | Before | After |
|---|---|---|
| Keyframes in the 142-frame clip | 1 (VP9 chosen first; 2 in the h264) | 24 |
| Seek latency, median / worst of 12 | 50ms / 85ms (webm) | 5ms / 11ms |
| Bee | 189,794 tris, 7.7MB, 3×2048 JPEG | 79,580 tris, 1.17MB, 3×1024 WebP |
| Blossom | 287,624 tris, 5.4MB | 145,776 tris, 1.2MB |
| External requests | 1 (1k HDR from raw.githack.com) | 0 |
| Glass buffer / roughness / samples | 384px / 0.26 / 6 | 1024px / 0.07 / 4 |
| Video frame upload | every render | only on `seeked` |
| Scroll smoothing | Lenis 1.05s + scrub 0.6s | lerp 0.11 + direct scrub |
| Grain layer | soft-light blend, 4× viewport | normal blend, 1.4× viewport |
| Frame rate (system Chrome, headless, DPR 2) | not measured | 60 at every stop |

Headless GPU numbers are indicative; a handset pass is still owed.

## What changed, by file

- `_tools/encode-dense.mjs` — 1600 + 1100 h264, `-g 6 -keyint_min 6 -sc_threshold 0`. WebM retired (VP9 seeks were the slowest path and Chrome picked it first).
- `_tools/slim.mjs` — meshopt simplify + WebP 1024. Originals in `_tools/work/heavy/`.
- `lib/glass.ts` — GLASS (clear water, 1024 buffer, `clear` state), FILM (`slowFrom`, `fastShare`, `anchorX`, `edgeMargin`, `parkAt`), RUNWAY, `filmTime()`.
- `lib/bee.ts` — PATH/ATTITUDE tails retuned, PERCH (blossom-local), LAND window, wing `restSweep`, 7.5Hz beat.
- `lib/anchors.ts` — the perch empty and `perchTune` (live via `window.__perch`, marker via `?perch`).
- `hooks/use-glass-engine.ts` — gated seek (one in flight, 320ms watchdog, half-frame deadband), blob buffer, `frameSerial`, light sampled once per landed frame, `covered`.
- `hooks/use-stage-timeline.ts` — `scrub: true`, RUNWAY constants, reduced-motion park.
- `components/scene/film.tsx` — VideoTexture with its poll switched off; crop pinned to the exit corner.
- `components/scene/membrane.tsx` — never translates; thins for the perch; no environment reflection, specular 0.08.
- `components/scene/blossom.tsx` — carries the perch; matte petals; grows on narrow frames.
- `components/scene/bee.tsx` — landing blends onto the perch's world transform; wings sweep back; grows on narrow frames.
- `components/scene/lighting.tsx` — three Lightformers rendered once, no network.
- `components/scene/stage.tsx` — engine picks the encode; canvas sleeps when covered; dpr cap 1.75.
- `components/sections/hero.tsx`, `components/type/rail.tsx` — centred fitted title (`fit`, `align`), veil.
- `components/motion/smooth-scroll.tsx` — lerp 0.11, anchors.
- `app/globals.css` — grain on normal blend; touch runway 300vh; reduced runway 110vh; `overflow-x: hidden` on body.
- `qa/walkthrough.mjs`, `qa/perch.mjs` — system-Chrome QA with seek bench, DPR and mode flags.

## Gotchas that bit

- `new THREE.Texture(video)` renders black: three allocates non-video textures with `texStorage2D` from `image.width`, which is 0 on a video element. Use `VideoTexture` and no-op its `update`.
- The in-app browser pane throttles rAF when hidden; measure through system Chrome (`channel: "chrome"`).
- The crumpled petal look is the Meshy scan, not decimation — the untouched 288k model shows the same creases once the glass is clear. Matte material helps; a retopo would fix it.
- Next infers the wrong workspace from `~/package.json`; root is pinned in `next.config.ts`.

## Fourth pass — the window (the note with the QuickTime example)

The seam is now the Handoff mechanic, done inside the WebGL scene: **the plate racks down to a window and the bee comes out of its bottom edge into the page.**

- `CARD` (lib/glass.ts): full-bleed racks to a 0.62 vw window (0.92 on narrow frames) over hero progress 0.16→0.30 on the `rack` ease — the one eased value on the scrubbed timeline — about a point at 42% of the height. The page ground appears around it; the whole thing stays under the glass.
- The film plane moved from z −2.2 to **z −1.0, in front of the depth the render starts at (−1.5)**. The plane is the card: it hides the render until the bee crosses its bottom edge. No DOM card, no crossfade, no cut.
- The plane's geometry shows only the top **94%** of the frame (`CARD.cropY`, top-anchored UVs), so the window's bottom edge cuts the clip at video y = 0.94 — the line the filmed bee runs into. Portrait viewports would otherwise show the whole frame with the filmed bee still inside while the render is already out.
- Sync frame 5.04 s, bee at video (0.124, 0.902), 0.086 wide, descending at 0.95 frame-heights/s with −0.13 frame-widths/s drift. `filmMap` (lib/anchors.ts) publishes the plane's live group transform every frame, so the render is placed on the pixel the plate paints at any window shape and any point of the rack.
- `seamSeconds()`: the render runs along the footage's line at exactly the footage's scroll rate for the first quarter of `SEAM.span` (the crossing), then decelerates to a stop with velocity continuous at the join, and blends onto the return path. Rate is derived from the timeline constants (`FILM_RATE`), so retuning the runway cannot desync the crossing.
- `qa/seam.mjs` is now a line, not a pair: two plate frames before the sync give position and velocity per unit of scroll; a frame after the crossing gives the render; the render sits within 8–10 px in x and 5–16 px in y of where the line predicts on desktop aspects, length ratio 1.00. (On the phone the plate-velocity estimate is noisy — the mask catches stamens — so its row is indicative only.)
- The window's edges have to read straight. Three things were bending them: the membrane's idle swell (0.02 → 0.004), the transmission material's own noise warp (`distortion` 0.08 → 0.012), and a dent the sheet carried at the viewport centre before the visitor had ever moved the pointer (the pointer target starts at 0,0). The dent is now gated on the first real pointer move; the glass is thinner at rest (0.34).
- Title leaves by 16% of the runway, before the rack begins.

## Third pass — the list, done

1. **A true seam.** Superseded by the fourth pass above (the earlier version was a hidden cut under the render; the window version needs no cut).
2. **Softer petals.** `_tools/smooth-petals.mjs` runs weighted Laplacian smoothing on the petal sheet (COLOR_0 flex/thin fields spare the stem and stamens), six iterations at λ 0.55, then slims. The creases are gone from the perched frame; the filaments are untouched. 198k tris, 1.46 MB.
3. **Handset pass.** Still not done — needs a real iPhone. Phone viewport is covered by `--mode mobile` and the seam proof includes 390×844.
4. **Honest preloader.** The bar is 55% loaders + 45% clip buffered fraction (`stage.filmPct` / `filmReady`); it only reaches 100 once the blob is in RAM. 6.5 s ceiling unchanged.
5. **The perch poke.** Two halves. The membrane loses poke weight within a radius of the perch once the bee has landed (`gain[k]` per trail sample), so the sheet goes firm over it. And the bee answers: crossing into its space, or pressing on it, triggers a flinch — wings open and beat at rest opacity, antennae flick back, body crouches, abdomen curls — that damps out over half a second. `qa/poke.mjs` shoots rest, flinch, settled, press.
6. **Share image.** `qa/og.mjs` renders the reduced-motion layout (perched bee, film parked, title centred) at 1200×630 with the chrome hidden → `public/og.jpg`; `layout.tsx` points OpenGraph and Twitter at it.
7. **Ship.** `next build` passes: `/` 161 kB, 264 kB first load, static. Deploy to Vercel is the one step left — it needs a project and `NEXT_PUBLIC_SITE_URL`.

## Still open

- Handset pass on a real iPhone (Safari seek behaviour).
- A proper retopo of the blossom if the softened scan is not enough.
- Vercel deploy + the walkthrough against the deployed URL.

## Run

```
npm run dev                       # localhost:8850
node qa/walkthrough.mjs --bench   # desktop, seek benchmark
node qa/walkthrough.mjs --mode mobile --out qa/shots-mobile
node qa/walkthrough.mjs --mode reduced --out qa/shots-reduced
node qa/walkthrough.mjs --dpr 2 --out qa/shots-dpr2
node qa/perch.mjs                 # perch candidates with the marker on
node qa/seam.mjs                  # plate line vs render after the crossing, four aspects
node qa/poke.mjs                  # perch flinch + press
node qa/og.mjs                    # regenerate public/og.jpg
```
