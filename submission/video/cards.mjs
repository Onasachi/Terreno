// Renders the two still scenes of the demo video: the code example with a real response, and the phone screenshots.
// Usage: node cards.mjs   → recordings/05-code.mp4 and recordings/07-claude.mp4 (only if those files do not exist yet)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const here = new URL(".", import.meta.url).pathname;
const work = join(tmpdir(), "terreno-cards-" + process.pid); mkdirSync(work, { recursive: true });
mkdirSync(join(here, "recordings"), { recursive: true });
const site = process.env.SITE ?? "https://terreno.world";
const css = site + (await (await fetch(site)).text()).match(/\/_next\/static\/[^"]*\.css/)[0];
const b64 = (f) => "data:image/jpeg;base64," + readFileSync(join(here, "../checkpoints", f)).toString("base64");
const base = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}"><style>
html,body{height:100%;margin:0}body{background:#171412;color:#f3ece2;font-family:var(--sans);display:flex;align-items:center;justify-content:center;gap:56px;padding:0 120px;box-sizing:border-box}
.k{font-family:var(--display);font-style:italic;color:#e8896a;font-size:30px;margin:0 0 14px}
.pane{flex:1;background:#1f1b18;border:1px solid #37302a;border-radius:22px;padding:34px 38px;min-width:0}
pre{font-family:var(--mono);font-size:22px;line-height:1.6;margin:0;white-space:pre-wrap;color:#e9e1d6}
.c{color:#8f857a}.g{color:#9fd6b8}.o{color:#e8896a}.hl{background:#24382f;border-radius:8px;padding:2px 6px;margin:0 -6px}
h2{font-family:var(--display);font-weight:400;font-size:56px;margin:0 0 18px;line-height:1.1}p{font-size:28px;color:#b3a99c;line-height:1.45;margin:0 0 14px}
img{height:900px;border-radius:26px;border:1px solid #37302a}</style>`;
const code = base + `<div class="pane"><div class="k">Your code</div><pre>from openai import OpenAI

client = OpenAI(
    <span class="hl">base_url=<span class="g">"https://terreno.world/v1"</span>,</span>
    api_key=<span class="g">"trn_..."</span>,
)

reply = client.chat.completions.create(
    model=<span class="g">"mistralai/Mistral-Nemo-Instruct-2407-TEE"</span>,
    messages=[{<span class="g">"role"</span>: <span class="g">"user"</span>,
      <span class="g">"content"</span>: <span class="g">"Say hello from Terreno"</span>}],
)</pre></div>
<div class="pane"><div class="k">The response</div><pre>{
  <span class="c">"reply"</span>: <span class="g">"Hello from Terreno!"</span>,
  <span class="c">"usage"</span>: { <span class="c">"prompt_tokens"</span>: 13,
             <span class="c">"completion_tokens"</span>: 6 },

  <span class="hl"><span class="c">"subnet"</span>: <span class="o">"chutes"</span>,</span>
  <span class="hl"><span class="c">"cost_ngn"</span>: <span class="o">"0.01"</span>,</span>
  <span class="c">"failed_over"</span>: false
}</pre><p style="margin-top:26px;font-size:21px;font-family:var(--sans)">A real request made on 1 January 2027. Served by Chutes, Bittensor subnet 64.</p></div>`;
const phone = base + `<div style="flex:1"><div class="k">MCP server</div><h2>An AI agent that pays in naira</h2><p>Claude on a phone, using Terreno to check the wallet, call a model and search the web.</p><p style="font-family:var(--mono);color:#9fd6b8;font-size:26px;margin-top:26px">https://terreno.world/mcp</p></div><img src="${b64("08-claude-app-balance.jpeg")}"><img src="${b64("09-claude-app-usage.jpeg")}">`;
for (const [name, html, secs] of [["05-code", code, 16], ["07-claude", phone, 12]]) {
  const out = join(here, "recordings", name + ".mp4");
  if (existsSync(out) && !process.env.FORCE) { console.log("kept", name); continue; }
  const page = join(work, name + ".html"), png = join(work, name + ".png");
  writeFileSync(page, html);
  execFileSync("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", ["--headless=new", "--hide-scrollbars", "--window-size=1920,1080", "--virtual-time-budget=6000", "--user-data-dir=" + join(work, "p"), "--screenshot=" + png, "file://" + page], { stdio: "ignore" });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-loop", "1", "-t", String(secs), "-i", png, "-vf", "scale=2016:-2,zoompan=z='1+0.00012*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30", "-c:v", "libx264", "-crf", "18", "-pix_fmt", "yuv420p", out]);
  console.log("wrote", name);
}
rmSync(work, { recursive: true, force: true });
