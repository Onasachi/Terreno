// Assembles the demo video from scene clips and narration.
// Usage: node build.mjs      → build/terreno-demo.mp4
//
// For scene NN it looks for a picture in recordings/NN-*.{mov,mp4,m4v} (yours) or clips/scene-NN-*.mp4
// (made by capture.mjs), and a voice in narration/NN.{mp3,wav,m4a}. A scene with no picture is skipped,
// so a draft can be built before every recording exists. Each scene lasts as long as its narration:
// a longer recording is sped up (at most 3x, then trimmed), a shorter one holds its last frame.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const here = new URL(".", import.meta.url).pathname;
const out = join(here, "build"); mkdirSync(out, { recursive: true });
const ls = (d) => (existsSync(join(here, d)) ? readdirSync(join(here, d)) : []);
const find = (d, re) => { const f = ls(d).find((n) => re.test(n)); return f ? join(here, d, f) : null; };
const dur = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
const LEAD = 0.35, TAIL = 0.55, MAX_SPEED = 3, BG = "0x1b3b2e";

const parts = [];
for (let n = 0; n <= 10; n++) {
  const nn = String(n).padStart(2, "0");
  const video = find("recordings", new RegExp(`^${nn}-.*\\.(mov|mp4|m4v)$`, "i")) ?? find("clips", new RegExp(`^scene-${nn}-.*\\.mp4$`));
  const voice = find("narration", new RegExp(`^${nn}\\.(mp3|wav|m4a)$`, "i"));
  if (!video) { if (n >= 1 && n <= 9) console.log(`scene ${nn}: no picture yet, skipped`); continue; }
  const clip = dur(video);
  const length = voice ? dur(voice) + LEAD + TAIL : clip;
  const speed = Math.min(MAX_SPEED, Math.max(1, clip / length));
  const fades = [n === 0 ? "fade=t=in:st=0:d=0.5" : null, n === 10 ? `fade=t=out:st=${(length - 0.6).toFixed(2)}:d=0.6` : null].filter(Boolean);
  const vf = [`setpts=PTS/${speed.toFixed(4)}`, "scale=1920:1080:force_original_aspect_ratio=decrease", `pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=${BG}`,
    "fps=30", "tpad=stop_mode=clone:stop_duration=60", ...fades, "format=yuv420p"].join(",");
  const part = join(out, `part-${nn}.mp4`);
  const audioIn = voice ? ["-i", voice] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];
  const af = voice ? `loudnorm=I=-16:TP=-1.5:LRA=11,adelay=${LEAD * 1000}:all=1,apad` : "anull";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", video, ...audioIn, "-map", "0:v:0", "-map", "1:a:0", "-vf", vf, "-af", af, "-t", length.toFixed(3),
    "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-r", "30", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", part]);
  console.log(`scene ${nn}: ${length.toFixed(1)}s${voice ? "" : " (silent)"}${speed > 1.01 ? `, picture sped up ${speed.toFixed(2)}x` : ""}${clip / length > MAX_SPEED ? ", and trimmed" : ""}${clip < length - 0.5 ? ", last frame held" : ""}`);
  parts.push(part);
}
const list = join(out, "parts.txt");
writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
const final = join(out, "terreno-demo.mp4");
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", final]);
const total = dur(final);
console.log(`\n${final}\n${Math.floor(total / 60)}:${String(Math.round(total % 60)).padStart(2, "0")} long`);
