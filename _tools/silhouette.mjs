import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });

const doc = await io.read(process.argv[2]);
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const pos = prim.getAttribute("POSITION");
const n = pos.getCount();

const min = pos.getMin([]);
const max = pos.getMax([]);
const ext = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];

const W = 78;
const H = 34;

function project(a, b, labelA, labelB) {
  const grid = Array.from({ length: H }, () => new Array(W).fill(0));
  const v = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    pos.getElement(i, v);
    const u = (v[a] - min[a]) / ext[a];
    const w = (v[b] - min[b]) / ext[b];
    const gx = Math.min(W - 1, Math.max(0, Math.round(u * (W - 1))));
    const gy = Math.min(H - 1, Math.max(0, Math.round((1 - w) * (H - 1))));
    grid[gy][gx]++;
  }
  let peak = 0;
  for (const row of grid) for (const c of row) peak = Math.max(peak, c);
  const ramp = " .:-=+*#%@";
  console.log(`\n=== ${labelA} (right) vs ${labelB} (up) ===`);
  for (const row of grid) {
    console.log(
      row
        .map((c) => {
          if (!c) return " ";
          const t = Math.log1p(c) / Math.log1p(peak);
          return ramp[Math.min(ramp.length - 1, Math.max(1, Math.round(t * 9)))];
        })
        .join(""),
    );
  }
}

console.log("verts", n, "bbox", min, max, "extent", ext);
project(0, 1, "X", "Y");
project(0, 2, "X", "Z");
project(2, 1, "Z", "Y");
