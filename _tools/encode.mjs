/**
 * 711MB of 4.6K ProRes down to something a hero can stream. Two widths, two
 * codecs, plus a poster from the first frame so the section is never empty.
 */
import ff from "ffmpeg-static";
import { execFileSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";

const SRC =
  "/Users/shirrelziv/Downloads/Stock Footage/80934_Bee taking flight from a white flower_By_Omri_Ohana_Artlist_4.6K.mov";
const OUT = new URL("../public/video/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

const run = (args) => execFileSync(ff, ["-y", ...args], { stdio: "pipe" });

const grade = "eq=saturation=1.06:contrast=1.04";

for (const [w, tag] of [
  [1920, "bee-1920"],
  [1100, "bee-1100"],
]) {
  run([
    "-i", SRC,
    "-vf", `scale=${w}:-2,${grade}`,
    "-an",
    "-c:v", "libx264",
    "-profile:v", "high",
    "-crf", "21",
    "-preset", "slow",
    "-pix_fmt", "yuv420p",
    "-movflags", "+faststart",
    `${OUT}${tag}.mp4`,
  ]);
  console.log(tag + ".mp4", (statSync(`${OUT}${tag}.mp4`).size / 1e6).toFixed(1) + "MB");

  run([
    "-i", SRC,
    "-vf", `scale=${w}:-2,${grade}`,
    "-an",
    "-c:v", "libvpx-vp9",
    "-crf", "34",
    "-b:v", "0",
    "-row-mt", "1",
    "-deadline", "good",
    "-cpu-used", "2",
    `${OUT}${tag}.webm`,
  ]);
  console.log(tag + ".webm", (statSync(`${OUT}${tag}.webm`).size / 1e6).toFixed(1) + "MB");
}

run([
  "-i", SRC,
  "-vf", `scale=1600:-2,${grade}`,
  "-frames:v", "1",
  `${OUT}poster.jpg`,
]);
console.log("poster.jpg", (statSync(`${OUT}poster.jpg`).size / 1e3).toFixed(0) + "KB");
