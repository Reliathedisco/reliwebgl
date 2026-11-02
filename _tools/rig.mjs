/**
 * Give the Meshy bee a skeleton.
 *
 * The scan arrives as one welded shell: no parts, no bones, nothing that can
 * move independently. This recovers the anatomy from the geometry (region
 * masks + connected components in a voxel grid), fits a bone chain down the
 * principal axis of every limb it finds, paints smooth skin weights that fade
 * from the body into each limb, and writes a skinned GLB.
 *
 * Every joint is authored axis-aligned at its rest position, so the inverse
 * bind matrix is a pure translation and the runtime can drive a bone by
 * setting a local rotation about a stored anatomical axis.
 *
 * The wings also leave as their own primitive: a bee's wing is a translucent
 * membrane, and it needs a material the opaque body must not share.
 *
 *   node rig.mjs work/bee-raw.glb ../public/models/bee.glb
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, KHRDracoMeshCompression } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";

const [inPath, outPath] = process.argv.slice(2);

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "draco3d.encoder": await draco3d.createEncoderModule(),
  });

const doc = await io.read(inPath);
const root = doc.getRoot();
const srcMesh = root.listMeshes()[0];
const srcPrim = srcMesh.listPrimitives()[0];

const POS = srcPrim.getAttribute("POSITION");
const N = POS.getCount();
const V = new Float32Array(N * 3);
{
  const v = [0, 0, 0];
  for (let i = 0; i < N; i++) {
    POS.getElement(i, v);
    V[i * 3] = v[0];
    V[i * 3 + 1] = v[1];
    V[i * 3 + 2] = v[2];
  }
}
const px = (i) => V[i * 3];
const py = (i) => V[i * 3 + 1];
const pz = (i) => V[i * 3 + 2];

/* ------------------------------------------------------------------ *
 * 1. Anatomy
 * ------------------------------------------------------------------ */

const A = {
  legCeiling: -0.315,
  wingFloor: 0.17,
  wingOutboard: 0.34,
  antennaFront: 0.63,
  headBack: 0.3,
  thoraxBack: -0.06,
};

function components(indices, voxel) {
  const cells = new Map();
  for (const i of indices) {
    const k = `${Math.floor(px(i) / voxel)},${Math.floor(py(i) / voxel)},${Math.floor(pz(i) / voxel)}`;
    let b = cells.get(k);
    if (!b) cells.set(k, (b = []));
    b.push(i);
  }
  const seen = new Set();
  const out = [];
  for (const start of cells.keys()) {
    if (seen.has(start)) continue;
    const stack = [start];
    seen.add(start);
    const members = [];
    while (stack.length) {
      const k = stack.pop();
      members.push(...cells.get(k));
      const [a, b, c] = k.split(",").map(Number);
      for (let da = -1; da <= 1; da++)
        for (let db = -1; db <= 1; db++)
          for (let dc = -1; dc <= 1; dc++) {
            const nk = `${a + da},${b + db},${c + dc}`;
            if (cells.has(nk) && !seen.has(nk)) {
              seen.add(nk);
              stack.push(nk);
            }
          }
    }
    out.push(members);
  }
  return out.sort((a, b) => b.length - a.length);
}

const pick = (test) => {
  const out = [];
  for (let i = 0; i < N; i++) if (test(px(i), py(i), pz(i))) out.push(i);
  return out;
};

const legPool = pick((x, y) => y < A.legCeiling);
const wingPool = pick((x, y) => Math.abs(x) > A.wingOutboard && y > A.wingFloor);
const antPool = pick((x, y, z) => z > A.antennaFront && Math.abs(x) < 0.34);

/** A limb reaches; the abdomen's underside merely dips. Reject the dip. */
const legComps = components(legPool, 0.016).filter((c) => {
  if (c.length < 140) return false;
  let lowest = Infinity;
  for (const i of c) lowest = Math.min(lowest, py(i));
  return lowest < -0.42;
});

const wingComps = components(wingPool, 0.02)
  .filter((c) => c.length > 200)
  .slice(0, 2);

// The rods forward of the face fragment under decimation; they only ever
// belong to one of two antennae, so group them by which side they sit on.
const antGroups = [[], []];
for (const i of antPool) antGroups[px(i) > 0 ? 0 : 1].push(i);

console.log(
  `legs=${legComps.length}  wings=${wingComps.length}  ` +
    `antennae=${antGroups.map((g) => g.length).join("/")}`,
);

