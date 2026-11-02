"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { CARD, FILM, FILM_Z, clamp, lerp, smoothstep } from "@/lib/glass";
import { stage } from "@/lib/stage-store";
import { filmMap } from "@/lib/anchors";

/**
 * The plate, inside the scene rather than behind the canvas.
 *
 * It has to be a real object in the 3D world: the membrane refracts what is
 * in front of it in the render, so a DOM <video> under the canvas would sit
 * outside the glass entirely and the whole conceit would collapse into a
 * transparent overlay.
 *
 * It is also the window. Full-bleed at first, it racks down to a card as
 * the bee climbs — a transform, on the rack ease, about a point a little
 * above centre — and the page's own dark ground appears around it. The
 * plane sits in front of the depth the render starts at, so it is the card
 * that hides the rendered bee until the bee crosses its bottom edge. The
 * geometry shows only the top CARD.cropY of the frame: that bottom edge is
 * the line the filmed bee runs into and the render runs out from under.
 *
 * The engine owns the playhead (gated seek, hooks/use-glass-engine). This
 * plane only uploads a frame when one has actually landed.
 */
export function Film({ video }: { video: HTMLVideoElement | null }) {
  const { camera, viewport } = useThree();
  const group = useRef<THREE.Group>(null);
  const mesh = useRef<THREE.Mesh>(null);
  const seen = useRef(-1);

  const texture = useMemo(() => {
    if (!video) return null;
    const t = new THREE.VideoTexture(video);
    // VideoTexture re-uploads on every render; the engine says when a frame
    // has actually landed, so its own poll is switched off.
    t.update = () => {};
    t.colorSpace = THREE.SRGBColorSpace;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    return t;
  }, [video]);

  useEffect(() => () => texture?.dispose(), [texture]);

  const size = useMemo(() => {
    const v = viewport.getCurrentViewport(camera, [0, 0, FILM_Z]);
    // the plane shows the top cropY of the frame, so what has to cover the
    // viewport is a slightly wider shape than the clip itself
    const shown = FILM.aspect / CARD.cropY;
    // Cover, plus the margin the glass eats. The membrane bends sightlines
    // outward at the frame edge, so a plate cut exactly to the frustum shows
    // bare ground along the top and side the moment the sheet moves.
    const w = Math.max(v.width, v.height * shown) * 1.16;
    const h = w / FILM.aspect;
    const hc = h * CARD.cropY;
    // full-bleed, slide the crop toward the take-off
    const excess = Math.max(0, w - v.width);
    const x = Math.max(
      0,
      excess / 2 - excess * FILM.anchorX - v.width * FILM.edgeMargin,
    );
    // the window: the whole plane at CARD.width of the viewport, centred,
    // a little above the middle; wider on a narrow frame
    const narrow = clamp((1.2 - v.width / v.height) / 0.6);
    const cardScale = (lerp(CARD.width, CARD.widthNarrow, narrow) * v.width) / w;
    const cardY = (0.5 - CARD.y) * v.height;
    return { w, h, hc, x, vw: v.width, vh: v.height, cardScale, cardY };
  }, [camera, viewport]);

  const geometry = useMemo(() => {
    const g = new THREE.PlaneGeometry(size.w, size.hc);
    // top-anchored crop: the plane's rows are the frame's top cropY
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) {
      uv.setY(i, 1 - CARD.cropY + uv.getY(i) * CARD.cropY);
    }
    uv.needsUpdate = true;
    return g;
  }, [size]);

  useEffect(() => () => geometry.dispose(), [geometry]);

  useFrame(() => {
    const g = group.current;
    if (!g || !mesh.current || !video || !texture) return;

    // A paused element does not push frames on its own; a landed seek has to
    // be pulled into the texture explicitly — once per frame that landed.
    if (seen.current !== stage.frameSerial && video.readyState >= 2) {
      seen.current = stage.frameSerial;
      texture.needsUpdate = true;
    }

    // full-bleed → window, on the eased scalar the timeline writes; and, as
    // the writing starts, a slow push back into the dark until it is gone.
    // "The footage stops" — so it has to actually stop, not hang there.
    const cs = stage.cardS;
    const out = stage.handOver;
    const s = lerp(1, size.cardScale, cs);
    g.scale.setScalar(s);
    g.position.set(
      lerp(size.x, 0, cs),
      lerp(0, size.cardY, cs) + out * 0.6,
      FILM_Z - out * 2.4,
    );
    (mesh.current.material as THREE.MeshBasicMaterial).opacity = 1 - smoothstep(0.1, 0.9, out);
    mesh.current.visible = out < 0.9;

    // publish where the frame is being painted
    filmMap.gx = g.position.x;
    filmMap.gy = g.position.y;
    filmMap.sc = s;
    filmMap.w = size.w;
    filmMap.h = size.h;
    filmMap.hc = size.hc;
    filmMap.vw = size.vw;
    filmMap.vh = size.vh;
    filmMap.ready = true;
  });

  if (!texture) return null;

  return (
    <group ref={group} position={[size.x, 0, FILM_Z]}>
      <mesh ref={mesh} geometry={geometry} renderOrder={-1}>
        <meshBasicMaterial map={texture} transparent toneMapped={false} />
      </mesh>
    </group>
  );
}
