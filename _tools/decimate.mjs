/**
 * Meshy hands back ~2.5M triangles and 4K textures — beautiful, unusable on
 * the web. This lands the same silhouette at a weight a browser can hold.
 *
 *   node decimate.mjs <in.glb> <out.glb> <targetTris> <texSize>
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, simplify, weld, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import draco3d from "draco3dgltf";
import sharp from "sharp";

const [inPath, outPath, targetTrisArg, texArg] = process.argv.slice(2);
const targetTris = Number(targetTrisArg ?? 150000);
const texSize = Number(texArg ?? 2048);

await MeshoptSimplifier.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "draco3d.encoder": await draco3d.createEncoderModule(),
  });

const doc = await io.read(inPath);
const root = doc.getRoot();

let before = 0;
for (const m of root.listMeshes())
  for (const p of m.listPrimitives())
    before += (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;

const ratio = Math.min(1, targetTris / before);
console.log(`tris ${before | 0} -> target ${targetTris} (ratio ${ratio.toFixed(4)})`);

await doc.transform(
  weld({ tolerance: 0.00005 }),
  simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.0012, lockBorder: false }),
  dedup(),
  prune(),
  textureCompress({
    encoder: sharp,
    targetFormat: "jpeg",
    resize: [texSize, texSize],
    quality: 88,
  }),
);

let after = 0;
for (const m of root.listMeshes())
  for (const p of m.listPrimitives())
    after += (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;

await io.write(outPath, doc);

const { size } = await import("node:fs").then((fs) => fs.statSync(outPath));
console.log(`wrote ${outPath}  tris=${after | 0}  ${(size / 1e6).toFixed(1)}MB`);