/** Mean of the extreme slice of a component along some scalar. */
function anchorOf(ids, score, frac = 0.04) {
  const sorted = [...ids].sort((a, b) => score(a) - score(b));
  const take = sorted.slice(0, Math.max(3, Math.round(ids.length * frac)));
  const c = [0, 0, 0];
  for (const i of take) {
    c[0] += px(i);
    c[1] += py(i);
    c[2] += pz(i);
  }
  return c.map((x) => x / take.length);
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Fit an origin + direction + length to a limb hanging off an anchor. */
function limbAxis(ids, anchor) {
  const c = [0, 0, 0];
  for (const i of ids) {
    c[0] += px(i);
    c[1] += py(i);
    c[2] += pz(i);
  }
  const centroid = mul(c, 1 / ids.length);
  const dir = norm(sub(centroid, anchor));
  let len = 0;
  for (const i of ids) {
    len = Math.max(len, dot(sub([px(i), py(i), pz(i)], anchor), dir));
  }
  return { dir, len };
}

/* ------------------------------------------------------------------ *
 * 2. Skeleton
 * ------------------------------------------------------------------ */

/** name, world rest position, parent name, and the axis the runtime bends it about. */
const bones = [];
const boneIndex = new Map();
function bone(name, pos, parent, meta = {}) {
  boneIndex.set(name, bones.length);
  bones.push({ name, pos, parent, ...meta });
  return name;
}

bone("root", [0, 0, 0], null, { group: "root" });
bone("thorax", [0, 0.0, 0.08], "root", { group: "thorax" });
bone("head", [0, 0.03, 0.34], "thorax", { group: "head" });
bone("abdomenA", [0, 0.0, -0.1], "thorax", { group: "abdomen" });
bone("abdomenB", [0, -0.03, -0.45], "abdomenA", { group: "abdomen" });
bone("abdomenTip", [0, -0.08, -0.74], "abdomenB", { group: "abdomen" });

// --- wings: root at the shoulder, two more down the span for camber ---
const wingMeta = [];
wingComps.forEach((ids, k) => {
  const side = ids.reduce((s, i) => s + px(i), 0) > 0 ? "L" : "R";
  const anchor = anchorOf(ids, (i) => Math.abs(px(i)));
  const { dir, len } = limbAxis(ids, anchor);
  const a = `wing${side}A`;
  const b = `wing${side}B`;
  const c = `wing${side}C`;
  bone(a, anchor, "thorax", { group: "wing", side, dir, len });
  bone(b, add(anchor, mul(dir, len * 0.4)), a, { group: "wing", side, dir, len });
  bone(c, add(anchor, mul(dir, len * 0.72)), b, { group: "wing", side, dir, len });
  wingMeta.push({ ids, anchor, dir, len, a, b, c, side });
  console.log(
    `  wing${side} anchor=[${anchor.map((v) => v.toFixed(2))}] len=${len.toFixed(2)} n=${ids.length}`,
  );
});

// --- legs: hinge under the body, one more joint at the knee ---
const legMeta = [];
legComps.forEach((ids, k) => {
  const anchor = anchorOf(ids, (i) => -py(i)); // highest slice = where it meets the body
  const { dir, len } = limbAxis(ids, anchor);
  const side = anchor[0] > 0 ? "L" : "R";
  const a = `leg${k}A`;
  const b = `leg${k}B`;
  // Hind legs hang off the rear of the thorax; parent them all to the thorax
  // so a leg never inherits the abdomen's pump.
  bone(a, anchor, "thorax", { group: "leg", side, dir, len, slot: k });
  bone(b, add(anchor, mul(dir, len * 0.45)), a, { group: "leg", side, dir, len, slot: k });
  legMeta.push({ ids, anchor, dir, len, a, b, side });
  console.log(
    `  leg${k}(${side}) anchor=[${anchor.map((v) => v.toFixed(2))}] ` +
      `dir=[${dir.map((v) => v.toFixed(2))}] len=${len.toFixed(2)} n=${ids.length}`,
  );
});

// --- antennae: scape at the face, flagellum beyond ---
const antMeta = [];
antGroups.forEach((ids, k) => {
  if (ids.length < 30) return;
  const side = k === 0 ? "L" : "R";
  const anchor = anchorOf(ids, (i) => pz(i)); // rearmost slice sits on the face
  const { dir, len } = limbAxis(ids, anchor);
  const a = `ant${side}A`;
  const b = `ant${side}B`;
  bone(a, anchor, "head", { group: "antenna", side, dir, len });
  bone(b, add(anchor, mul(dir, len * 0.45)), a, { group: "antenna", side, dir, len });
  antMeta.push({ ids, anchor, dir, len, a, b, side });
  console.log(
    `  ant${side} anchor=[${anchor.map((v) => v.toFixed(2))}] len=${len.toFixed(2)} n=${ids.length}`,
  );
});

console.log(`skeleton: ${bones.length} joints`);

/* ------------------------------------------------------------------ *
 * 3. Skin weights
 * ------------------------------------------------------------------ */

const JOINTS = new Uint8Array(N * 4);
const WEIGHTS = new Float32Array(N * 4);

const smoothstep = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Accumulate an influence; the top four survive. */
const acc = new Map();
function put(name, w) {
  if (w <= 0.0005) return;
  acc.set(name, (acc.get(name) ?? 0) + w);
}
function flush(i) {
  const entries = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = entries.reduce((s, e) => s + e[1], 0) || 1;
  for (let k = 0; k < 4; k++) {
    const e = entries[k];
    JOINTS[i * 4 + k] = e ? boneIndex.get(e[0]) : 0;
    WEIGHTS[i * 4 + k] = e ? e[1] / total : 0;
  }
  acc.clear();
}

const limbOf = new Map(); // vertex -> { kind, meta }
for (const m of wingMeta) for (const i of m.ids) limbOf.set(i, { kind: "wing", m });
for (const m of legMeta) for (const i of m.ids) limbOf.set(i, { kind: "leg", m });
for (const m of antMeta) for (const i of m.ids) limbOf.set(i, { kind: "ant", m });

for (let i = 0; i < N; i++) {
  const x = px(i);
  const y = py(i);
  const z = pz(i);
  const hit = limbOf.get(i);

  if (hit) {
    const { m } = hit;
    const d = dot(sub([x, y, z], m.anchor), m.dir);
    const t = Math.max(0, d) / (m.len || 1);

    if (hit.kind === "wing") {
      // membrane: shoulder -> mid -> tip, each taking over gradually
      const toC = smoothstep(0.5, 0.86, t);
      const toB = smoothstep(0.14, 0.5, t) * (1 - toC);
      const toA = 1 - toB - toC;
      const rootBlend = smoothstep(0.0, 0.1, t); // fuse into the thorax at the joint
      put("thorax", toA * (1 - rootBlend));
      put(m.a, toA * rootBlend);
      put(m.b, toB);
      put(m.c, toC);
    } else if (hit.kind === "leg") {
      const toB = smoothstep(0.26, 0.62, t);
      const toA = 1 - toB;
      const rootBlend = smoothstep(0.0, 0.16, t);
      put("thorax", toA * (1 - rootBlend));
      put(m.a, toA * rootBlend);
      put(m.b, toB);
    } else {
      const toB = smoothstep(0.24, 0.6, t);
      const toA = 1 - toB;
      const rootBlend = smoothstep(0.0, 0.18, t);
      put("head", toA * (1 - rootBlend));
      put(m.a, toA * rootBlend);
      put(m.b, toB);
    }
    flush(i);
    continue;
  }

  // Body core. One axis — z — carries head, thorax and abdomen apart.
  const toHead = smoothstep(0.26, 0.42, z);
  const abd1 = smoothstep(-0.02, -0.2, z);
  const abd2 = smoothstep(-0.3, -0.55, z);
  const abd3 = smoothstep(-0.58, -0.78, z);

  const head = toHead;
  const rest = 1 - head;
  const tip = rest * abd3;
  const b2 = rest * abd2 * (1 - abd3);
  const b1 = rest * abd1 * (1 - abd2);
  const thx = rest - tip - b2 - b1;

  put("head", head);
  put("thorax", thx);
  put("abdomenA", b1);
  put("abdomenB", b2);
  put("abdomenTip", tip);
  flush(i);
}

/* ------------------------------------------------------------------ *
 * 4. Rebuild the document
 * ------------------------------------------------------------------ */

const buffer = root.listBuffers()[0];

const jointsAcc = doc
  .createAccessor("JOINTS_0")
  .setType("VEC4")
  .setArray(JOINTS)
  .setBuffer(buffer);
const weightsAcc = doc
  .createAccessor("WEIGHTS_0")
  .setType("VEC4")
  .setArray(WEIGHTS)
  .setBuffer(buffer);

srcPrim.setAttribute("JOINTS_0", jointsAcc);
srcPrim.setAttribute("WEIGHTS_0", weightsAcc);

// --- split the wing membrane into its own primitive ---
const isWingVert = new Uint8Array(N);
for (const m of wingMeta)
  for (const i of m.ids) {
    // only past the shoulder, so the split seam sits in skin the body still owns
    const d = dot(sub([px(i), py(i), pz(i)], m.anchor), m.dir);
    if (d / (m.len || 1) > 0.12) isWingVert[i] = 1;
  }

const srcIdx = srcPrim.getIndices();
const triCount = srcIdx.getCount() / 3;
const bodyTris = [];
const wingTris = [];
for (let t = 0; t < triCount; t++) {
  const a = srcIdx.getScalar(t * 3);
  const b = srcIdx.getScalar(t * 3 + 1);
  const c = srcIdx.getScalar(t * 3 + 2);
  const score = isWingVert[a] + isWingVert[b] + isWingVert[c];
  (score >= 2 ? wingTris : bodyTris).push(a, b, c);
}
console.log(`primitives: body=${bodyTris.length / 3} wing=${wingTris.length / 3}`);

const bodyMat = root.listMaterials()[0];
bodyMat.setName("bee_body").setMetallicFactor(0.0).setRoughnessFactor(0.82);

const wingMat = doc
  .createMaterial("bee_wing")
  .setBaseColorFactor([0.82, 0.85, 0.92, 0.34])
  .setAlphaMode("BLEND")
  .setDoubleSided(true)
  .setMetallicFactor(0.0)
  .setRoughnessFactor(0.14);

const wingPrim = doc
  .createPrimitive()
  .setMaterial(wingMat)
  .setIndices(
    doc
      .createAccessor()
      .setType("SCALAR")
      .setArray(new Uint32Array(wingTris))
      .setBuffer(buffer),
  );
for (const sem of srcPrim.listSemantics())
  wingPrim.setAttribute(sem, srcPrim.getAttribute(sem));

srcPrim.setIndices(
  doc
    .createAccessor()
    .setType("SCALAR")
    .setArray(new Uint32Array(bodyTris))
    .setBuffer(buffer),
);
srcMesh.addPrimitive(wingPrim);

// --- joint nodes, parented, with local translations ---
const nodes = bones.map((b) =>
  doc.createNode(b.name).setTranslation(
    b.parent
      ? sub(b.pos, bones[boneIndex.get(b.parent)].pos)
      : b.pos,
  ),
);
bones.forEach((b, i) => {
  if (b.parent) nodes[boneIndex.get(b.parent)].addChild(nodes[i]);
});

// Bind pose is axis-aligned everywhere, so the inverse bind matrix is a
// pure inverse translation — no basis to undo.
const ibm = new Float32Array(bones.length * 16);
bones.forEach((b, i) => {
  const m = ibm.subarray(i * 16, i * 16 + 16);
  m[0] = m[5] = m[10] = m[15] = 1;
  m[12] = -b.pos[0];
  m[13] = -b.pos[1];
  m[14] = -b.pos[2];
});

const skin = doc.createSkin("bee_skin");
nodes.forEach((nd) => skin.addJoint(nd));
skin.setSkeleton(nodes[0]);
skin.setInverseBindMatrices(
  doc.createAccessor().setType("MAT4").setArray(ibm).setBuffer(buffer),
);

const scene = root.listScenes()[0];
for (const nd of root.listNodes()) {
  if (nd.getMesh() === srcMesh) {
    nd.setSkin(skin);
    nd.setTranslation([0, 0, 0]);
  }
}
scene.addChild(nodes[0]);

// The runtime needs to know which axis each limb bends about; ship it with
// the asset rather than duplicating the numbers in the app.
doc.getRoot().setExtras({
  rig: bones.map((b) => ({
    name: b.name,
    group: b.group,
    side: b.side ?? null,
    rest: b.pos,
    dir: b.dir ?? null,
    len: b.len ?? null,
    slot: b.slot ?? null,
  })),
  anatomy: A,
});

doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
  method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
  quantizationBits: { POSITION: 14, NORMAL: 10, TEX_COORD: 12, WEIGHTS: 10, JOINTS: 8 },
});

await io.write(outPath, doc);
const { size } = await import("node:fs").then((fs) => fs.statSync(outPath));
console.log(`wrote ${outPath}  ${(size / 1e6).toFixed(1)}MB`);
