// Assembles the demo video from scene clips and narration.
// Usage: node build.mjs      → build/terreno-demo.mp4
//
// For scene NN it looks for a picture in recordings/NN-*.{mov,mp4,m4v} (yours) or clips/scene-NN-*.mp4
// (made by capture.mjs), and a voice in narration/NN.{mp3,wav,m4a}. A scene with no picture is skipped,
// so a draft can be built before every recording exists. Each scene lasts as long as its narration:
// a longer recording is sped up (at most 3x, then trimmed), a shorter one holds its last frame.
// Every scene gets a slow camera move and a caption, and scenes crossfade into each other.
// If music/bed.mp3 exists it plays underneath, lowered while the voice speaks (MUSIC_LEVEL sets its volume, default 0.4).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const here = new URL(".", import.meta.url).pathname;
const out = join(here, "build"); mkdirSync(out, { recursive: true });
const ls = (d) => (existsSync(join(here, d)) ? readdirSync(join(here, d)) : []);
const find = (d, re) => { const f = ls(d).find((n) => re.test(n)); return f ? join(here, d, f) : null; };
const dur = (f) => Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString());
const LEAD = 0.5, TAIL = 0.55, MAX_SPEED = 3, FADE = 0.4, BG = "0x1b3b2e", FPS = 30;
const FONT = process.env.CAPTION_FONT ?? "/System/Library/Fonts/Avenir Next.ttc";
const CAPTIONS = {
  "01": "The problem: AI is billed in dollars, by card",
  "02": "The supply: Bittensor subnets",
  "03": "Step 1  ·  Top up by bank transfer",
  "04": "Step 2  ·  Create a key with a spend limit",
  "05": "Step 3  ·  Change one line of code",
  "06": "Two subnets, one wallet, every request logged",
  "07": "Works with AI agents through MCP",
  "08": "Public prices in naira, at a live market rate",
};

const parts = [];
for (let n = 0; n <= 10; n++) {
  const nn = String(n).padStart(2, "0");
  const video = find("recordings", new RegExp(`^${nn}-.*\\.(mov|mp4|m4v)$`, "i")) ?? find("clips", new RegExp(`^scene-${nn}-.*\\.mp4$`));
  const voice = find("narration", new RegExp(`^${nn}\\.(mp3|wav|m4a)$`, "i"));
  if (!video) { if (n >= 1 && n <= 9) console.log(`scene ${nn}: no picture yet, skipped`); continue; }
  const clip = dur(video);
  const length = voice ? dur(voice) + LEAD + TAIL : clip;
  const speed = Math.min(MAX_SPEED, Math.max(1, clip / length));
  const frames = Math.round(length * FPS);
  // A slow push in on even scenes and pull back on odd ones; title cards stay still.
  const zoom = n === 0 || n === 10 ? null : n % 2 ? `1.035-0.035*on/${frames}` : `1+0.035*on/${frames}`;
  const caption = CAPTIONS[nn];
  let text = null;
  if (caption) {
    const file = join(out, `caption-${nn}.txt`); writeFileSync(file, caption);
    const a = `if(lt(t,0.5),0,if(lt(t,1),(t-0.5)/0.5,if(lt(t,${(length - 0.9).toFixed(2)}),1,max(0,(${(length - 0.4).toFixed(2)}-t)/0.5))))`;
    text = `drawtext=fontfile='${FONT}':textfile='${file}':fontsize=34:fontcolor=0xfbf6ee:x=72:y=h-118:box=1:boxcolor=0x1b3b2e@0.94:boxborderw=20:alpha='${a}'`;
  }
  const vf = [`setpts=PTS/${speed.toFixed(4)}`, "scale=1920:1080:force_original_aspect_ratio=decrease", `pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=${BG}`,
    `fps=${FPS}`, "tpad=stop_mode=clone:stop_duration=60",
    ...(zoom ? ["scale=3840:2160:flags=bicubic", `zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=${FPS}`] : []),
    ...(text ? [text] : []), "format=yuv420p"].join(",");
  const part = join(out, `part-${nn}.mp4`);
  const audioIn = voice ? ["-i", voice] : ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"];
  const af = voice ? `loudnorm=I=-16:TP=-1.5:LRA=11,adelay=${LEAD * 1000}:all=1,apad` : "anull";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", video, ...audioIn, "-map", "0:v:0", "-map", "1:a:0", "-vf", vf, "-af", af, "-t", length.toFixed(3),
    "-c:v", "libx264", "-preset", "medium", "-crf", "17", "-r", String(FPS), "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", part]);
  console.log(`scene ${nn}: ${length.toFixed(1)}s${voice ? "" : " (silent)"}${speed > 1.01 ? `, picture sped up ${speed.toFixed(2)}x` : ""}${clip / length > MAX_SPEED ? ", and trimmed" : ""}${clip < length - 0.5 ? ", last frame held" : ""}`);
  parts.push({ file: part, length: dur(part) });
}

