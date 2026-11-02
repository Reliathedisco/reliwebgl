/**
 * Keyframe-dense re-encode for the scrub engine.
 *
 * The first encode used libx264's default GOP (250), which put exactly one
 * keyframe in the 142-frame clip: every scroll seek had to decode from frame
 * zero. A keyframe every six frames makes any seek, in either direction, a
 * five-frame decode at most. The file grows, and it is worth it — the clip is
 * blob-buffered into RAM once, so bytes are paid for once.
 *
 *   node encode-dense.mjs
 */
import ff from "ffmpeg-static";
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";

const SRC =
  "/Users/shirrelziv/Downloads/Manual Library/Stock Footage/80934_Bee taking flight from a white flower_By_Omri_Ohana_Artlist_4.6K.mov";
const OUT = new URL("../public/video/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const run = (args) => execFileSync(ff, ["-y", ...args], { stdio: "pipe" });
const grade = "eq=saturation=1.06:contrast=1.04";

for (const [w, tag, crf] of [
  [1600, "bee-1600", "22"],
  [1100, "bee-1100", "23"],
]) {
  run([
    "-i", SRC,
    "-vf", `scale=${w}:-2,${grade},setsar=1`,
    "-an",
    "-c:v", "libx264",
    "-profile:v", "high",
    "-crf", crf,
    "-preset", "slow",
    "-tune", "film",
    "-g", "6",
    "-keyint_min", "6",
    "-sc_threshold", "0",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    `${OUT}${tag}.mp4`,
  ]);
  console.log(tag + ".mp4", (statSync(`${OUT}${tag}.mp4`).size / 1e6).toFixed(1) + "MB");
}
