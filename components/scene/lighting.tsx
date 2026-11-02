"use client";

import { useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import * as THREE from "three";
import { lerp } from "@/lib/glass";
import { stage } from "@/lib/stage-store";

/**
 * Lit by the film.
 *
 * Every frame the engine averages the plate down to a colour, a level and a
 * direction. The key light takes that colour and swings to where the bright
 * part of the frame actually is, so when the bee crosses open sky it picks up
 * a cool rim from the same side the sky is on. The fill is the warm near-black
 * page bouncing back — which is what keeps the render sitting in this site
 * rather than floating on top of it.
 *
 * The environment is built here, not fetched: four panels rendered once into
 * a small cubemap — sky above, a sun-side card, a narrow window for the wings
 * to streak in, the warm page below. The
 * previous build pulled a 1k HDR from a public CDN on every visit, and the
 * model waited on it.
 */
export function Lighting() {
  const key = useRef<THREE.DirectionalLight>(null);
  const rim = useRef<THREE.DirectionalLight>(null);
  const ambient = useRef<THREE.AmbientLight>(null);
  const c = useRef(new THREE.Color());

  useFrame((state) => {
    const { lightR, lightG, lightB, lightLevel, keyX, keyY, relight } = stage;

    // the room's reflections come up with the relight, for the writing
    state.scene.environmentIntensity = lerp(0.3, 0.6, relight);

    if (key.current) {
      key.current.color.setRGB(
        lerp(1, lightR, 0.72),
        lerp(1, lightG, 0.72),
        lerp(1, lightB, 0.72),
      );
      key.current.intensity = lerp(0.8, 2.6, lightLevel);
      key.current.position.set(keyX * 5 + 1.5, keyY * 3 + 3.4, 4.2);
    }

    if (rim.current) {
      // the rim comes from behind the plate, so it reads as the sky itself
      // and once the plate is gone and the writing is up, it warms and holds
      // a floor, so the silhouettes stay drawn against the dark
      rim.current.color.setRGB(
        lerp(lightR * 1.1, 1, relight * 0.6),
        lerp(lightG * 1.08, 0.86, relight * 0.6),
        lerp(Math.min(1, lightB * 1.2), 0.66, relight * 0.6),
      );
      rim.current.intensity = lerp(0.3, 2.6, lightLevel) + relight * 1.1;
      rim.current.position.set(-keyX * 4 - 2, keyY * 2 - 1.2, -3.6);
    }

    if (ambient.current) {
      ambient.current.color.copy(
        c.current.setRGB(lightR * 0.7 + 0.06, lightG * 0.66 + 0.05, lightB * 0.6 + 0.04),
      );
      ambient.current.intensity = lerp(0.35, 1.15, lightLevel);
    }
  });

  return (
    <>
      <ambientLight ref={ambient} intensity={0.6} />
      <directionalLight ref={key} position={[2, 4, 4]} intensity={2.4} />
      <directionalLight ref={rim} position={[-3, -1, -4]} intensity={1.4} />
      {/* a low warm bounce standing in for the page's own ground */}
      <directionalLight position={[0, -4, 1.5]} intensity={0.5} color="#c2622b" />
      <Environment resolution={128} frames={1} environmentIntensity={0.3}>
        <Lightformer
          form="rect"
          intensity={1.1}
          color="#a9dcef"
          position={[0, 6, -4]}
          rotation-x={Math.PI / 2}
          scale={[14, 10, 1]}
        />
        <Lightformer
          form="circle"
          intensity={0.5}
          color="#fff3df"
          position={[5, 3, 4]}
          scale={[3.5, 3.5, 1]}
        />
        {/* a tall narrow window: the crisp streak the wings reflect */}
        <Lightformer
          form="rect"
          intensity={1.6}
          color="#fff6ea"
          position={[-4.5, 1.5, 2.5]}
          rotation-y={Math.PI / 2.6}
          scale={[0.5, 7, 1]}
        />
        <Lightformer
          form="rect"
          intensity={0.5}
          color="#c2622b"
          position={[0, -5, 0]}
          rotation-x={-Math.PI / 2}
          scale={[14, 14, 1]}
        />
      </Environment>
    </>
  );
}
