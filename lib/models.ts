/**
 * Phones get lighter cuts of both models: half-size textures and fewer
 * triangles, about a megabyte less over the air. The media queries match the
 * preload links in app/layout.tsx, so each device fetches exactly one cut.
 */
const phone = typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;

export const BEE_MODEL = phone ? "/models/bee-phone.glb" : "/models/bee.glb";
export const BLOSSOM_MODEL = phone ? "/models/blossom-phone.glb" : "/models/blossom.glb";
