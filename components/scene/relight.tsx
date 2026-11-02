"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { anchors } from "@/lib/anchors";
import { stage } from "@/lib/stage-store";

/**
 * The light that comes back for the writing.
 *
 * The veil dims the room once the words begin, and with it the flower and
 * the bee. As the first block arrives, a warm spot comes up from the
 * writing's side — upper left, in front — and follows the perch, so the pair
 * stand out lit behind the type instead of sinking into the veil.
 *
 * It is always mounted at zero, not added when needed: a light joining the
 * scene mid-scroll would recompile every lit material on the stage.
 */
const OFFSET = new THREE.Vector3(-1.8, 2.3, 2.8);
const PEAK = 3.2;

export function Relight() {
  const spot = useRef<THREE.SpotLight>(null);
  const target = useMemo(() => new THREE.Object3D(), []);
  const at = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    if (spot.current) spot.current.target = target;
  }, [target]);

  useFrame(() => {
    const light = spot.current;
    if (!light) return;
    // intensity only — toggling visibility changes the light count, and that
    // recompiles too
    light.intensity = stage.relight * PEAK;
    if (stage.relight < 0.001 || !anchors.perch) return;
    anchors.perch.getWorldPosition(at);
    target.position.copy(at);
    light.position.copy(at).add(OFFSET);
  });

  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={spot}
        color="#ffd6a6"
        intensity={0}
        angle={0.5}
        penumbra={1}
        decay={0}
        distance={12}
      />
    </>
  );
}
