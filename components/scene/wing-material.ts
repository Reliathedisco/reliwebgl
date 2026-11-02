import * as THREE from "three";

/**
 * A bee's wing is a film of chitin a few microns thick: nearly clear, ringed
 * by a darker vein along its margin, and it throws thin-film colour — the
 * oil-on-water shift — wherever it catches the light.
 *
 * The membrane is flat and carries no UVs, so neither a fresnel term nor a
 * texture can find its border. The border is found once, on the geometry:
 * every vertex gets its distance to the nearest open edge of the mesh. Along
 * a boundary triangle that distance interpolates exactly, so the fragment
 * shader can draw a line far thinner than the triangles it sits on.
 *
 * On top of that: iridescence and a clear coat for the reflection, a fresnel
 * rim for the glint as the wing turns edge-on, and specular that raises the
 * alpha, so a reflection on a nearly clear wing still reads as a reflection.
 */

const EDGE_ATTR = "aEdge";

/** distance from p to the segment ab */
function segDist(
  px: number, py: number, pz: number,
  ax: number, ay: number, az: number,
  bx: number, by: number, bz: number,
) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const len = abx * abx + aby * aby + abz * abz;
  const t = len > 0 ? Math.min(1, Math.max(0, (apx * abx + apy * aby + apz * abz) / len)) : 0;
  const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Bakes each vertex's distance to the membrane's open border into `aEdge`,
 * in the mesh's own units. Returns the mesh's largest extent, which the
 * line width is scaled against.
 */
function bakeEdgeDistance(geometry: THREE.BufferGeometry) {
  const pos = geometry.getAttribute("position");
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  const extent = box ? Math.max(...box.getSize(new THREE.Vector3()).toArray()) : 1;
  if (geometry.getAttribute(EDGE_ATTR)) return extent;

  const n = pos.count;
  // weld by position first, or a UV/normal seam reads as a border
  const weld = new Uint32Array(n);
  const seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const key = `${pos.getX(i).toFixed(4)},${pos.getY(i).toFixed(4)},${pos.getZ(i).toFixed(4)}`;
    const at = seen.get(key);
    if (at === undefined) seen.set(key, i);
    weld[i] = at ?? i;
  }

  const index = geometry.getIndex();
  const tris = index ? index.count : n;
  const vert = (k: number) => weld[index ? index.getX(k) : k];
  const uses = new Map<number, number>();
  for (let k = 0; k < tris; k += 3) {
    for (let e = 0; e < 3; e++) {
      const a = vert(k + e);
      const b = vert(k + ((e + 1) % 3));
      const key = a < b ? a * n + b : b * n + a;
      uses.set(key, (uses.get(key) ?? 0) + 1);
    }
  }

  const segs: number[] = [];
  for (const [key, count] of uses) {
    if (count !== 1) continue;
    const a = Math.floor(key / n);
    const b = key % n;
    segs.push(pos.getX(a), pos.getY(a), pos.getZ(a), pos.getX(b), pos.getY(b), pos.getZ(b));
  }

  const dist = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i);
    let best = segs.length ? Infinity : extent;
    for (let s = 0; s < segs.length; s += 6) {
      const d = segDist(px, py, pz, segs[s], segs[s + 1], segs[s + 2], segs[s + 3], segs[s + 4], segs[s + 5]);
      if (d < best) best = d;
    }
    dist[i] = best;
  }
  geometry.setAttribute(EDGE_ATTR, new THREE.BufferAttribute(dist, 1));
  return extent;
}

export class WingMaterial extends THREE.MeshPhysicalMaterial {
  readonly wing = {
    uEdgeColor: { value: new THREE.Color(1, 0.93, 0.8) },
    /** line half-width, mesh units */
    uEdgeWidth: { value: 0.011 },
    uEdge: { value: 0.7 },
    uRim: { value: 0.3 },
    /** how far a highlight raises the alpha */
    uSpecAlpha: { value: 0.55 },
  };

  constructor(source: THREE.MeshStandardMaterial, geometry: THREE.BufferGeometry) {
    super({
      name: "bee_wing",
      // a smoky film, not a frosted one: what the membrane shows is mostly
      // what it reflects, and the margin
      color: source.color.clone().multiplyScalar(0.3),
      opacity: source.opacity,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      metalness: 0,
      roughness: 0.1,
      iridescence: 0.85,
      iridescenceIOR: 1.33,
      iridescenceThicknessRange: [180, 560],
      clearcoat: 0.35,
      clearcoatRoughness: 0.06,
      envMapIntensity: 0.9,
    });

    const extent = bakeEdgeDistance(geometry);
    // a hair of the whole span: the margin vein, not a stroke around it
    this.wing.uEdgeWidth.value = extent * 0.007;

    this.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.wing);
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          attribute float aEdge;
          varying float vEdge;
          `,
        )
        .replace(
          "#include <begin_vertex>",
          /* glsl */ `
          #include <begin_vertex>
          vEdge = aEdge;
          `,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          /* glsl */ `
          #include <common>
          varying float vEdge;
          uniform vec3  uEdgeColor;
          uniform float uEdgeWidth;
          uniform float uEdge;
          uniform float uRim;
          uniform float uSpecAlpha;
          `,
        )
        .replace(
          "#include <opaque_fragment>",
          /* glsl */ `
          #include <opaque_fragment>
          // the margin: at least a pixel wide at any distance, antialiased
          float aa = fwidth(vEdge);
          float w = max(uEdgeWidth, aa * 1.2);
          float margin = 1.0 - smoothstep(w - aa, w + aa, vEdge);
          // one faint inner vein, running parallel to the margin
          float vein = 1.0 - smoothstep(0.0, aa * 1.5 + uEdgeWidth * 0.4,
                                        abs(vEdge - uEdgeWidth * 6.0));
          float line = max(margin, vein * 0.22) * uEdge;
          // edge-on, the whole film catches the light
          float rim = pow(1.0 - abs(dot(normal, geometryViewDir)), 3.0) * uRim;
          // only a real highlight raises the alpha; the film's broad sheen
          // stays as clear as the membrane it lies on
          float glint = smoothstep(0.18, 0.9, dot(totalSpecular, vec3(0.3333))) * uSpecAlpha;
          // the outline blurs out with the membrane while it beats
          float held = clamp(opacity * 1.9, 0.0, 1.0);
          gl_FragColor.rgb += uEdgeColor * (line + rim * 0.6) * held;
          gl_FragColor.a = clamp(gl_FragColor.a + (line * 0.8 + rim * 0.3) * held + glint, 0.0, 1.0);
          `,
        );
    };
  }

  customProgramCacheKey() {
    return "bee-wing";
  }

  /** once a frame: the relight lifts the reflection and the margin */
  update(relight: number, env: THREE.Texture | null) {
    // only a material's own envMap honours envMapIntensity; the scene's
    // environment would pin it to scene.environmentIntensity
    if (this.envMap !== env) {
      this.envMap = env;
      this.needsUpdate = true;
    }
    this.envMapIntensity = 0.9 + relight * 0.7;
    this.iridescence = 0.85 + relight * 0.15;
    this.wing.uEdge.value = 0.7 + relight * 0.3;
    this.wing.uRim.value = 0.3 + relight * 0.2;
  }
}
