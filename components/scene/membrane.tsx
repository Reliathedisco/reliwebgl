"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { MeshTransmissionMaterial } from "@react-three/drei";
import * as THREE from "three";
import {
  DAMPING,
  DEPTH,
  GLASS,
  MEMBRANE_Z,
  PRESS_GAIN,
  REACH,
  SEGMENTS,
  STIFFNESS,
  TRAIL_LAG,
  TRAIL_WEIGHT,
  clamp,
  lerp,
  smoothstep as smoothstepN,
} from "@/lib/glass";
import { stage } from "@/lib/stage-store";
import { anchors } from "@/lib/anchors";

type Transmission = THREE.MeshPhysicalMaterial & {
  chromaticAberration: number;
  anisotropicBlur: number;
};

/**
 * The site under glass.
 *
 * This is a real height field on real geometry, not a disc in a shader. The
 * pointer presses a depression whose displaced volume bulges back out as a
 * rim, the surface trails behind the cursor on three lagged samples, and
 * letting go rebounds and jiggles before it settles. The centre goes clear
 * because the sheet is physically thin and facing camera there — there is no
 * mask following the mouse, and a magnifying glass is exactly what this must
 * not become.
 *
 * The sheet never moves. For the perch it thins until it is not there — a
 * material property, not a transform and not a fade — and thickens back as
 * the page climbs over the stage. A pane sliding out of frame was a visible
 * band crossing the bee at the one moment it needed to be clean.
 */
