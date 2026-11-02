import * as THREE from "three";

export type WingRig = {
  name: string;
  rest: [number, number, number];
  dir: [number, number, number] | null;
  len: number | null;
};

const smoothstep = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * Two repairs to the scanned wing membrane, made once on load.
 *
 * Skin: the rig found each wing as a voxel component, and a few vertices in
 * the middle of the membrane fell outside it and were weighted to the body.
 * When the perched wing sweeps back they stay where they were, and the
 * triangles welded to them tear into a blade. Anything past the shoulder
 * that the wing bones do not own is re-weighted down the span exactly as
 * _tools/rig.mjs weights the rest of the wing.
 *
 * Normals: the scan is a lumpy shell, so a mirror-smooth film reflects it as
 * crumpled foil. Each side's normals are pulled most of the way onto the
 * wing's own plane — each face of the shell keeps which way it faces — so
 * the reflection lies across it as one sheet, the way it does on chitin.
 */
export function healWing(mesh: THREE.SkinnedMesh, rig: WingRig[]) {
  const geo = mesh.geometry;
  if (geo.userData.healed) return;
  geo.userData.healed = true;

  const bones = mesh.skeleton.bones.map((b) => b.name);
  const boneAt = (name: string) => bones.indexOf(name);
  const pos = geo.getAttribute("position");
  const skinIndex = geo.getAttribute("skinIndex").clone();
  const skinWeight = geo.getAttribute("skinWeight").clone();
  const normal = geo.getAttribute("normal")?.clone();
  geo.setAttribute("skinIndex", skinIndex);
  geo.setAttribute("skinWeight", skinWeight);
  if (normal) geo.setAttribute("normal", normal);

  const index = geo.getIndex();
  const used = new Set<number>();
  if (index) for (let k = 0; k < index.count; k++) used.add(index.getX(k));
  else for (let k = 0; k < pos.count; k++) used.add(k);

  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const plane = new THREE.Vector3();

  for (const side of ["L", "R"] as const) {
    const a = rig.find((e) => e.name === `wing${side}A`);
    if (!a?.dir || !a.len) continue;
    const anchor = new THREE.Vector3(...a.rest);
    const dir = new THREE.Vector3(...a.dir).normalize();
    const ids = {
      thorax: boneAt("thorax"),
      a: boneAt(`wing${side}A`),
      b: boneAt(`wing${side}B`),
      c: boneAt(`wing${side}C`),
    };
    const sign = side === "L" ? 1 : -1;
    const verts = [...used].filter((i) => Math.sign(pos.getX(i)) === sign);

    for (const i of verts) {
      let owned = 0;
      for (let k = 0; k < 4; k++) {
        const j = skinIndex.getComponent(i, k);
        if (j === ids.a || j === ids.b || j === ids.c) owned += skinWeight.getComponent(i, k);
      }
      p.fromBufferAttribute(pos, i).sub(anchor);
      const t = Math.max(0, p.dot(dir)) / a.len;
      if (owned > 0.5 || t < 0.15) continue;

      const toC = smoothstep(0.5, 0.86, t);
      const toB = smoothstep(0.14, 0.5, t) * (1 - toC);
      const toA = 1 - toB - toC;
      const root = smoothstep(0, 0.1, t);
      const w = [toA * (1 - root), toA * root, toB, toC];
      const j = [ids.thorax, ids.a, ids.b, ids.c];
      for (let k = 0; k < 4; k++) {
        skinIndex.setComponent(i, k, Math.max(0, j[k]));
        skinWeight.setComponent(i, k, j[k] < 0 ? 0 : w[k]);
      }
    }

    if (!normal) continue;
    plane.set(0, 0, 0);
    const ref = new THREE.Vector3();
    for (const i of verts) {
      n.fromBufferAttribute(normal, i);
      if (ref.lengthSq() === 0) ref.copy(n);
      plane.addScaledVector(n, Math.sign(n.dot(ref)) || 1);
    }
    if (plane.lengthSq() === 0) continue;
    plane.normalize();
    for (const i of verts) {
      n.fromBufferAttribute(normal, i);
      const facing = Math.sign(n.dot(plane)) || 1;
      n.lerp(p.copy(plane).multiplyScalar(facing), 0.85).normalize();
      normal.setXYZ(i, n.x, n.y, n.z);
    }
  }

  skinIndex.needsUpdate = true;
  skinWeight.needsUpdate = true;
  if (normal) normal.needsUpdate = true;
}
