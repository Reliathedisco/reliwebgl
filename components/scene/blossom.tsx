"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { BLOSSOM_MODEL } from "@/lib/models";
import { BLOSSOM, SPIN, clamp, lerp, track } from "@/lib/bee";
import { anchors, perchTune } from "@/lib/anchors";
import { stage } from "@/lib/stage-store";

/**
 * The flower that was never filmed.
 *
 * A bone rig would be the wrong tool: this is a woody stem carrying several
 * flowers, dozens of petals and a hundred loose stamen filaments, welded into
 * one shell. The prep pass baked three fields per vertex instead — reach from
 * the stem base, a per-cluster random phase, and how filament-like the
 * neighbourhood is — and this shader reads them. The result is that the stem
 * holds still, whole flower heads sway against each other, petal edges lift,
 * and the stamens shiver on their own much faster than anything they are
 * attached to.
 *
 * It also carries the perch: an empty planted on the petal the bee lands on,
 * inside the swaying group, so the landing inherits every movement the
 * flower makes.
 */
export function Blossom() {
  const { scene } = useGLTF(BLOSSOM_MODEL, "/draco/");

  const pivot = useRef<THREE.Group>(null);
  const sway = useRef<THREE.Group>(null);
  const turn = useRef<THREE.Group>(null);
  const perch = useRef<THREE.Group>(null);
  const focus = useMemo(() => new THREE.Vector3(), []);

  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      /** overall wind strength — rises as the bee closes in */
      uWind: { value: 0.6 },
      /** the disturbance a landing makes, and where it landed */
      uImpact: { value: 0 },
      uLand: { value: new THREE.Vector3(0, 0.2, 0.3) },
    }),
    [],
  );

  const { model, nativeWidth, size, front, centre, mats } = useMemo(() => {
    const m = scene;
    // measured from the model as authored, so a remount does not re-centre
    // an already centred scene
    m.position.set(0, 0, 0);
    const box = new THREE.Box3().setFromObject(m);
    const size = box.getSize(new THREE.Vector3());
    const centre = box.getCenter(new THREE.Vector3());
    m.position.sub(centre);
    const mats: THREE.MeshStandardMaterial[] = [];

    m.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.frustumCulled = false;
      const mat = (mesh.material as THREE.MeshStandardMaterial).clone();
      mat.envMapIntensity = 0.7;
      // the relight lifts the petals a touch from inside, through their own
      // colour — wired now so the ramp never recompiles the shader
      if (mat.map) {
        mat.emissiveMap = mat.map;
        mat.emissive.setRGB(1, 0.9, 0.78);
        mat.emissiveIntensity = 0;
      }
      mats.push(mat);
      // A petal is matte. The scan's roughness map runs hot in places and a
      // clear sheet over a strong key turned those into foil creases.
      mat.metalness = 0;
      mat.roughness = 1;
      // COLOR_0 carries the flex fields, not a tint — do not let it multiply
      // into the albedo.
      mat.vertexColors = false;

      mat.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace(
            "#include <common>",
            /* glsl */ `
            #include <common>
            attribute vec4 color;
            uniform float uTime;
            uniform float uWind;
            uniform float uImpact;
            uniform vec3  uLand;

            // flex = reach from the stem base, phase = per-cluster offset,
            // thin = how filament-like this neighbourhood is
            vec3 blossomOffset(vec3 p, float flex, float phase, float thin) {
              float ph = phase * 6.2831;

              // the whole spray leaning on a slow, uneven breeze
              float gust = sin(uTime * 0.41 + ph * 0.35)
                         * 0.62
                         + sin(uTime * 0.17 + ph * 0.11) * 0.38;
              vec3 lean = vec3(gust, 0.0, gust * 0.42) * flex * flex * 0.075 * uWind;

              // each flower head answering on its own beat
              float bob = sin(uTime * 1.15 + ph) * 0.5 + sin(uTime * 1.9 + ph * 2.3) * 0.5;
              vec3 breathe = vec3(
                sin(uTime * 0.83 + ph * 1.7),
                bob,
                cos(uTime * 0.71 + ph * 1.3)
              ) * flex * 0.012 * uWind;

              // stamens: much faster, much smaller, and only where it is thin
              float sh = sin(uTime * 5.6 + ph * 9.1) * 0.6
                       + sin(uTime * 8.3 + ph * 4.7) * 0.4;
              vec3 shiver = vec3(sh, sh * 0.7, -sh * 0.8) * thin * flex * 0.02;

              // the landing itself: a shove that falls off with distance
              float near = 1.0 - smoothstep(0.0, 0.62, distance(p, uLand));
              vec3 hit = normalize(p - uLand + vec3(0.001)) * near * uImpact * 0.09;

              return lean + breathe + shiver + hit;
            }
            `,
          )
          .replace(
            "#include <begin_vertex>",
            /* glsl */ `
            #include <begin_vertex>
            transformed += blossomOffset(transformed, color.r, color.g, color.b);
            `,
          );
      };

      mesh.material = mat;
    });

    return {
      model: m,
      /**
       * The spray is far taller than it is wide, so fitting it by its
       * horizontal span alone drives the height several screens deep and the
       * visitor ends up inside the petals. Fit the standing silhouette.
       */
      nativeWidth: Math.max(size.x, size.y) || 1,
      size,
      /** where the petals actually end — the perch sits near this */
      front: box.max.z - centre.z,
      centre,
      mats,
    };
  }, [scene, uniforms]);

  const debugPerch = useMemo(
    () => typeof location !== "undefined" && location.search.includes("perch"),
    [],
  );

  useEffect(() => {
    stage.glassIn = 1;
    anchors.perch = perch.current;
    return () => {
      anchors.perch = null;
    };
  }, []);

  useFrame((state) => {
    if (!pivot.current || !sway.current) return;

    const f = clamp(stage.flight);
    const t = stage.t || state.clock.elapsedTime;
    const { width, height } = state.viewport;

    const bx = track(BLOSSOM.sx, f);
    const by = track(BLOSSOM.sy, f);
    // a narrow frame gets a bigger flower, or the perch is a thumbnail
    const narrow = clamp((1.2 - width / height) / 0.6);
    const bw = track(BLOSSOM.w, f) * lerp(1, 1.75, narrow);

    // Past the opening the blossom is no longer the subject — it drifts to the
    // right edge and stays there, still breathing, as the room the writing
    // sits in. It is never switched off.
    const over = stage.handOver;
    pivot.current.visible = by < 1.85;
    pivot.current.position.set(
      (bx - 0.5) * width + over * width * 0.2,
      (0.5 - by) * height - over * height * 0.06,
      -0.35 - over * 0.9,
    );
    pivot.current.scale.setScalar((bw * width * (1 - over * 0.22)) / nativeWidth);

    uniforms.uTime.value = t;
    // the air stirs as the bee arrives, then settles once it is standing
    uniforms.uWind.value = lerp(0.55, 1.45, Math.sin(clamp(f) * Math.PI)) * (stage.reduced ? 0 : 1);

    // one shove at touchdown, then it damps out
    const target = stage.land > 0.5 ? Math.exp(-(stage.land - 0.5) * 9) : 0;
    uniforms.uImpact.value = lerp(uniforms.uImpact.value, target, 0.12);
    // the perch, in the centred space the sway group works in — and the same
    // point in the mesh's raw space for the shader's shove
    if (perch.current) {
      perch.current.position.set(
        perchTune.x * size.x,
        perchTune.y * size.y,
        perchTune.z * front,
      );
      uniforms.uLand.value.copy(perch.current.position).add(centre);
    }

    if (!stage.reduced) {
      // a stem's sway, not a turntable's wobble
      sway.current.rotation.z = Math.sin(t * 0.37) * 0.045;
      sway.current.rotation.x = 0.1 + Math.sin(t * 0.24) * 0.025;
      sway.current.rotation.y = Math.sin(t * 0.19) * 0.09 + stage.px * 0.05;
    }

    // Across the lead it turns once on its own stem, inside the sway, so the
    // wind keeps working on it the whole way round. The perch is in the same
    // group: the bee rides the turn and is back where it landed at the end.
    if (turn.current) {
      turn.current.position.set(SPIN.axisX * size.x, 0, SPIN.axisZ * size.z);
      turn.current.rotation.y = stage.spin * SPIN.turns * Math.PI * 2;
    }

    const lit = stage.relight;
    for (const mat of mats) mat.emissiveIntensity = lit * 0.14;

    if (perch.current) {
      perch.current.getWorldPosition(focus).project(state.camera);
      stage.focusX = (focus.x + 1) / 2;
      stage.focusY = (1 - focus.y) / 2;
    }
  });

  return (
    <group ref={pivot} name="blossom" visible={false}>
      <group ref={sway}>
        <group ref={turn}>
          {/* back out of the stem offset: inside here is the centred space */}
          <group position={[-SPIN.axisX * size.x, 0, -SPIN.axisZ * size.z]}>
            <primitive object={model} />
            <group ref={perch} name="perch">
              {debugPerch && (
                <mesh>
                  <sphereGeometry args={[0.03, 12, 12]} />
                  <meshBasicMaterial color="#ff2a2a" depthTest={false} />
                </mesh>
              )}
            </group>
          </group>
        </group>
      </group>
    </group>
  );
}

useGLTF.preload(BLOSSOM_MODEL, "/draco/");
