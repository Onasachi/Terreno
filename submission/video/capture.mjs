// Records the scenes of the demo video that need no signed-in account, with headless Chrome:
// the title cards, the public pages of the live site, and the animated code and phone scenes.
// Usage: node capture.mjs [scene numbers...]   → clips/scene-NN-*.mp4   (needs Google Chrome and ffmpeg)
//        THEME=light node capture.mjs          (the default is dark, to match screen recordings made in dark mode)
// Each scene is timed to its narration (narration/NN.mp3) when that file exists.
import { spawn, execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const here = new URL(".", import.meta.url).pathname;
const BASE = process.env.SITE ?? "https://terreno.world";
const OUT = join(here, "clips");
const W = 1920, H = 1080, FPS = 30;
const only = process.argv.slice(2);
const work = join(tmpdir(), `terreno-capture-${process.pid}`);
mkdirSync(work, { recursive: true });
mkdirSync(OUT, { recursive: true });

/** Seconds a scene should last: its narration plus the pause build.mjs adds, or the fallback. */
const length = (nn, fallback) => {
  const f = join(here, "narration", `${nn}.mp3`);
  if (!existsSync(f)) return fallback;
  return Number(execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString()) + 0.9;
};

const chrome = spawn("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ["--headless=new", "--remote-debugging-port=9340", `--user-data-dir=${work}/profile`, "--hide-scrollbars", "--no-first-run", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 60 && !target; i++) { try { target = (await (await fetch("http://127.0.0.1:9340/json")).json()).find((t) => t.type === "page"); } catch {} await sleep(250); }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0; const pending = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { pending.get(d.id)(d.result ?? d); pending.delete(d.id); } };
const send = (method, params = {}) => new Promise((r) => { pending.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
const js = async (e) => (await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true })).result?.value;
await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: process.env.THEME ?? "dark" }] });

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const grab = async (file) => writeFileSync(file, Buffer.from((await send("Page.captureScreenshot", { format: "jpeg", quality: 93 })).data, "base64"));
const ff = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
const enc = ["-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-r", String(FPS)];
const yOf = (sel, offset = 0) => js(`Math.max(0, Math.round(document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect().top + window.scrollY - ${offset}))`);
const scrollTo = (y) => js(`window.scrollTo({ top: ${y}, behavior: "instant" })`);

/** A scene is a list of steps: {hold: s}, {to: y, over: s} or {anim: s} (calls the page's T(seconds) for every frame).
 *  With `total`, holds and scrolls are stretched so the scene lasts that long. */
async function scene(name, open, steps, total) {
  if (only.length && !only.includes(name.slice(6, 8))) return;
  if (total) { const sum = steps.reduce((a, s) => a + (s.hold ?? s.over ?? s.anim), 0); const k = total / sum; steps = steps.map((s) => s.hold ? { ...s, hold: s.hold * k } : s.over ? { ...s, over: s.over * k } : s); }
  await open();
  const parts = [];
  let y = await js("window.scrollY");
  for (const [n, s] of steps.entries()) {
    const part = join(work, `${name}-${n}.mp4`);
    const dir = join(work, `${name}-${n}`); mkdirSync(dir, { recursive: true });
    if (s.hold) {
      await grab(join(dir, "still.jpg"));
      ff(["-loop", "1", "-t", s.hold.toFixed(3), "-i", join(dir, "still.jpg"), ...enc, part]);
    } else {
      const secs = s.over ?? s.anim;
      const frames = Math.round(secs * FPS);
      const to = s.over ? (typeof s.to === "function" ? await s.to() : s.to) : y;
      for (let f = 0; f < frames; f++) {
        if (s.over) await scrollTo(Math.round(y + (to - y) * ease((f + 1) / frames)));
        else await js(`T(${(f / FPS).toFixed(4)})`);
        await grab(join(dir, `${String(f).padStart(5, "0")}.jpg`));
      }
      ff(["-framerate", String(FPS), "-i", join(dir, "%05d.jpg"), ...enc, part]);
      y = to;
    }
    parts.push(part);
  }
  const list = join(work, `${name}.txt`);
  writeFileSync(list, parts.map((p) => `file '${p}'`).join("\n"));
  ff(["-f", "concat", "-safe", "0", "-i", list, "-c", "copy", join(OUT, `${name}.mp4`)]);
  console.log("wrote", `${name}.mp4`);
}

const home = async () => { await send("Page.navigate", { url: BASE + "/" }); await sleep(3500); };
await home();
const css = await js(`document.querySelector('link[rel=stylesheet]').href`);

