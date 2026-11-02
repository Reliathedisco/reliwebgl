/**
 * Pose the skeleton as bee.tsx does when perched, skin every vertex on the
 * CPU, and report the triangles that stretch — the tears a rigid wing leaves
 * in whatever skin it is still welded to.
 *   node wing-stretch.mjs ../public/models/bee.glb
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import * as THREE from "../node_modules/three/build/three.module.js";

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ "draco3d.decoder": await draco3d.createDecoderModule() });
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
const rig = root.getExtras().rig;
const skin = root.listSkins()[0];
const joints = skin.listJoints();
const names = joints.map((j) => j.getName());

const UP = new THREE.Vector3(0, 1, 0);
const WING = { restStroke: -0.3, restTwist: 0.2, restSweep: 0.95 };
const wingOpen = 0.35;

// local rotation per bone, perched
const local = new Map();
for (const side of ["L", "R"]) {
  const s = side === "L" ? 1 : -1;
  for (const [suffix, gain, sweep] of [["A", 1, 1], ["B", 0.55, 0], ["C", 0.34, 0]]) {
    const e = rig.find((b) => b.name === `wing${side}${suffix}`);
    if (!e) continue;
    const dir = new THREE.Vector3(...e.dir).normalize();
    const hinge = new THREE.Vector3().crossVectors(dir, UP).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(hinge, WING.restStroke * gain * wingOpen);
    const q2 = new THREE.Quaternion().setFromAxisAngle(dir, WING.restTwist * gain * wingOpen);
    const q3 = new THREE.Quaternion().setFromAxisAngle(UP, s * WING.restSweep * sweep);
    local.set(e.name, q3.multiply(q).multiply(q2));
  }
}

// world matrices
const world = new Map();
const restPos = new Map(rig.map((b) => [b.name, new THREE.Vector3(...b.rest)]));
function worldOf(node) {
  const name = node.getName();
  if (world.has(name)) return world.get(name);
  const t = new THREE.Vector3(...node.getTranslation());
  const m = new THREE.Matrix4().compose(t, local.get(name) ?? new THREE.Quaternion(), new THREE.Vector3(1, 1, 1));
  const parent = node.getParentNode();
  const out = parent && names.includes(parent.getName()) ? worldOf(parent).clone().multiply(m) : m;
  world.set(name, out);
  return out;
}
const skinM = names.map((n, i) => {
  const ib = new THREE.Matrix4().makeTranslation(restPos.get(n).clone().negate());
  return worldOf(joints[i]).clone().multiply(ib);
});

const v = [0, 0, 0], j = [0, 0, 0, 0], w = [0, 0, 0, 0];
const p = new THREE.Vector3(), acc = new THREE.Vector3(), tmp = new THREE.Vector3();
for (const prim of root.listMeshes()[0].listPrimitives()) {
  const mat = prim.getMaterial().getName();
  const P = prim.getAttribute("POSITION"), J = prim.getAttribute("JOINTS_0"), W = prim.getAttribute("WEIGHTS_0");
  const idx = prim.getIndices();
  const n = P.getCount();
  const bind = new Float32Array(n * 3), posed = new Float32Array(n * 3);
  const wingW = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    P.getElement(i, v); J.getElement(i, j); W.getElement(i, w);
    p.set(...v);
    acc.set(0, 0, 0);
    let ws = 0;
    for (let k = 0; k < 4; k++) {
      if (w[k] <= 0) continue;
      acc.addScaledVector(tmp.copy(p).applyMatrix4(skinM[j[k]]), w[k]);
      ws += w[k];
      if (names[j[k]].startsWith("wing")) wingW[i] += w[k];
    }
    acc.divideScalar(ws || 1);
    bind.set(v, i * 3);
    posed.set([acc.x, acc.y, acc.z], i * 3);
  }
  const len = (a, b, arr) => Math.hypot(arr[a * 3] - arr[b * 3], arr[a * 3 + 1] - arr[b * 3 + 1], arr[a * 3 + 2] - arr[b * 3 + 2]);
  let torn = 0, worst = 0;
  const tornVerts = new Set();
  const samples = [];
  for (let t = 0; t < idx.getCount(); t += 3) {
    const a = idx.getScalar(t), b = idx.getScalar(t + 1), c = idx.getScalar(t + 2);
    const before = Math.max(len(a, b, bind), len(b, c, bind), len(c, a, bind));
    const after = Math.max(len(a, b, posed), len(b, c, posed), len(c, a, posed));
    const r = after / Math.max(before, 1e-6);
    if (after > 0.06 && r > 3) {
      torn++;
      worst = Math.max(worst, after);
      [a, b, c].forEach((x) => tornVerts.add(x));
      if (samples.length < 8) samples.push({ a, b, c, before: before.toFixed(3), after: after.toFixed(3), ww: [a, b, c].map((x) => wingW[x].toFixed(2)), y: [a, b, c].map((x) => bind[x * 3 + 1].toFixed(2)), x: [a, b, c].map((x) => bind[x * 3].toFixed(2)), z: [a, b, c].map((x) => bind[x * 3 + 2].toFixed(2)) });
    }
  }
  console.log(`\n${mat}: torn tris=${torn} worst edge=${worst.toFixed(3)} tornVerts=${tornVerts.size}`);
  for (const s of samples) console.log("  ", JSON.stringify(s));
}