export function Membrane() {
  const { camera, viewport } = useThree();
  const mesh = useRef<THREE.Mesh>(null);

  // Sized at the sheet's own depth, with margin so the edges never show.
  const size = useMemo(() => {
    const v = viewport.getCurrentViewport(camera, [0, 0, MEMBRANE_Z]);
    return { w: v.width * 1.25, h: v.height * 1.25 };
  }, [camera, viewport]);

  const backdrop = useMemo(() => new THREE.Color(GLASS.backdrop), []);

  const geometry = useMemo(
    () => new THREE.PlaneGeometry(size.w, size.h, SEGMENTS, SEGMENTS),
    [size.w, size.h],
  );

  const sim = useMemo(() => {
    const count = (SEGMENTS + 1) * (SEGMENTS + 1);
    return {
      z: new Float32Array(count),
      v: new Float32Array(count),
      rest: new Float32Array(geometry.attributes.position.array),
    };
  }, [geometry]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  const trail = useRef([
    { x: 0, y: 0, weight: TRAIL_WEIGHT[0] },
    { x: 0, y: 0, weight: TRAIL_WEIGHT[1] },
    { x: 0, y: 0, weight: TRAIL_WEIGHT[2] },
  ]);
  const perchNdc = useMemo(() => new THREE.Vector3(), []);
  const gain = useMemo(() => [1, 1, 1], []);

  useFrame(() => {
    if (!mesh.current) return;

    // Touch never gets a membrane it cannot resolve, and reduced motion cuts
    // it outright — in both cases the stage below is simply clear.
    const live = !stage.coarse && !stage.reduced && !stage.covered;
    mesh.current.visible = live;
    if (!live) return;

    const half = { w: size.w / 2 / 1.25, h: size.h / 2 / 1.25 };
    const head = { x: stage.px * half.w, y: stage.py * half.h };
    const t = trail.current;
    t[0].x += (head.x - t[0].x) * TRAIL_LAG[0];
    t[0].y += (head.y - t[0].y) * TRAIL_LAG[0];
    t[1].x += (t[0].x - t[1].x) * TRAIL_LAG[1];
    t[1].y += (t[0].y - t[1].y) * TRAIL_LAG[1];
    t[2].x += (t[1].x - t[2].x) * TRAIL_LAG[2];
    t[2].y += (t[1].y - t[2].y) * TRAIL_LAG[2];

    const out = stage.membraneOut;
    // No dent until the visitor has actually moved the pointer: before that
    // the pointer target sits at the centre of the window, and a sheet
    // dented there bends the plate's straight edges for no reason. Pokes
    // still land on the cleared sheet — shallower, so the perched bee is
    // never bent double by a passing cursor.
    const depth = stage.poked
      ? DEPTH * (stage.pressed ? PRESS_GAIN : 1) * (1 - out * 0.55)
      : 0;

    // Once the bee is standing on the flower, the sheet over it goes firm:
    // each poke sample loses its weight inside a radius of the perch, so the
    // cursor can cross the bee without folding it. The bee answers instead.
    gain[0] = gain[1] = gain[2] = 1;
    const perchAnchor = anchors.perch;
    if (perchAnchor && stage.land > 0.5) {
      perchAnchor.getWorldPosition(perchNdc).project(camera);
      const ax = perchNdc.x * half.w;
      const ay = perchNdc.y * half.h;
      for (let k = 0; k < 3; k++) {
        const d = Math.hypot(t[k].x - ax, t[k].y - ay);
        gain[k] = smoothstepN(0.55, 1.2, d) * stage.land + (1 - stage.land);
      }
    }
    const reachSq = REACH * REACH;
    /**
     * The rim term is three times wider than the dip, so it is still carrying
     * real weight well past the dip's own falloff. Cut the loop where the dip
     * ends and the sheet gets a hard ring stamped into it at that radius —
     * which catches the light as a bright sliver, not a rim. Carry both terms
     * out to where the wider one has genuinely died. At forty-four segments
     * the extra vertices inside the radius cost nothing.
     */
    const cutSq = reachSq * 20;

    const pos = geometry.attributes.position;
    const arr = pos.array as Float32Array;
    const { z, v, rest } = sim;

    // An untouched sheet still is a dead sheet. A pair of slow, mismatched
    // travelling swells keeps it alive under its own weight before anyone
    // has touched it, and fades back as soon as someone does. Kept small:
    // once the plate is a window, a swell this size bends its straight
    // edges into waves, and the window has to read as a window.
    const idle = 0.004 * (1 - out) * (1 - clamp(stage.pSpeed * 0.8));
    const tt = stage.t;

    for (let i = 0, p = 0; i < z.length; i++, p += 3) {
      const vx = rest[p];
      const vy = rest[p + 1];

      let force =
        idle *
        (Math.sin(vx * 0.7 + tt * 0.42) * Math.cos(vy * 0.55 - tt * 0.31) +
          0.6 * Math.sin(vx * 0.31 - vy * 0.44 + tt * 0.23));

      for (let k = 0; k < 3; k++) {
        const dx = vx - t[k].x;
        const dy = vy - t[k].y;
        const d2 = dx * dx + dy * dy;
        if (d2 > cutSq) continue;
        const g = Math.exp(-d2 / reachSq);
        // A dip minus a wider, shallower dip: the volume the poke displaces
        // has to go somewhere, and it goes up as the rim.
        force -= depth * t[k].weight * gain[k] * (g - 0.34 * Math.exp(-d2 / (reachSq * 3.2)));
      }

      v[i] += (force - z[i]) * STIFFNESS;
      v[i] *= DAMPING;
      z[i] += v[i];
      arr[p + 2] = z[i];
    }

    pos.needsUpdate = true;
    geometry.computeVertexNormals();

    // Thins as the visitor leans on it, clouds back over as it recovers —
    // and thins to nothing for the perch.
    const engaged = clamp(stage.pSpeed * 0.4 + (stage.pressed ? 0.5 : 0));
    const m = mesh.current.material as Transmission;
    m.roughness = lerp(
      lerp(GLASS.roughnessRest, GLASS.roughnessPressed, engaged),
      GLASS.clear.roughness,
      out,
    );
    m.thickness = lerp(
      lerp(GLASS.thicknessRest, GLASS.thicknessPressed, engaged),
      GLASS.clear.thickness,
      out,
    );
    m.chromaticAberration = lerp(
      GLASS.chromaticAberration,
      GLASS.clear.chromaticAberration,
      out,
    );
    m.anisotropicBlur = lerp(GLASS.anisotropicBlur, GLASS.clear.anisotropicBlur, out);
  });

  return (
    <mesh
      ref={mesh}
      geometry={geometry}
      position={[0, 0, MEMBRANE_Z]}
      renderOrder={2}
      visible={false}
    >
      <MeshTransmissionMaterial
        transparent
        background={backdrop}
        samples={GLASS.samples}
        resolution={stage.lowPower ? GLASS.resolutionLow : GLASS.resolution}
        transmission={GLASS.transmission}
        thickness={GLASS.thicknessRest}
        roughness={GLASS.roughnessRest}
        ior={GLASS.ior}
        chromaticAberration={GLASS.chromaticAberration}
        anisotropicBlur={GLASS.anisotropicBlur}
        distortion={GLASS.distortion}
        distortionScale={GLASS.distortionScale}
        temporalDistortion={GLASS.temporalDistortion}
        color={GLASS.color}
        attenuationColor={GLASS.attenuationColor}
        attenuationDistance={GLASS.attenuationDistance}
        envMapIntensity={0}
        specularIntensity={0}
      />
    </mesh>
  );
}
