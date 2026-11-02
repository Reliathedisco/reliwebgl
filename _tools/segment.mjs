/**
 * Anatomical segmentation of a fused Meshy bee.
 *
 * Meshy returns one welded shell with no parts and no rig, so limbs have to be
 * recovered from the geometry itself. Region masks (below the body, outboard
 * and high, forward of the face) isolate candidate limb volumes; connected
 * components in a voxel grid then separate the individual legs, wings and
 * antennae, which are physically disjoint out there even though the shell is
 * continuous where they meet the thorax.
 *
 *   node segment.mjs work/bee-raw.glb work/regions.json
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import fs from "node:fs";

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });

const [inPath, outPath] = process.argv.slice(2);
const doc = await io.read(inPath);
const pos = doc.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute("POSITION");
const n = pos.getCount();
const V = new Float32Array(n * 3);
{
  const v = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    pos.getElement(i, v);
    V[i * 3] = v[0];
    V[i * 3 + 1] = v[1];
    V[i * 3 + 2] = v[2];
  }
}

/** Boundaries read off measure.mjs, in the model's own units. */
export const ANATOMY = {
  legCeiling: -0.3, // body underside; anything lower is leg
  wingFloor: 0.17, // wings ride above the thorax shoulder
  wingOutboard: 0.34, // ...and outboard of it
  antennaFront: 0.63, // the face ends here
  headBack: 0.3,
  thoraxBack: -0.06,
};

const VOX = 0.02;

/** Label connected components of a vertex subset in a voxel grid. */
function components(indices, voxel = VOX) {
  const key = (a, b, c) => `${a},${b},${c}`;
  const cellOf = new Map();
  for (const i of indices) {
    const a = Math.floor(V[i * 3] / voxel);
    const b = Math.floor(V[i * 3 + 1] / voxel);
    const c = Math.floor(V[i * 3 + 2] / voxel);
    const k = key(a, b, c);
    let bucket = cellOf.get(k);
    if (!bucket) cellOf.set(k, (bucket = []));
    bucket.push(i);
  }

  const seen = new Set();
  const out = [];
  for (const start of cellOf.keys()) {
    if (seen.has(start)) continue;
    const stack = [start];
    seen.add(start);
    const members = [];
    while (stack.length) {
      const k = stack.pop();
      members.push(...cellOf.get(k));
      const [a, b, c] = k.split(",").map(Number);
      for (let da = -1; da <= 1; da++)
        for (let db = -1; db <= 1; db++)
          for (let dc = -1; dc <= 1; dc++) {
            if (!da && !db && !dc) continue;
            const nk = key(a + da, b + db, c + dc);
            if (cellOf.has(nk) && !seen.has(nk)) {
              seen.add(nk);
              stack.push(nk);
            }
          }
    }
    out.push(members);
  }
  return out.sort((a, b) => b.length - a.length);
}

const centroid = (ids) => {
  const c = [0, 0, 0];
  for (const i of ids) {
    c[0] += V[i * 3];
    c[1] += V[i * 3 + 1];
    c[2] += V[i * 3 + 2];
  }
  return c.map((x) => x / ids.length);
};

const collect = (test) => {
  const out = [];
  for (let i = 0; i < n; i++)
    if (test(V[i * 3], V[i * 3 + 1], V[i * 3 + 2])) out.push(i);
  return out;
};

const A = ANATOMY;

const legPool = collect((x, y) => y < A.legCeiling);
const wingPool = collect((x, y) => Math.abs(x) > A.wingOutboard && y > A.wingFloor);
const antPool = collect((x, y, z) => z > A.antennaFront && Math.abs(x) < 0.34);

console.log(`pools  legs=${legPool.length}  wings=${wingPool.length}  antennae=${antPool.length}`);

for (const [label, pool] of [
  ["LEG", legPool],
  ["WING", wingPool],
  ["ANTENNA", antPool],
]) {
  const comps = components(pool);
  console.log(`\n${label}: ${comps.length} components`);
  comps.slice(0, 10).forEach((c, i) => {
    const [cx, cy, cz] = centroid(c);
    console.log(
      `  #${i} n=${String(c.length).padStart(5)} centroid=[${cx.toFixed(2)}, ${cy.toFixed(2)}, ${cz.toFixed(2)}]`,
    );
  });
}

// Paint every vertex so the split can be checked against a render rather than
// trusted from centroid arithmetic.
const regions = new Int16Array(n).fill(0);
const palette = [
  [70, 70, 78], // 0 unassigned body
  [235, 92, 92], // 1..  leg components
  [242, 150, 60],
  [238, 214, 72],
  [120, 214, 96],
  [80, 208, 200],
  [96, 150, 245],
  [168, 118, 240],
  [240, 110, 200],
  [150, 90, 60],
  [200, 200, 200],
  [110, 60, 30],
  [40, 120, 60],
];

const legComps = components(legPool);
legComps.slice(0, 8).forEach((c, i) => {
  for (const v of c) regions[v] = 1 + (i % 8);
});

const wingComps = components(wingPool);
wingComps.slice(0, 2).forEach((c, i) => {
  for (const v of c) regions[v] = 9 + i;
});

const antComps = components(antPool);
antComps.slice(0, 4).forEach((c) => {
  for (const v of c) regions[v] = 11;
});

fs.writeFileSync(
  outPath,
  JSON.stringify({ palette, regions: Array.from(regions) }),
);
console.log("\nwrote", outPath);