// Pages of our own. Elements animate from data attributes: data-in="seconds" fades and rises in,
// data-hl="seconds" lights a highlight, data-pop="seconds" scales in. T(t) sets every element for time t.
const own = (style, html) => async () => {
  const page = `<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="${css}"><style>
html,body{height:100%;margin:0;overflow:hidden}body{font-family:var(--sans);box-sizing:border-box}
.k{font-family:var(--display);font-style:italic;font-variation-settings:"SOFT" 100}
[data-hl]{border-radius:8px;padding:2px 8px;margin:0 -8px}${style}</style>${html}<script>
const e3=(x)=>1-Math.pow(1-Math.min(1,Math.max(0,x)),3);
function T(t){
  document.querySelectorAll("[data-in]").forEach((el)=>{const p=e3((t-Number(el.dataset.in))/0.55);el.style.opacity=p;el.style.transform="translateY("+((1-p)*26)+"px)";});
  document.querySelectorAll("[data-hl]").forEach((el)=>{const p=e3((t-Number(el.dataset.hl))/0.5);el.style.background="rgba(159,214,184,"+(0.2*p)+")";el.style.boxShadow="0 0 0 "+(p*1.5)+"px rgba(159,214,184,"+(0.55*p)+")";});
  document.querySelectorAll("[data-pop]").forEach((el)=>{const x=(t-Number(el.dataset.pop))/0.45;const p=e3(x);const o=x>0&&x<1?1+0.12*Math.sin(x*Math.PI):1;el.style.opacity=p;el.style.transform="scale("+((0.7+0.3*p)*o)+") rotate(-3deg)";});
  document.querySelectorAll("[data-drift]").forEach((el)=>{el.style.transform=(el.style.transform||"")+" translateY("+(-Number(el.dataset.drift)*t)+"px)";});
}
T(0);</script>`;
  await send("Page.navigate", { url: "data:text/html;charset=utf-8," + encodeURIComponent(page) });
  await sleep(2500);
  await js("T(0)");
};
const green = `body{background:#1b3b2e;color:#fbf6ee;display:flex;flex-direction:column;justify-content:center;padding:0 160px}h1{font-size:150px;font-weight:360;line-height:1;margin:0}h1 em{color:#f0b49c}p{font-size:44px;color:#b8cbbf;margin:44px 0 0;max-width:30ch;line-height:1.35}.k{font-size:54px;color:#f0b49c;margin:0 0 30px}.u{font-family:var(--mono);font-size:40px;color:#fbf6ee;margin-top:56px}`;
const dark = `body{background:#171412;color:#f3ece2;display:flex;align-items:center;justify-content:center;gap:56px;padding:0 120px}
.k{color:#e8896a;font-size:30px;margin:0 0 14px}.pane{flex:1;background:#1f1b18;border:1px solid #37302a;border-radius:22px;padding:34px 38px;min-width:0;position:relative}
pre{font-family:var(--mono);font-size:22px;line-height:1.6;margin:0;white-space:pre-wrap;color:#e9e1d6}pre div{min-height:1.6em}.c{color:#8f857a}.g{color:#9fd6b8}.o{color:#e8896a}
h2{font-family:var(--display);font-weight:400;font-size:60px;margin:0 0 18px;line-height:1.1}p{font-size:28px;color:#b3a99c;line-height:1.45;margin:0 0 14px}
.note{margin-top:26px;font-size:21px}.badge{position:absolute;right:34px;top:30px;background:#f4e8c4;color:#221c18;border-radius:16px;padding:14px 22px;font-family:var(--display);font-size:44px;line-height:1;box-shadow:0 18px 40px rgba(0,0,0,.45)}.badge small{display:block;font-family:var(--sans);font-size:17px;color:#6b6158;margin-bottom:6px}
img{height:900px;border-radius:26px;border:1px solid #37302a;box-shadow:0 30px 60px rgba(0,0,0,.5)}`;

const L5 = length("05", 17), L7 = length("07", 12);
const line = (t, html, hl) => `<div data-in="${t.toFixed(2)}"${hl != null ? ` data-hl="${hl.toFixed(2)}"` : ""}>${html}</div>`;
const codeLines = [`from openai import OpenAI`, ``, `client = OpenAI(`, null, `    api_key=<span class="g">"trn_..."</span>,`, `)`, ``, `reply = client.chat.completions.create(`,
  `    model=<span class="g">"mistralai/Mistral-Nemo-Instruct-2407-TEE"</span>,`, `    messages=[{<span class="g">"role"</span>: <span class="g">"user"</span>,`, `      <span class="g">"content"</span>: <span class="g">"Say hello from Terreno"</span>}],`, `)`];
