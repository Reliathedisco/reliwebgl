"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { stage } from "@/lib/stage-store";

/** frames drawn under the preloader before it may lift */
const WARM_FRAMES = 10;

/**
 * Mounts only once everything in the scene's Suspense boundary has loaded,
 * which is the moment every shader compiles and every texture uploads. The
 * first frames after that are the expensive ones; left alone they land on
 * the preloader's lift and the reveal stutters. Counting a few rendered
 * frames first lets that work finish while the screen is still covered.
 */
export function Warm() {
  const frames = useRef(0);
  useFrame(() => {
    if (stage.sceneWarm) return;
    if (++frames.current >= WARM_FRAMES) stage.sceneWarm = true;
  });
  return null;
}
