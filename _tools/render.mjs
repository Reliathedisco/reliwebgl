/**
 * Headless preview renderer. Rasterises a GLB primitive with flat lambert
 * shading and an optional per-vertex region tint, so bone placement can be
 * checked against what the mesh actually looks like instead of a point cloud.
 *
 *   node render.mjs <in.glb> <out.png> [--tint region.json]
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import sharp from "sharp";
import fs from "node:fs";

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });

const [inPath, outPath] = process.argv.slice(2);
const tintArg = process.argv.indexOf("--tint");
const tintPath = tintArg > -1 ? process.argv[tintArg + 1] : null;

const doc = await io.read(inPath);
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const pos = prim.getAttribute("POSITION");
const nrm = prim.getAttribute("NORMAL");
const idx = prim.getIndices();
const triCount = idx ? idx.getCount() / 3 : pos.getCount() / 3;

// Optional region ids per vertex, plus a palette, to visualise segmentation.
let regions = null;
let palette = null;
if (tintPath) {
  const j = JSON.parse(fs.readFileSync(tintPath, "utf8"));
  regions = j.regions;
  palette = j.palette;
}

const S = 620; // per-view tile
const min = pos.getMin([]);
const max = pos.getMax([]);
const centre = [0, 1, 2].map((i) => (min[i] + max[i]) / 2);
const radius =
  Math.max(...[0, 1, 2].map((i) => max[i] - min[i])) / 2 || 1;

/** Four fixed cameras: front, side, top, three-quarter. */
const VIEWS = [
  { name: "front", yaw: 0, pitch: 0 },
  { name: "side", yaw: Math.PI / 2, pitch: 0 },
  { name: "top", yaw: 0, pitch: -Math.PI / 2 + 0.001 },
  { name: "3/4", yaw: -0.9, pitch: -0.45 },
];

function rotate(v, yaw, pitch) {
  const [x0, y0, z0] = v;
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const x1 = x0 * cy + z0 * sy;
  const z1 = -x0 * sy + z0 * cy;
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  const y2 = y0 * cp - z1 * sp;
  const z2 = y0 * sp + z1 * cp;
  return [x1, y2, z2];
}

const tiles = [];

for (const view of VIEWS) {
  const rgb = new Uint8Array(S * S * 3).fill(16);
  const depth = new Float32Array(S * S).fill(-Infinity);
  const scale = (S * 0.42) / radius;

  const va = [0, 0, 0];
  const vb = [0, 0, 0];
  const vc = [0, 0, 0];
  const na = [0, 0, 0];

  const P = new Float32Array(9);
  const N = new Float32Array(9);

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getScalar(t * 3) : t * 3;
    const i1 = idx ? idx.getScalar(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getScalar(t * 3 + 2) : t * 3 + 2;
    const ids = [i0, i1, i2];

    for (let k = 0; k < 3; k++) {
      pos.getElement(ids[k], k === 0 ? va : k === 1 ? vb : vc);
      const src = k === 0 ? va : k === 1 ? vb : vc;
      const r = rotate(
        [src[0] - centre[0], src[1] - centre[1], src[2] - centre[2]],
        view.yaw,
        view.pitch,
      );
      P[k * 3] = S / 2 + r[0] * scale;
      P[k * 3 + 1] = S / 2 - r[1] * scale;
      P[k * 3 + 2] = r[2];
      if (nrm) {
        nrm.getElement(ids[k], na);
        const rn = rotate(na, view.yaw, view.pitch);
        N[k * 3] = rn[0];
        N[k * 3 + 1] = rn[1];
        N[k * 3 + 2] = rn[2];
      }
    }

    const minX = Math.max(0, Math.floor(Math.min(P[0], P[3], P[6])));
    const maxX = Math.min(S - 1, Math.ceil(Math.max(P[0], P[3], P[6])));
    const minY = Math.max(0, Math.floor(Math.min(P[1], P[4], P[7])));
    const maxY = Math.min(S - 1, Math.ceil(Math.max(P[1], P[4], P[7])));
    if (minX > maxX || minY > maxY) continue;

    const area =
      (P[3] - P[0]) * (P[7] - P[1]) - (P[6] - P[0]) * (P[4] - P[1]);
    if (Math.abs(area) < 1e-9) continue;

    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 =
          ((P[3] - px) * (P[7] - py) - (P[6] - px) * (P[4] - py)) / area;
        const w1 =
          ((P[6] - px) * (P[1] - py) - (P[0] - px) * (P[7] - py)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;

        const z = w0 * P[2] + w1 * P[5] + w2 * P[8];
        const o = y * S + x;
        if (z <= depth[o]) continue;
        depth[o] = z;

        let nx = w0 * N[0] + w1 * N[3] + w2 * N[6];
        let ny = w0 * N[1] + w1 * N[4] + w2 * N[7];
        let nz = w0 * N[2] + w1 * N[5] + w2 * N[8];
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;

        // key light over the shoulder, cool fill from below
        const key = Math.max(0, nx * 0.4 + ny * 0.55 + nz * 0.73);
        const fill = Math.max(0, -ny * 0.5 + nz * 0.4);
        let r = 0.24 + key * 0.85 + fill * 0.16;
        let g = 0.24 + key * 0.82 + fill * 0.2;
        let b = 0.26 + key * 0.78 + fill * 0.3;

        if (regions) {
          const c = palette[regions[i0]] ?? [128, 128, 128];
          r = (c[0] / 255) * (0.35 + key * 0.9);
          g = (c[1] / 255) * (0.35 + key * 0.9);
          b = (c[2] / 255) * (0.35 + key * 0.9);
        }

        rgb[o * 3] = Math.min(255, r * 255);
        rgb[o * 3 + 1] = Math.min(255, g * 255);
        rgb[o * 3 + 2] = Math.min(255, b * 255);
      }
    }
  }

  tiles.push(
    await sharp(Buffer.from(rgb), { raw: { width: S, height: S, channels: 3 } })
      .png()
      .toBuffer(),
  );
  process.stderr.write(`rendered ${view.name}\n`);
}

await sharp({
  create: {
    width: S * 2,
    height: S * 2,
    channels: 3,
    background: { r: 10, g: 10, b: 12 },
  },
})
  .composite([
    { input: tiles[0], left: 0, top: 0 },
    { input: tiles[1], left: S, top: 0 },
    { input: tiles[2], left: 0, top: S },
    { input: tiles[3], left: S, top: S },
  ])
  .png()
  .toFile(outPath);

console.log("wrote", outPath, "(front | side / top | 3-quarter)");
