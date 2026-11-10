"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";
import * as THREE from "three";
import { BEE_MODEL } from "@/lib/models";
import {
  ABDOMEN,
  ANTENNA,
  ATTITUDE,
  HEAD,
  LEG,
  PATH,
  WING,
  airOf,
  clamp,
  lerp,
  smoothstep,
  track,
} from "@/lib/bee";
import { anchors, filmMap, perchTune } from "@/lib/anchors";
import { CUE } from "@/lib/epilogue";
import { FILM, SEAM, damp, seamSeconds } from "@/lib/glass";
import { makeSettle, makeWander, stepSettle, stepWander, tickleRoll } from "@/lib/conduct";
import { spawnHeart } from "@/lib/hearts";
import { stage } from "@/lib/stage-store";
import { WingMaterial } from "./wing-material";
import { healWing } from "./wing-heal";

type RigEntry = {
  name: string;
  group: string;
  side: string | null;
  rest: [number, number, number];
  dir: [number, number, number] | null;
  len: number | null;
};

const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);
const X = new THREE.Vector3(1, 0, 0);

/** A joint plus the anatomical axes the animation actually bends it about. */
type Joint = {
  bone: THREE.Bone;
  bind: THREE.Vector3;
  /** primary hinge — wing stroke, leg swing, antenna nod */
  hinge: THREE.Vector3;
  /** secondary — wing pronation about its own span, antenna sweep */
  twist: THREE.Vector3;
  anchorZ: number;
  phase: number;
};

/**
 * The perch attitude, as a rotation: the bee's up onto the petal's normal,
 * its head along the heading. Built once; the blossom's own sway is
 * multiplied in every frame from the anchor's world rotation.
 */
const basis = {
  up: new THREE.Vector3(),
  fwd: new THREE.Vector3(),
  left: new THREE.Vector3(),
  m: new THREE.Matrix4(),
};
function perchQuaternion(out: THREE.Quaternion) {
  const { up, fwd, left, m } = basis;
  up.set(...perchTune.normal).normalize();
  fwd.set(...perchTune.heading);
  // the heading has to lie in the petal's plane
  fwd.addScaledVector(up, -fwd.dot(up)).normalize();
  left.crossVectors(up, fwd).normalize();
  m.makeBasis(left, up, fwd);
  return out.setFromRotationMatrix(m);
}

