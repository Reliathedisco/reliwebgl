/**
 * Anatomy probe. Slices the bee along each axis and reports how much mesh
 * lives in each slab and how far it spreads, so limb boundaries can be read
 * off measurements instead of guessed.
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });

const doc = await io.read(process.argv[2]);
const pos = doc.getRoot().listMeshes()[0].listPrimitives()[0].getAttribute("POSITION");
const n = pos.getCount();
const V = new Float32Array(n * 3);
const v = [0, 0, 0];
for (let i = 0; i < n; i++) {
  pos.getElement(i, v);
  V[i * 3] = v[0];
  V[i * 3 + 1] = v[1];
  V[i * 3 + 2] = v[2];
}

function slab(axis, label, bins = 24) {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const val = V[i * 3 + axis];
    if (val < lo) lo = val;
    if (val > hi) hi = val;
  }
  const step = (hi - lo) / bins;
  console.log(`\n=== slices along ${label}  [${lo.toFixed(3)} .. ${hi.toFixed(3)}] ===`);
  console.log("  range            count    |x|max   ymin   ymax   |z|max");
  for (let b = 0; b < bins; b++) {
    const a = lo + b * step;
    const z = a + step;
    let count = 0;
    let axmax = 0;
    let ymin = Infinity;
    let ymax = -Infinity;
    let azmax = 0;
    for (let i = 0; i < n; i++) {
      const val = V[i * 3 + axis];
      if (val < a || val >= z) continue;
      count++;
      axmax = Math.max(axmax, Math.abs(V[i * 3]));
      ymin = Math.min(ymin, V[i * 3 + 1]);
      ymax = Math.max(ymax, V[i * 3 + 1]);
      azmax = Math.max(azmax, Math.abs(V[i * 3 + 2]));
    }
    if (!count) continue;
    const bar = "#".repeat(Math.round((count / n) * 260));
    console.log(
      `  ${a.toFixed(2)}..${z.toFixed(2)}  ${String(count).padStart(7)}  ` +
        `${axmax.toFixed(2)}  ${(ymin === Infinity ? 0 : ymin).toFixed(2)}  ` +
        `${(ymax === -Infinity ? 0 : ymax).toFixed(2)}  ${azmax.toFixed(2)}  ${bar}`,
    );
  }
}

slab(2, "Z (head +Z -> abdomen -Z)");
slab(1, "Y (up)");
slab(0, "X (wingspan)");

// Where do the wings start? Walk outward in |x| and watch the Y band collapse
// to a thin sheet — that is the wing membrane leaving the furry body.
console.log("\n=== |X| shells: y-spread and z-centroid ===");
for (let s = 0; s < 20; s++) {
  const a = s * 0.05;
  const b = a + 0.05;
  let count = 0;
  let ymin = Infinity;
  let ymax = -Infinity;
  let zsum = 0;
  let yPos = 0;
  for (let i = 0; i < n; i++) {
    const ax = Math.abs(V[i * 3]);
    if (ax < a || ax >= b) continue;
    count++;
    ymin = Math.min(ymin, V[i * 3 + 1]);
    ymax = Math.max(ymax, V[i * 3 + 1]);
    zsum += V[i * 3 + 2];
    if (V[i * 3 + 1] > 0.02) yPos++;
  }
  if (!count) continue;
  console.log(
    `  |x| ${a.toFixed(2)}..${b.toFixed(2)}  n=${String(count).padStart(6)}  ` +
      `y[${ymin.toFixed(2)},${ymax.toFixed(2)}]  zc=${(zsum / count).toFixed(2)}  ` +
      `above-y0=${((yPos / count) * 100).toFixed(0)}%`,
  );
}
