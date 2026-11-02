/**
 * Soften the scan's petal creases: Laplacian smoothing on vertices that the
 * prep pass marked as sheet-like (COLOR_0.b, "thin", low), leaving the stem
 * and the stamen filaments alone. Runs on the heavy source; slim after.
 *
 *   node smooth-petals.mjs <in.glb> <out.glb> [iterations] [lambda]
 */
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";

const [inPath, outPath, itArg = "4", lamArg = "0.5"] = process.argv.slice(2);
const iterations = Number(itArg), lambda = Number(lamArg);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "draco3d.decoder": await draco3d.createDecoderModule(),
  "draco3d.encoder": await draco3d.createEncoderModule(),
});
const doc = await io.read(inPath);
for (const mesh of doc.getRoot().listMeshes()) for (const prim of mesh.listPrimitives()) {
  const pos = prim.getAttribute("POSITION"), col = prim.getAttribute("COLOR_0"), idx = prim.getIndices();
  if (!pos || !idx) continue;
  const N = pos.getCount();
  const P = new Float32Array(pos.getArray());
  const C = col ? col.getArray() : null;
  const ci = col ? col.getElementSize() : 0;
  const I = idx.getArray();
  // weld by position so smoothing crosses seams in the shell
  const key = new Map(); const rep = new Int32Array(N);
  for (let v = 0; v < N; v++) { const k = `${P[v*3].toFixed(5)},${P[v*3+1].toFixed(5)},${P[v*3+2].toFixed(5)}`; const r = key.get(k); if (r === undefined) { key.set(k, v); rep[v] = v; } else rep[v] = r; }
  const adj = Array.from({ length: N }, () => new Set());
  for (let t = 0; t < I.length; t += 3) { const a = rep[I[t]], b = rep[I[t+1]], c = rep[I[t+2]]; adj[a].add(b); adj[a].add(c); adj[b].add(a); adj[b].add(c); adj[c].add(a); adj[c].add(b); }
  const weight = new Float32Array(N);
  for (let v = 0; v < N; v++) { const thin = C ? C[v*ci + 2] : 0; const flex = C ? C[v*ci] : 1; weight[v] = (1 - Math.min(1, thin * 2.5)) * Math.min(1, flex * 1.6); }
  let cur = P;
  for (let it = 0; it < iterations; it++) {
    const next = new Float32Array(cur);
    for (let v = 0; v < N; v++) {
      if (rep[v] !== v) continue;
      const nb = adj[v]; if (nb.size < 3) continue;
      let ax = 0, ay = 0, az = 0; for (const u of nb) { ax += cur[u*3]; ay += cur[u*3+1]; az += cur[u*3+2]; }
      const k = lambda * weight[v] / nb.size;
      next[v*3] += (ax - nb.size * cur[v*3]) * k; next[v*3+1] += (ay - nb.size * cur[v*3+1]) * k; next[v*3+2] += (az - nb.size * cur[v*3+2]) * k;
    }
    for (let v = 0; v < N; v++) if (rep[v] !== v) { const r = rep[v]; next[v*3] = next[r*3]; next[v*3+1] = next[r*3+1]; next[v*3+2] = next[r*3+2]; }
    cur = next;
  }
  pos.setArray(cur);
  // normals: recompute from the smoothed faces
  const nrm = prim.getAttribute("NORMAL");
  if (nrm) {
    const Nn = new Float32Array(N * 3);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], b = I[t+1], c = I[t+2];
      const ax = cur[b*3]-cur[a*3], ay = cur[b*3+1]-cur[a*3+1], az = cur[b*3+2]-cur[a*3+2];
      const bx = cur[c*3]-cur[a*3], by = cur[c*3+1]-cur[a*3+1], bz = cur[c*3+2]-cur[a*3+2];
      const nx = ay*bz-az*by, ny = az*bx-ax*bz, nz = ax*by-ay*bx;
      for (const v of [a,b,c]) { const r = rep[v]; Nn[r*3]+=nx; Nn[r*3+1]+=ny; Nn[r*3+2]+=nz; }
    }
    for (let v = 0; v < N; v++) { const r = rep[v]; const l = Math.hypot(Nn[r*3],Nn[r*3+1],Nn[r*3+2]) || 1; Nn[v*3]=Nn[r*3]/l; Nn[v*3+1]=Nn[r*3+1]/l; Nn[v*3+2]=Nn[r*3+2]/l; }
    nrm.setArray(Nn);
  }
  console.log(`smoothed ${N} verts, ${iterations} it, lambda ${lambda}`);
}
await io.write(outPath, doc);
console.log("wrote", outPath);
