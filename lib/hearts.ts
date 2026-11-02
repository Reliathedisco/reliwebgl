/**
 * What the bee gives back when it is touched.
 *
 * A tiny queue between the scene, which knows where the bee's head is on
 * screen, and the DOM overlay that draws the hearts. The scene pushes a
 * screen position; the overlay drains the queue on its own frame and
 * animates a pooled sprite. Capped, so a visitor hammering the bee gets a
 * few hearts, not a fountain.
 */
export type HeartDrop = { x: number; y: number };

const queue: HeartDrop[] = [];

/** ask for one heart at a screen position (px, from the top-left) */
export function spawnHeart(x: number, y: number) {
  if (queue.length >= 5) return;
  queue.push({ x, y });
}

/** the overlay takes everything queued since its last frame */
export function drainHearts(): HeartDrop[] {
  if (!queue.length) return queue;
  return queue.splice(0, queue.length);
}
