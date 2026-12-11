# Reli Studio — reliwebgl.com

Source for [reliwebgl.com](https://reliwebgl.com), the portfolio site of Shirrel Ziv (Reli Studio). Awwwards Honorable Mention.

A filmed bee flies out of a window and becomes a real-time 3D bee that lands on a blossom as you scroll. The footage and the 3D scene hand off at a synced frame, and the whole sequence is driven by scroll.

Designed and built by Shirrel Ziv.

## Stack

- Next.js 15, React 19, TypeScript
- Three.js with React Three Fiber and drei
- GSAP ScrollTrigger and Lenis for the scroll choreography
- Blender, meshopt and Draco for the 3D assets
- Deployed on Vercel

## Where things are

- `components/scene/` — the 3D stage: bee, blossom, film plane, lighting, wing material
- `hooks/use-stage-timeline.ts`, `hooks/use-glass-engine.ts` — the scroll timeline and the video/glass handoff
- `lib/` — flight path, perch, glass and film settings, shaders
- `_tools/` — asset pipeline scripts (decimation, encoding, tracking)
- `qa/` — capture scripts used to check frames and performance
- `docs/SECOND-PASS.md` — notes and measurements from the performance pass

## Not included

The display font (Grofler Piscaro) and the stock bee footage are licensed and aren't redistributed here. To run locally, add your own font files to `public/fonts/` and clips to `public/video/` with the same names.

```
npm install
npm run dev
```
