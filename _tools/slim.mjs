/**
 * Second pass on weight. The shipped GLBs were ~190k and ~290k triangles with
 * three 2048 JPEGs each — half a million triangles re-rendered through the
 * transmission material every frame. This lands the same silhouettes at a
 * weight the membrane can afford, with WebP textures.
 *
 *   node slim.mjs <in.glb> <out.glb> <targetTris> <texSize>
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, simplify, weld, prune, textureCompress } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import draco3d from "draco3dgltf";
import sharp from "sharp";

const [inPath, outPath, targetTrisArg, texArg] = process.argv.slice(2);
const targetTris = Number(targetTrisArg ?? 70000);
const texSize = Number(texArg ?? 1024);

await MeshoptSimplifier.ready;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "draco3d.encoder": await draco3d.createEncoderModule(),
  });

const doc = await io.read(inPath);
const root = doc.getRoot();

const count = () => {
  let n = 0;
  for (const m of root.listMeshes())
    for (const p of m.listPrimitives())
      n += (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;
  return n | 0;
};
const before = count();
const ratio = Math.min(1, targetTris / before);
console.log(`${inPath}: tris ${before} -> target ${targetTris} (ratio ${ratio.toFixed(4)})`);

// Tangents are a third of the vertex payload and three.js derives them in
// the shader for normal maps anyway.
for (const m of root.listMeshes())
  for (const p of m.listPrimitives()) {
    const t = p.getAttribute("TANGENT");
    if (t) { p.setAttribute("TANGENT", null); t.dispose(); }
  }

await doc.transform(
  weld({ tolerance: 0.00005 }),
  simplify({ simplifier: MeshoptSimplifier, ratio, error: 0.001, lockBorder: false }),
  dedup(),
  prune(),
  textureCompress({
    encoder: sharp,
    targetFormat: "webp",
    resize: [texSize, texSize],
    quality: 84,
  }),
);

await io.write(outPath, doc);
const { size } = await import("node:fs").then((fs) => fs.statSync(outPath));
console.log(`wrote ${outPath}  tris=${count()}  ${(size / 1e6).toFixed(2)}MB  extras=${Object.keys(root.getExtras()||{}).join(",")}`);