const r0 = L5 * 0.36; // the response pane arrives as the narration turns to the request
const code = `<div class="pane" data-in="0.1"><div class="k">Your code</div><pre>${codeLines.map((l, i) => l === null
    ? line(0.5 + i * 0.14, `    base_url=<span class="g">"https://terreno.world/v1"</span>,`, 2.6) : line(0.5 + i * 0.14, l)).join("")}</pre></div>
<div class="pane" data-in="${r0.toFixed(2)}"><div class="k">The response</div><div class="badge" data-pop="${(L5 * 0.66).toFixed(2)}"><small>You paid</small>₦0.01</div><pre>${[
    [`{`], [`  <span class="c">"reply"</span>: <span class="g">"Hello from Terreno!"</span>,`], [`  <span class="c">"usage"</span>: { <span class="c">"prompt_tokens"</span>: 13,`], [`             <span class="c">"completion_tokens"</span>: 6 },`], [``],
    [`  <span class="c">"subnet"</span>: <span class="o">"chutes"</span>,`, r0 + 1.6], [`  <span class="c">"cost_ngn"</span>: <span class="o">"0.01"</span>,`, L5 * 0.62], [`  <span class="c">"failed_over"</span>: false`], [`}`],
  ].map(([l, hl], i) => line(r0 + 0.4 + i * 0.13, l, hl)).join("")}</pre><p class="note" data-in="${(r0 + 2).toFixed(2)}">A real request made on 1 January 2027. Served by Chutes, Bittensor subnet 64.</p></div>`;
const b64 = (f) => "data:image/jpeg;base64," + readFileSync(join(here, "../checkpoints", f)).toString("base64");
const phone = `<div style="flex:1"><div class="k" data-in="0.1">MCP server</div><h2 data-in="0.3">An AI agent that pays in naira</h2><p data-in="0.7">Claude on a phone, using Terreno to check the wallet, call a model and search the web.</p>
<p data-in="${(L7 * 0.55).toFixed(2)}" style="font-family:var(--mono);color:#9fd6b8;font-size:26px;margin-top:26px">https://terreno.world/mcp</p></div>
<img data-in="1.0" src="${b64("08-claude-app-balance.jpeg")}"><img data-in="${(L7 * 0.4).toFixed(2)}" src="${b64("09-claude-app-usage.jpeg")}">`;

await scene("scene-00-title", own(green, `<div class="k" data-in="0.2">terreno</div><h1 data-in="0.5">Build with AI.<br>Pay in <em>naira</em>.</h1><p data-in="1.2">An AI API for Nigerian builders, served by Bittensor subnets.</p>`), [{ anim: 4 }]);
await scene("scene-01-home", home, [{ hold: 5 }, { to: () => yOf("#how", 40), over: 4 }, { hold: 5 }], length("01", 14));
await scene("scene-02-subnets", async () => { await home(); await scrollTo(await yOf("#why", 40)); await sleep(400); }, [{ hold: 2 }, { to: () => yOf("#subnets", 60), over: 3 }, { hold: 9 }], length("02", 12));
await scene("scene-05-code", own(dark, code), [{ anim: L5 }]);
await scene("scene-07-claude", own(dark, phone), [{ anim: L7 }]);
await scene("scene-08-prices", async () => { await home(); await scrollTo(await yOf("#calculator", 60)); await sleep(1200); }, [{ hold: 5 }, { to: () => yOf("#prices", 60), over: 3 }, { hold: 4 }], length("08", 12));
await scene("scene-09-close", async () => { await home(); await scrollTo(await yOf(".closer", 260)); await sleep(600); }, [{ hold: 9 }], length("09", 9));
await scene("scene-10-end", own(green, `<div class="k" data-in="0.1">terreno</div><h1 data-in="0.3">Start on <em>solid ground</em>.</h1><div class="u" data-in="0.9">terreno.world</div><p data-in="1.3" style="font-size:34px;margin-top:20px;max-width:none">github.com/Onasachi/Terreno &nbsp;·&nbsp; Built on Chutes (SN64), Desearch (SN22) and Engy (SN53)</p>`), [{ anim: 5 }]);

ws.close(); chrome.kill();
await sleep(500); // let Chrome finish writing its profile before it is removed
try { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
