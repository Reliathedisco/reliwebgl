/**
 * The type lens, as a displacement map (components/type/glass-type).
 *
 * Red and green carry the bend (0.5 is none) and alpha the falloff;
 * composited over neutral grey, the field is zero everywhere the lens is
 * not. The bend pulls toward the centre and dies at the centre and the rim,
 * so the type swells under the pointer and the edge of the lens is where it
 * visibly moves — the way the sheet reads. Drawn once, on the client.
 */
export function lensMap(size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(size, size);
  const h = size / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5 - h) / h;
      const dy = (y + 0.5 - h) / h;
      const r = Math.hypot(dx, dy);
      const p = (y * size + x) * 4;
      const w = r < 1 ? (1 - r * r) ** 2 : 0;
      const bend = r > 1e-4 ? -Math.sin(Math.PI * Math.min(r, 1)) / r : 0;
      img.data[p] = 128 + 127 * dx * bend;
      img.data[p + 1] = 128 + 127 * dy * bend;
      img.data[p + 2] = 128;
      img.data[p + 3] = 255 * w;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c.toDataURL("image/png");
}