// Crossfade every scene into the next, picture and sound together.
const inputs = parts.flatMap((p) => ["-i", p.file]);
const graph = [];
let v = "0:v", a = "0:a", at = 0;
for (let i = 1; i < parts.length; i++) {
  at += parts[i - 1].length - FADE;
  graph.push(`[${v}][${i}:v]xfade=transition=fade:duration=${FADE}:offset=${at.toFixed(3)}[v${i}]`, `[${a}][${i}:a]acrossfade=d=${FADE}:c1=tri:c2=tri[a${i}]`);
  v = `v${i}`; a = `a${i}`;
}
const total0 = at + parts[parts.length - 1].length;
graph.push(`[${v}]fade=t=in:st=0:d=0.5,fade=t=out:st=${(total0 - 0.7).toFixed(2)}:d=0.7,format=yuv420p[vout]`);
const final = join(out, "terreno-demo.mp4");
// Background music (music/bed.mp3, .wav or .m4a), looped if short, ducked under the voice and faded at both ends.
const music = find("music", /^bed\.(mp3|wav|m4a)$/i);
if (music) {
  inputs.push("-stream_loop", "-1", "-i", music);
  const level = process.env.MUSIC_LEVEL ?? "0.4";
  // A track a little shorter than the video is slowed slightly to end with it; a much shorter one loops.
  // The track's real end is where its trailing silence begins.
  const log = execFileSync("ffmpeg", ["-hide_banner", "-i", music, "-af", "silencedetect=noise=-45dB:d=0.8", "-vn", "-f", "null", "-"], { stdio: ["ignore", "ignore", "pipe"] }).toString();
  const quiet = [...log.matchAll(/silence_start: ([\d.]+)/g)].map((m) => Number(m[1])).filter((t) => t > dur(music) * 0.7);
  const fit = (quiet.length ? quiet[quiet.length - 1] : dur(music)) / total0;
  const tempo = fit < 1 && fit >= 0.88 ? `atempo=${(fit - 0.002).toFixed(4)},` : "";
  graph.push(`[${a}]asplit=2[voice][key]`,
    `[${parts.length}:a]aformat=sample_rates=48000:channel_layouts=stereo,${tempo}atrim=0:${total0.toFixed(2)},volume=${level},afade=t=in:st=0:d=1.5,afade=t=out:st=${(total0 - 1.5).toFixed(2)}:d=1.5[bed]`,
    `[bed][key]sidechaincompress=threshold=0.03:ratio=4:attack=40:release=600[ducked]`,
    `[voice][ducked]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.95[mixed]`);
  a = "mixed";
}
execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", graph.join(";"), "-map", "[vout]", "-map", `[${a}]`,
  "-c:v", "libx264", "-preset", "medium", "-crf", "19", "-r", String(FPS), "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", final]);
const total = dur(final);
console.log(`\n${final}\n${Math.floor(total / 60)}:${String(Math.round(total % 60)).padStart(2, "0")} long`);
