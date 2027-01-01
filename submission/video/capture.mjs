// Records the public-page scenes of the demo video from the live site with headless Chrome.
// Usage: node capture.mjs            (writes clips/scene-*.mp4; needs Google Chrome and ffmpeg)
//        THEME=light node capture.mjs   (the default is dark, to match screen recordings made in dark mode)
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const BASE = process.env.SITE ?? "https://terreno.world";
const OUT = new URL("./clips/", import.meta.url).pathname;
const W = 1920, H = 1080, FPS = 30;
const work = join(tmpdir(), `terreno-capture-${process.pid}`);
mkdirSync(work, { recursive: true });
mkdirSync(OUT, { recursive: true });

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

/** A scene is a list of steps: {hold: seconds} or {to: y, over: seconds}. */
async function scene(name, open, steps) {
  await open();
  const parts = [];
  let y = await js("window.scrollY");
  for (const [n, s] of steps.entries()) {
    const part = join(work, `${name}-${n}.mp4`);
    if (s.hold) {
      const img = join(work, `${name}-${n}.jpg`);
      await grab(img);
      ff(["-loop", "1", "-t", String(s.hold), "-i", img, ...enc, part]);
    } else {
      const to = typeof s.to === "function" ? await s.to() : s.to;
      const frames = Math.round(s.over * FPS);
      const dir = join(work, `${name}-${n}`); mkdirSync(dir, { recursive: true });
      for (let f = 0; f < frames; f++) {
        await scrollTo(Math.round(y + (to - y) * ease((f + 1) / frames)));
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
const css = await (async () => { await home(); return js(`document.querySelector('link[rel=stylesheet]').href`); })();
const card = (html) => async () => {
  const page = `<!doctype html><link rel="stylesheet" href="${css}"><style>html,body{height:100%;margin:0}body{background:#1b3b2e;color:#fbf6ee;display:flex;flex-direction:column;justify-content:center;padding:0 160px}h1{font-size:150px;font-weight:360;line-height:1;margin:0}h1 em{color:#f0b49c}p{font-size:44px;color:#b8cbbf;margin:44px 0 0;max-width:30ch;line-height:1.35}.k{font-family:var(--display);font-style:italic;font-size:54px;color:#f0b49c;margin:0 0 30px}.u{font-family:var(--mono);font-size:40px;color:#fbf6ee;margin-top:56px}</style>${html}`;
  await send("Page.navigate", { url: "data:text/html;charset=utf-8," + encodeURIComponent(page) });
  await sleep(2500);
};

await scene("scene-00-title", card(`<div class="k">terreno</div><h1>Build with AI.<br>Pay in <em>naira</em>.</h1><p>An AI API for Nigerian builders, served by Bittensor subnets.</p>`), [{ hold: 4 }]);
await scene("scene-01-home", home, [{ hold: 5 }, { to: () => yOf("#how", 40), over: 4 }, { hold: 5 }]);
await scene("scene-02-subnets", async () => { await home(); await scrollTo(await yOf("#why", 40)); await sleep(400); }, [{ hold: 3 }, { to: () => yOf("#subnets", 60), over: 4 }, { hold: 5 }]);
await scene("scene-08-prices", async () => { await home(); await scrollTo(await yOf("#calculator", 60)); await sleep(1200); }, [{ hold: 5 }, { to: () => yOf("#prices", 60), over: 3 }, { hold: 4 }]);
await scene("scene-09-close", async () => { await home(); await scrollTo(await yOf(".closer", 260)); await sleep(600); }, [{ hold: 9 }]);
await scene("scene-10-end", card(`<div class="k">terreno</div><h1>Start on <em>solid ground</em>.</h1><div class="u">terreno.world</div><p style="font-size:34px;margin-top:20px">github.com/Onasachi/Terreno &nbsp;·&nbsp; Built on Chutes (SN64) and Desearch (SN22)</p>`), [{ hold: 5 }]);

ws.close(); chrome.kill();
rmSync(work, { recursive: true, force: true });
