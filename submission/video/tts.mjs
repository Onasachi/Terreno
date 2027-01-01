// Generates the narration with ElevenLabs: narration/NN.txt → narration/NN.mp3
// Usage: ELEVENLABS_API_KEY=... node tts.mjs [scene numbers...]     VOICE_ID and MODEL_ID are optional.
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
const dir = new URL("./narration/", import.meta.url).pathname;
const key = process.env.ELEVENLABS_API_KEY;
if (!key) { console.error("Set ELEVENLABS_API_KEY"); process.exit(1); }
const voice = process.env.VOICE_ID ?? "1qi4kxTS7w8scQffJRCv"; // "John - Authoritative Nigerian Explainer", from the voice library
const model = process.env.MODEL_ID ?? "eleven_multilingual_v2";
const only = process.argv.slice(2);
const files = readdirSync(dir).filter((f) => /^\d\d\.txt$/.test(f)).sort();
for (const [i, f] of files.entries()) {
  const nn = f.slice(0, 2);
  if (only.length && !only.includes(nn)) continue;
  const text = readFileSync(join(dir, f), "utf8").trim();
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`, {
    method: "POST",
    headers: { "xi-api-key": key, "content-type": "application/json" },
    body: JSON.stringify({ text, model_id: model, voice_settings: { stability: 0.55, similarity_boost: 0.75, style: 0.1, use_speaker_boost: true },
      previous_text: i > 0 ? readFileSync(join(dir, files[i - 1]), "utf8").trim() : undefined,
      next_text: i < files.length - 1 ? readFileSync(join(dir, files[i + 1]), "utf8").trim() : undefined }),
  });
  if (!res.ok) { console.error(nn, res.status, (await res.text()).slice(0, 400)); process.exit(1); }
  writeFileSync(join(dir, `${nn}.mp3`), Buffer.from(await res.arrayBuffer()));
  console.log("wrote", `${nn}.mp3`);
}