export function Bee() {
  const gltf = useGLTF(BEE_MODEL, "/draco/");

  const pivot = useRef<THREE.Group>(null);
  const spin = useRef<THREE.Group>(null);

  const q = useMemo(() => new THREE.Quaternion(), []);
  const q2 = useMemo(() => new THREE.Quaternion(), []);
  const q3 = useMemo(() => new THREE.Quaternion(), []);
  const flightQ = useMemo(() => new THREE.Quaternion(), []);
  const perchQ = useMemo(() => new THREE.Quaternion(), []);
  const perchRest = useMemo(() => new THREE.Quaternion(), []);
  const euler = useMemo(() => new THREE.Euler(), []);
  const flightP = useMemo(() => new THREE.Vector3(), []);
  const perchP = useMemo(() => new THREE.Vector3(), []);
  const perchS = useMemo(() => new THREE.Vector3(), []);
  const upW = useMemo(() => new THREE.Vector3(), []);
  const sideW = useMemo(() => new THREE.Vector3(), []);
  const hoverP = useMemo(() => new THREE.Vector3(), []);
  const ndc = useMemo(() => new THREE.Vector3(), []);
  const look = useRef({ x: 0, y: 0 });
  /** how it conducts itself once it is standing on the flower */
  const settle = useRef(makeSettle());
  const wander = useRef(makeWander());
  const turn = useRef(0);
  const walk = useRef(0);
  /** the cued lift-off and hover, followed through a time constant */
  const lift = useRef({ air: 0, x: 0, y: 0 });
  /** seconds since it was last touched; large means not recently */
  const tickled = useRef(10);
  const hovered = useRef(false);
  const lastTap = useRef(0);

  const rig = useMemo(() => {
    const scene = gltf.scene;
    const entries = ((gltf.userData as { rig?: RigEntry[] })?.rig ??
      []) as RigEntry[];

    const byName = new Map<string, THREE.Bone>();
    scene.traverse((o) => {
      if ((o as THREE.Bone).isBone) byName.set(o.name, o as THREE.Bone);
    });

    const make = (e: RigEntry, i: number): Joint | null => {
      const bone = byName.get(e.name);
      if (!bone) return null;
      const dir = e.dir
        ? new THREE.Vector3(...e.dir).normalize()
        : FWD.clone();

      // The hinge is the axis that swings the limb tip through the plane it
      // actually travels in: wings up and down, legs fore and aft.
      let hinge: THREE.Vector3;
      if (e.group === "wing") {
        hinge = new THREE.Vector3().crossVectors(dir, UP);
      } else if (e.group === "leg") {
        hinge = new THREE.Vector3().crossVectors(dir, FWD);
      } else {
        hinge = new THREE.Vector3().crossVectors(dir, UP);
      }
      if (hinge.lengthSq() < 1e-6) hinge.set(1, 0, 0);
      hinge.normalize();

      return {
        bone,
        bind: bone.position.clone(),
        hinge,
        twist: dir,
        anchorZ: e.rest[2],
        phase: (i * 1.7) % (Math.PI * 2),
      };
    };

    const of = (pred: (e: RigEntry) => boolean) =>
      entries.filter(pred).map(make).filter(Boolean) as Joint[];

    const wings = ["L", "R"].map((side) => ({
      side,
      a: of((e) => e.name === `wing${side}A`)[0],
      b: of((e) => e.name === `wing${side}B`)[0],
      c: of((e) => e.name === `wing${side}C`)[0],
    }));

    const legSlots = new Set(
      entries.filter((e) => e.group === "leg").map((e) => e.name.slice(0, -1)),
    );
    const legs = [...legSlots].map((stem, i) => ({
      a: of((e) => e.name === `${stem}A`)[0],
      b: of((e) => e.name === `${stem}B`)[0],
      phase: i * 1.13,
    }));

    const antennae = ["L", "R"].map((side) => ({
      side,
      a: of((e) => e.name === `ant${side}A`)[0],
      b: of((e) => e.name === `ant${side}B`)[0],
    }));

    let wingMat: WingMaterial | null = null;
    const bodyMats: THREE.MeshStandardMaterial[] = [];
    const box = new THREE.Box3().setFromObject(scene);
    const nativeWidth = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) || 1;

    scene.traverse((o) => {
      const mesh = o as THREE.SkinnedMesh;
      if (!mesh.isMesh && !mesh.isSkinnedMesh) return;
      mesh.frustumCulled = false;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat.name === "bee_wing") {
        if (mesh.isSkinnedMesh) healWing(mesh, entries);
        const wing = mat instanceof WingMaterial ? mat : new WingMaterial(mat, mesh.geometry);
        if (wing !== mat) mat.dispose();
        mesh.material = wing;
        wingMat = wing;
      } else {
        mat.envMapIntensity = 0.9;
        // the relight's lift from inside, wired before the first compile
        if (mat.map) {
          mat.emissiveMap = mat.map;
          mat.emissive.setRGB(1, 0.9, 0.78);
          mat.emissiveIntensity = 0;
        }
        bodyMats.push(mat);
      }
    });

    return {
      byName,
      wings,
      legs,
      antennae,
      wingMat: wingMat as WingMaterial | null,
      bodyMats,
      head: byName.get("head") ?? null,
      abdomen: ["abdomenA", "abdomenB", "abdomenTip"]
        .map((n) => byName.get(n))
        .filter(Boolean) as THREE.Bone[],
      abdomenBind: ["abdomenA", "abdomenB", "abdomenTip"]
        .map((n) => byName.get(n)?.position.clone())
        .filter(Boolean) as THREE.Vector3[],
      nativeWidth,
    };
  }, [gltf]);

  // Nothing on the stage is ever frozen; if the visitor stops scrolling the
  // bee keeps breathing where it is.
  useEffect(() => {
    if (rig.wingMat) rig.wingMat.opacity = WING.opacityRest;
  }, [rig]);

  useFrame((state) => {
    if (!pivot.current || !spin.current) return;

    const f = clamp(stage.flight);
    pivot.current.visible = f > 0.004;
    if (!pivot.current.visible) return;

    const t = stage.t || state.clock.elapsedTime;
    const dt = stage.dt;
    const { width, height } = state.viewport;
    const pxW = height / state.size.height;

    const land = stage.land;

    /* ── conduct, three layers ────────────────────────────────────────
     * 1. idle: every few seconds a perched bee re-seats its wings. Small,
     *    timer-driven, never the same gap twice.
     * 2. cued by the scroll: it turns to face where the next block will
     *    appear, walks a few steps along the petal in the gaps between
     *    blocks, lifts off for the blocks that call for it, lands again.
     * 3. wander: leave it alone long enough and it takes a short flight
     *    out of frame and back in from another side. Only while nothing
     *    is being read, and it hurries home if the scrolling resumes.
     */
    const perched = land > 0.99;
    const cue = stage.cue;
    const fl = stepSettle(settle.current, dt, perched && !stage.reduced) * 0.5;

    // The cue is scrubbed, but the bee is not a slider: it follows the cue
    // through a short time constant, so a fast scroll through a gap still
    // gives a take-off and a landing rather than a jump between the two.
    const lf = lift.current;
    lf.air = damp(lf.air, stage.reduced ? 0 : cue.air, 1.8, dt);
    lf.x = damp(lf.x, cue.hx, 1.8, dt);
    lf.y = damp(lf.y, cue.hy, 1.8, dt);
    const cuedAir = lf.air;
    const w = wander.current;
    if (!stage.reduced) {
      const mayGo = perched && stage.epi > 0 && !cue.reading && cuedAir < 0.01;
      stepWander(w, dt, stage.idle, mayGo, stage.idle < 0.3);
    }
    // in the air by cue or by choice; either way the legs tuck and the wings go
    const epiAir = Math.max(cuedAir, w.amt) * land;
    // standing: perched, and not currently lifted off by anything
    const stand = land * (1 - epiAir);

    turn.current = damp(turn.current, cue.face * CUE.turn + w.yaw, 1.6, dt);
    walk.current = damp(walk.current, cue.walk, 2.0, dt);

    const airborne = stage.reduced ? 0 : Math.max(airOf(f), epiAir);
    // the settle beats the wings without the in-flight blur: a perched bee
    // that flicks its wings is opaque and quick, not a smear
    const air = Math.max(airborne, fl);

    /* ── the flight pose: where it is, how it is held ─────────────────
     * The seam first: for SEAM.span of the flight the render is the filmed
     * bee, placed by the plate's live mapping at the sync frame and carried
     * along the footage's own line at the footage's own scroll rate — it
     * starts behind the window and runs out from under its bottom edge as
     * the filmed bee runs into it. The line then decelerates, and the pose
     * blends onto the authored path.
     */
    const narrow = clamp((1.2 - width / height) / 0.6);
    const c = clamp(f / SEAM.span);
    const secs = seamSeconds(c);
    const seamX = filmMap.sx(FILM.bee.x) + FILM.bee.vx * filmMap.kx * secs;
    const seamY = filmMap.sy(FILM.bee.y) + FILM.bee.vy * filmMap.ky * secs;
    const seamW = FILM.bee.len * filmMap.kx * SEAM.cover * (1 + 0.1 * c);
    // the plate's centroid is the body; the pivot is the box centre
    const seamX0 = seamX + SEAM.centreX * seamW;
    const seamY0 = seamY - SEAM.centreY * seamW * (width / height);
    const onPath = smoothstep(SEAM.span * 0.8, SEAM.span * 1.6, f);

    const sx = lerp(seamX0, track(PATH.sx, f), onPath);
    const sy = lerp(seamY0, track(PATH.sy, f), onPath);
    // the flight reads larger on a narrow frame, like the flower it lands on
    const sw = lerp(seamW, track(PATH.w, f) * lerp(1, 1.6, narrow), onPath);
    const sz = lerp(SEAM.z, track(PATH.z, f), onPath);

    // place by viewport fractions at the bee's own depth, so a screen
    // fraction is a screen fraction whatever z it is at
    const vp = state.viewport.getCurrentViewport(state.camera, [0, 0, sz]);
    flightP.set((sx - 0.5) * vp.width, (0.5 - sy) * vp.height, sz);
    // hover bob: a slow rise and fall with the wingbeat's own shiver on top
    const bob =
      (Math.sin(t * 1.15) * 5 +
        Math.sin(t * 8.7) * 1.8 +
        Math.sin(t * WING.hz * Math.PI * 2) * 0.9) *
      pxW *
      air *
      120;
    flightP.y += bob * 0.012 * onPath;
    let scale = (sw * vp.width) / rig.nativeWidth;

    const bank = 1 - land;
    const ax = track(ATTITUDE.pitch, f) + Math.sin(f * 9) * 0.1 * bank * air;
    const ay = track(ATTITUDE.yaw, f);
    const az = track(ATTITUDE.roll, f) + Math.cos(f * 7) * 0.12 * bank * air;
    flightQ.setFromEuler(euler.set(ax, ay, az));

    /* ── the perch pose: the blossom's, read live ──────────────────────
     * From LAND.from the bee stops being placed by the path and starts
     * being placed by the flower. Position, rotation and scale all blend on
     * the same curve toward an empty the blossom carries in its swaying
     * group — so the landing rides the sway, the hand-over drift, and any
     * resize, and can never sink into a petal that moved.
     */
    const anchor = anchors.perch;
    if (anchor && land > 0) {
      anchor.getWorldPosition(perchP);
      anchor.getWorldQuaternion(perchQ);
      anchor.getWorldScale(perchS);
      perchQ.multiply(perchQuaternion(perchRest));
      const perchScale = perchS.x * perchTune.rel;
      const body = rig.nativeWidth * perchScale;
      // lift along the bee's own up so the feet meet the petal, not the thorax
      upW.copy(UP).applyQuaternion(perchQ);
      perchP.addScaledVector(upW, (perchTune.lift - fl * 0.09) * body);
      // a few steps sideways along the petal, where the cue has it stand
      sideW.copy(X).applyQuaternion(perchQ);
      perchP.addScaledVector(sideW, walk.current * body);
      // and it turns on its feet toward where the words will be
      q.setFromAxisAngle(upW, turn.current);
      perchQ.premultiply(q);

      // lifted off: a hover clear of the text, bobbing, still the flower's
      if (epiAir > 0) {
        const hv = state.viewport.getCurrentViewport(state.camera, perchP);
        hoverP.copy(perchP);
        hoverP.x += (lf.x * cuedAir + w.dx * w.amt) * hv.width;
        hoverP.y +=
          (lf.y * cuedAir + w.dy * w.amt) * hv.height +
          (Math.sin(t * 1.3) * 0.02 + Math.sin(t * 7.9) * 0.006) * hv.height;
        hoverP.z += 0.3 * epiAir;
        perchP.lerp(hoverP, epiAir);
        // in the air it levels out — none of the petal's tilt, a hovering
        // nose-down pitch, a little bank on the bob — and keeps its facing
        q.setFromEuler(
          euler.set(0.35, turn.current + Math.PI * 0.12, Math.sin(t * 1.1) * 0.1),
        );
        perchQ.slerp(q, epiAir);
      }

      flightP.lerp(perchP, land);
      flightQ.slerp(perchQ, land);
      scale = lerp(scale, perchScale, land);
    }

    /* ── the tickle ───────────────────────────────────────────────────
     * The pointer on the bee — or a tap, on touch — and it wobbles: a
     * damped roll, eight degrees at most, gone in half a second. Each new
     * touch also gives back one small heart, from above its head.
     */
    {
      ndc.copy(flightP).project(state.camera);
      const hv = state.viewport.getCurrentViewport(state.camera, flightP);
      const r = scale * rig.nativeWidth * 0.55;
      const ex = (stage.rawX - ndc.x) / ((2 * r) / hv.width);
      const ey = (stage.rawY - ndc.y) / ((2 * r) / hv.height);
      const inside = land > 0.5 && ex * ex + ey * ey < 1;
      const hover = inside && !stage.coarse;
      const tapped = inside && stage.tapSerial !== lastTap.current;
      lastTap.current = stage.tapSerial;
      if ((hover && !hovered.current) || tapped) {
        tickled.current = 0;
        if (rig.head) {
          rig.head.getWorldPosition(hoverP).project(state.camera);
          spawnHeart(
            ((hoverP.x + 1) / 2) * state.size.width,
            ((1 - hoverP.y) / 2) * state.size.height - 18,
          );
        }
      }
      hovered.current = hover;
      stage.beeHover = hover;
      tickled.current += dt;
      const roll = tickleRoll(tickled.current);
      if (roll !== 0) {
        q.setFromAxisAngle(FWD, roll);
        flightQ.multiply(q);
      }
    }

    pivot.current.position.copy(flightP);
    pivot.current.scale.setScalar(scale);
    spin.current.quaternion.copy(flightQ);

    /* ── wings ──────────────────────────────────────────────────────
     * Stroke, and a pronation twist a quarter cycle out of phase so the
     * membrane turns over as it reverses. Every joint down the span runs
     * later than the one before it: that lag is the whole reason it reads
     * as a soft membrane and not a paddle. At rest they sweep back and lie
     * along the abdomen.
     */
    const beat = t * WING.hz * Math.PI * 2;
    const wingOpen = lerp(1, 0.35, stand * (1 - fl));

    for (const w of rig.wings) {
      if (!w.a) continue;
      const side = w.side === "L" ? 1 : -1;
      const segs = [
        { j: w.a, lag: 0, gain: 1, sweep: 1 },
        { j: w.b, lag: WING.lagMid, gain: 0.55, sweep: 0 },
        { j: w.c, lag: WING.lagTip, gain: 0.34, sweep: 0 },
      ];
      for (const { j, lag, gain, sweep } of segs) {
        if (!j) continue;
        const p = beat - lag * Math.PI * 2;
        const stroke = lerp(
          WING.restStroke * gain,
          Math.sin(p) * WING.amplitude * gain,
          air,
        );
        const twist = lerp(
          WING.restTwist * gain,
          Math.cos(p) * WING.twist * gain,
          air,
        );
        q.setFromAxisAngle(j.hinge, stroke * wingOpen);
        q2.setFromAxisAngle(j.twist, twist * wingOpen);
        q3.setFromAxisAngle(UP, side * WING.restSweep * stand * (1 - fl) * sweep);
        j.bone.quaternion.copy(q3).multiply(q).multiply(q2);
      }
    }

    if (rig.wingMat) {
      // near-invisible while it is beating: that is the blur
      rig.wingMat.opacity = lerp(WING.opacityRest, WING.opacityFlight, airborne);
      rig.wingMat.update(stage.relight, state.scene.environment);
    }
    for (const mat of rig.bodyMats) mat.emissiveIntensity = stage.relight * 0.1;

    /* ── legs ───────────────────────────────────────────────────────
     * Tucked in cruise — forelegs forward under the head, hind legs
     * trailing — then dropped and spread before contact, then flexed as
     * they take the weight. Each one is a beat off its neighbour.
     */
    const reaching = smoothstep(LEG.reachAt[0], LEG.reachAt[1], f);
    for (const leg of rig.legs) {
      if (!leg.a) continue;
      const z = leg.a.anchorZ;
      const tuck = z > 0.15 ? LEG.tuck : z < -0.1 ? -LEG.tuck * 0.68 : LEG.tuck * 0.24;
      const reach = z > 0.15 ? LEG.reach : z < -0.1 ? -LEG.reach * 2.1 : LEG.reach * 0.5;

      const cruise = tuck + Math.sin(t * 1.9 + leg.phase) * 0.07;
      // walking: each leg swings in turn, a beat off its neighbour
      const stride = cue.step > 0 ? Math.sin(cue.step + leg.phase * 2.2) * 0.22 : 0;
      const settled =
        LEG.grip * Math.sign(reach || 1) +
        Math.sin(t * 0.9 + leg.phase) * 0.035 +
        Math.sin(t * 5.1 + leg.phase * 2) * 0.012 +
        stride;

      const inFlight = lerp(reach, cruise, air);
      const angle = lerp(inFlight, settled, stand) + reaching * (1 - land) * reach * 0.6;

      q.setFromAxisAngle(leg.a.hinge, angle);
      leg.a.bone.quaternion.copy(q);
      if (leg.b) {
        q.setFromAxisAngle(
          leg.b.hinge,
          angle * LEG.kneeGain * -0.5 + Math.sin(t * 1.9 + leg.phase + 0.6) * 0.05,
        );
        leg.b.bone.quaternion.copy(q);
      }
    }

    /* ── antennae ───────────────────────────────────────────────────
     * They sweep on their own, lean a little toward wherever the visitor
     * is, and once the bee is standing on the flower they probe it.
     */
    const pointerPull = stage.coarse || stage.reduced ? 0 : 1;
    look.current.x = damp(look.current.x, stage.px * pointerPull, 3.2, dt);
    look.current.y = damp(look.current.y, stage.py * pointerPull, 3.2, dt);

    rig.antennae.forEach((ant, i) => {
      if (!ant.a) return;
      const side = i === 0 ? 1 : -1;
      const probe = stand * Math.sin(t * ANTENNA.probeHz * Math.PI * 2 + i) * ANTENNA.probe;
      // the twitch: a quick flick, one antenna at a time, on its own clock
      const twitch =
        Math.max(0, Math.sin(t * 0.37 + i * 2.6)) ** 24 * Math.sin(t * 31 + i) * 0.16 * stand;
      const nod =
        Math.sin(t * ANTENNA.nodHz * Math.PI * 2 + i * 1.4) * ANTENNA.nod +
        look.current.y * ANTENNA.pointer +
        probe +
        twitch -
        stand * 0.24 -
        fl * 0.4;
      const sweep =
        Math.sin(t * ANTENNA.sweepHz * Math.PI * 2 + i * 2.1) * ANTENNA.sweep * side +
        look.current.x * ANTENNA.pointer * side;

      q.setFromAxisAngle(ant.a.hinge, nod);
      q2.setFromAxisAngle(UP, sweep);
      ant.a.bone.quaternion.copy(q2).multiply(q);

      if (ant.b) {
        q.setFromAxisAngle(ant.b.hinge, nod * 1.5 + probe * 0.8);
        q2.setFromAxisAngle(UP, sweep * 0.7);
        ant.b.bone.quaternion.copy(q2).multiply(q);
      }
    });

    /* ── abdomen: the bee breathing, plus the curl it banks and lands with ── */
    const pump = Math.sin(t * ABDOMEN.hz * Math.PI * 2);
    const curl = ABDOMEN.curl * (stand * 0.6 + airborne * Math.sin(f * 5) * 0.3 + fl * 0.5);
    rig.abdomen.forEach((bone, i) => {
      const g = (i + 1) / rig.abdomen.length;
      q.setFromAxisAngle(X, pump * ABDOMEN.pump * g + curl * g);
      bone.quaternion.copy(q);
      const bind = rig.abdomenBind[i];
      if (bind) bone.position.z = bind.z - pump * 0.012 * g;
    });

    /* ── head: it looks where the visitor is, and dips into the flower ── */
    if (rig.head) {
      const dip = stand * HEAD.dip * (1 - fl * 0.7);
      q.setFromAxisAngle(
        X,
        dip + look.current.y * HEAD.pointer * (1 - stand) + Math.sin(t * HEAD.hz * 6) * HEAD.idle,
      );
      q2.setFromAxisAngle(UP, look.current.x * HEAD.pointer * (1 - stand * 0.6));
      rig.head.quaternion.copy(q2).multiply(q);
    }
  });

  return (
    <group ref={pivot} name="bee" visible={false}>
      <group ref={spin}>
        <primitive object={gltf.scene} />
      </group>
    </group>
  );
}

useGLTF.preload(BEE_MODEL, "/draco/");
