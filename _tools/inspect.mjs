import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
  });

const path = process.argv[2];
const doc = await io.read(path);
const root = doc.getRoot();

console.log("=== FILE:", path);
console.log("extensions:", root.listExtensionsUsed().map((e) => e.extensionName));
console.log("scenes:", root.listScenes().length);
console.log("animations:", root.listAnimations().map((a) => a.getName()));
console.log("skins:", root.listSkins().length);

const meshes = root.listMeshes();
console.log("meshes:", meshes.length);
for (const m of meshes) {
  for (const prim of m.listPrimitives()) {
    const pos = prim.getAttribute("POSITION");
    const idx = prim.getIndices();
    console.log(
      `  mesh "${m.getName()}" prim: verts=${pos.getCount()} tris=${idx ? idx.getCount() / 3 : "n/a"} attrs=${prim.listSemantics()}`,
    );
    const min = pos.getMin([]);
    const max = pos.getMax([]);
    console.log(
      `    bbox min=[${min.map((v) => v.toFixed(3))}] max=[${max.map((v) => v.toFixed(3))}]`,
    );
  }
}

console.log("nodes:");
for (const n of root.listNodes()) {
  console.log(
    `  "${n.getName()}" mesh=${n.getMesh()?.getName() ?? "-"} children=${n.listChildren().length} t=${n.getTranslation().map((v) => v.toFixed(2))} s=${n.getScale().map((v) => v.toFixed(2))}`,
  );
}

console.log("materials:");
for (const mat of root.listMaterials()) {
  console.log(
    `  "${mat.getName()}" base=${mat.getBaseColorFactor()} metal=${mat.getMetallicFactor()} rough=${mat.getRoughnessFactor()}`,
  );
}

console.log("textures:");
for (const t of root.listTextures()) {
  const img = t.getImage();
  console.log(
    `  "${t.getName()}" ${t.getMimeType()} size=${img ? (img.byteLength / 1e6).toFixed(1) + "MB" : "?"} dims=${JSON.stringify(t.getSize())}`,
  );
}
