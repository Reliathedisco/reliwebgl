/**
 * Prepare the blossom spray.
 *
 * A bone rig is the wrong tool here: this is a woody stem carrying several
 * flowers, dozens of petals and a hundred loose stamen filaments, all welded
 * into one shell. Instead of skinning it, three fields are baked per vertex
 * and read by a vertex shader at runtime:
 *
 *   COLOR_0.r  flex   — normalised reach from the stem base; petal tips bend
 *                       most, the woody stem does not bend at all
 *   COLOR_0.g  phase  — a per-cluster random offset so neighbouring flowers
 *                       do not sway in lockstep
 *   COLOR_0.b  thin   — how filament-like the neighbourhood is; the stamens
 *                       shiver, the petals only breathe
 *
 *   node blossom.mjs work/blossom-raw.glb ../public/models/blossom.glb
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
const prim = root.listMeshes()[0].listPrimitives()[0];
const POS = prim.getAttribute("POSITION");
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

const min = POS.getMin([]);
const max = POS.getMax([]);
// The stem leaves the frame at the bottom; that is the anchor everything
// else hangs off.
const base = [(min[0] + max[0]) / 2, min[1], (min[2] + max[2]) / 2];

// --- thinness: count neighbours in a coarse grid. A stamen filament sits in
// a nearly empty cell; the middle of a petal does not.
const CELL = 0.045;
const density = new Map();
const keyOf = (i) =>
  `${Math.floor(V[i * 3] / CELL)},${Math.floor(V[i * 3 + 1] / CELL)},${Math.floor(V[i * 3 + 2] / CELL)}`;
for (let i = 0; i < N; i++) {
  const k = keyOf(i);
  density.set(k, (density.get(k) ?? 0) + 1);
}
let peak = 0;
for (const c of density.values()) peak = Math.max(peak, c);

// --- phase: one random value per fist-sized cluster, so a whole flower head
// moves together instead of dissolving into per-vertex noise.
const CLUSTER = 0.3;
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
};

let reachMax = 0;
const reach = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const dx = V[i * 3] - base[0];
  const dy = V[i * 3 + 1] - base[1];
  const dz = V[i * 3 + 2] - base[2];
  // vertical run counts less than lateral overhang — a tip out on a limb is
  // floppier than the same distance straight up the trunk
  const d = Math.hypot(dx * 1.35, dy * 0.8, dz * 1.35);
  reach[i] = d;
  reachMax = Math.max(reachMax, d);
}

const COLOR = new Float32Array(N * 4);
for (let i = 0; i < N; i++) {
  const flex = Math.pow(Math.min(1, reach[i] / reachMax), 1.55);
  const cKey = `${Math.floor(V[i * 3] / CLUSTER)},${Math.floor(V[i * 3 + 1] / CLUSTER)},${Math.floor(V[i * 3 + 2] / CLUSTER)}`;
  const phase = hash(cKey);
  const occupancy = (density.get(keyOf(i)) ?? 1) / peak;
  const thin = Math.pow(1 - Math.min(1, occupancy * 5.5), 2.2);

  COLOR[i * 4] = flex;
  COLOR[i * 4 + 1] = phase;
  COLOR[i * 4 + 2] = thin;
  COLOR[i * 4 + 3] = 1;
}

let thinCount = 0;
for (let i = 0; i < N; i++) if (COLOR[i * 4 + 2] > 0.5) thinCount++;
console.log(
  `verts=${N}  base=[${base.map((v) => v.toFixed(2))}]  ` +
    `reachMax=${reachMax.toFixed(2)}  filament-ish=${((thinCount / N) * 100).toFixed(1)}%`,
);

prim.setAttribute(
  "COLOR_0",
  doc
    .createAccessor("COLOR_0")
    .setType("VEC4")
    .setArray(COLOR)
    .setBuffer(root.listBuffers()[0]),
);

const mat = root.listMaterials()[0];
mat.setName("blossom").setMetallicFactor(0).setRoughnessFactor(0.74);

doc.getRoot().setExtras({ base, reachMax });

doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
  method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
  quantizationBits: { POSITION: 14, NORMAL: 10, TEX_COORD: 12, COLOR: 10 },
});

await io.write(outPath, doc);
const { size } = await import("node:fs").then((fs) => fs.statSync(outPath));
console.log(`wrote ${outPath}  ${(size / 1e6).toFixed(1)}MB`);
