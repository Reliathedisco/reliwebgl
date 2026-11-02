"use client";

import { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import {
  BLOOM_LIFETIME,
  BLOOM_POOL,
  BLOOM_SATELLITES,
  BLOOM_Z,
  clamp,
} from "@/lib/glass";
import { bloomSeeds, reapBlooms, stage } from "@/lib/stage-store";

/**
 * The toy. A click develops an organism into existence at the pointer: it
 * knots, opens with a slight overshoot, holds for a beat, then destabilises
 * and dissolves — about nine tenths of a second, start to finish. Pieces peel
 * off as soft puffs that inherit its direction, expand and go.
 *
 * Not a particle burst and not glitter: the same glass as everything else,
 * just lighter and more biological. Rapid clicks leave several alive at once
 * at different points in their lives.
 */
export function Blooms() {
  const { camera, viewport } = useThree();
  const group = useRef<THREE.Group>(null);
  const bodies = useRef<(THREE.Mesh | null)[]>([]);
  const puffs = useRef<(THREE.Mesh | null)[]>([]);

  const extent = useMemo(() => {
    const v = viewport.getCurrentViewport(camera, [0, 0, BLOOM_Z]);
    return { w: v.width / 2, h: v.height / 2 };
  }, [camera, viewport]);

  const layout = useMemo(
    () =>
      Array.from({ length: BLOOM_POOL * BLOOM_SATELLITES }, (_, k) => ({
        angle: ((k % BLOOM_SATELLITES) / BLOOM_SATELLITES) * Math.PI * 2 + k * 0.31,
        spread: 0.5 + ((k * 37) % 10) / 22,
      })),
    [],
  );

  useFrame(() => {
    if (!group.current) return;
    reapBlooms(BLOOM_LIFETIME);
    const seeds = bloomSeeds();
    const now = performance.now();
    group.current.visible = !stage.reduced && stage.glassIn > 0.02;

    for (let i = 0; i < BLOOM_POOL; i++) {
      const body = bodies.current[i];
      if (!body) continue;
      const seed = seeds[i];

      if (!seed) {
        body.visible = false;
        for (let j = 0; j < BLOOM_SATELLITES; j++) {
          const puff = puffs.current[i * BLOOM_SATELLITES + j];
          if (puff) puff.visible = false;
        }
        continue;
      }

      const age = clamp((now - seed.born) / BLOOM_LIFETIME);
      const x = seed.x * extent.w;
      const y = seed.y * extent.h;

      // opens to 0.47 with overshoot, a brief peak, collapse from 0.72
      const birth = clamp(age / 0.47);
      const open = 1.08 * Math.sin(birth * Math.PI * 0.5) - 0.08 * birth;
      const death = clamp((age - 0.72) / 0.28);
      const scale = Math.max(0.0001, (open - death * 0.34) * 0.085);
      const alpha = (1 - death) * clamp(birth * 1.6);

      body.visible = alpha > 0.01;
      body.position.set(x, y, BLOOM_Z);
      // unstable at birth, calm at the peak, unstable again on the way out
      const wobble = (1 - birth) * 0.3 + death * 0.4;
      body.scale.set(scale * (1 + wobble * 0.5), scale * (1 - wobble * 0.34), scale);
      body.rotation.set(age * 1.6, age * 2.3, age * 0.9);
      (body.material as THREE.MeshPhysicalMaterial).opacity = alpha * 0.72;

      for (let j = 0; j < BLOOM_SATELLITES; j++) {
        const k = i * BLOOM_SATELLITES + j;
        const puff = puffs.current[k];
        if (!puff) continue;
        const travel = clamp((age - 0.24) / 0.6);
        const pAlpha = alpha * (1 - travel) * 0.55;
        puff.visible = pAlpha > 0.01;
        puff.position.set(
          x + Math.cos(layout[k].angle) * travel * layout[k].spread * 0.38,
          y + Math.sin(layout[k].angle) * travel * layout[k].spread * 0.26 + travel * 0.05,
          BLOOM_Z + 0.02,
        );
        puff.scale.setScalar(Math.max(0.0001, scale * (0.24 + travel * 0.5)));
        (puff.material as THREE.MeshPhysicalMaterial).opacity = pAlpha;
      }
    }
  });

  return (
    <group ref={group} visible={false}>
      {Array.from({ length: BLOOM_POOL }, (_, i) => (
        <mesh
          key={`body-${i}`}
          ref={(el) => {
            bodies.current[i] = el;
          }}
          visible={false}
        >
          <icosahedronGeometry args={[1, 3]} />
          <meshPhysicalMaterial
            transparent
            opacity={0}
            depthWrite={false}
            roughness={0.12}
            metalness={0}
            clearcoat={1}
            clearcoatRoughness={0.08}
            iridescence={1}
            iridescenceIOR={1.32}
            iridescenceThicknessRange={[120, 560]}
            color="#f2eefb"
          />
        </mesh>
      ))}
      {Array.from({ length: BLOOM_POOL * BLOOM_SATELLITES }, (_, k) => (
        <mesh
          key={`puff-${k}`}
          ref={(el) => {
            puffs.current[k] = el;
          }}
          visible={false}
        >
          <icosahedronGeometry args={[1, 2]} />
          <meshPhysicalMaterial
            transparent
            opacity={0}
            depthWrite={false}
            roughness={0.2}
            metalness={0}
            clearcoat={1}
            iridescence={1}
            iridescenceIOR={1.28}
            color="#f6f3fd"
          />
        </mesh>
      ))}
    </group>
  );
}
