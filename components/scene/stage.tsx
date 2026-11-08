"use client";

import { Suspense, useEffect, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { AdaptiveDpr, Preload } from "@react-three/drei";
import { useGlassEngine } from "@/hooks/use-glass-engine";
import { onStageFrame, stage } from "@/lib/stage-store";
import { Film } from "./film";
import { Lighting } from "./lighting";
import { Relight } from "./relight";
import { Membrane } from "./membrane";
import { Blooms } from "./blooms";
import { Bee } from "./bee";
import { Blossom } from "./blossom";
import { Warm } from "./warm";

/**
 * The whole world, in one canvas, fixed behind the page.
 *
 * Pointer events belong to the document: the canvas never sits in the hit
 * path, so links stay clickable and the engine reads the pointer off the
 * window instead. Z-order is film at the back, the bee and the blossom in
 * front of it, the membrane over both, and the page's own type above
 * everything in the DOM.
 */
export function Stage() {
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [awake, setAwake] = useState(true);
  // phones cap lower: a 3x screen at 1.75 is a lot of fill for a small GPU
  const [maxDpr] = useState(() => (matchMedia("(pointer: coarse)").matches ? 1.5 : 1.75));

  useGlassEngine(video);

  // Once the page has climbed all the way over the stage the canvas sleeps.
  // A fixed element always intersects the viewport, so this is read off the
  // hand-over scalar rather than an observer; it wakes on the way back up.
  useEffect(
    () =>
      onStageFrame(() => {
        const wake = !stage.covered;
        setAwake((prev) => (prev === wake ? prev : wake));
      }),
    [],
  );

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-10">
      {/* The plate lives in the 3D scene as a texture; this element is only
          the decoder, and the sampler the engine reads its light from. The
          engine picks the encode for the pointer and buffers it into RAM. */}
      <video
        ref={setVideo}
        className="sr-only"
        muted
        playsInline
        preload="auto"
        crossOrigin="anonymous"
        poster="/video/poster.jpg"
      />

      <Canvas
        frameloop={awake ? "always" : "never"}
        dpr={[1, maxDpr]}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
        }}
        camera={{ position: [0, 0, 5], fov: 40, near: 0.1, far: 60 }}
      >
        <Suspense fallback={null}>
          <Lighting />
          <Relight />
          <Film video={video} />
          <Blossom />
          <Bee />
          <Membrane />
          <Blooms />
          <Preload all />
          <Warm />
        </Suspense>
        <AdaptiveDpr pixelated={false} />
      </Canvas>
    </div>
  );
}
