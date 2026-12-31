// Stand-ins for Chutes, a failover subnet, Desearch, Bachs and the rate feed,
// so the whole product can be driven locally without any real keys or money.
//
//   npx tsx scripts/mock-upstreams.ts        (listens on :9911)
//
// Point the gateway at it with the env printed on start. The fake Bachs
// checkout page has a "Pay" button that sends a correctly signed
// collection.succeeded webhook to the gateway, as a real transfer would.
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";

const PORT = Number(process.env.MOCK_PORT ?? 9911);
const GATEWAY = process.env.MOCK_GATEWAY_URL ?? "http://localhost:8787";
const RETURN_TO = process.env.MOCK_RETURN_URL ?? "http://localhost:3100/dashboard?topup=done";
const SECRET = process.env.BACHS_WEBHOOK_SECRET ?? "whsec_mock";
const ME = `http://localhost:${PORT}`;

const MODELS = [
  { id: "mock/fast-chat", context_length: 32000, price: { input: { usd: 0.2 }, output: { usd: 0.8 } } },
  { id: "mock/big-chat", context_length: 128000, price: { input: { usd: 1.35 }, output: { usd: 4.25 } } },
];
const checkouts = new Map<string, { amount: string; metadata: unknown; paid: boolean }>();
/** Flip with POST /control {"chutes":"down"|"up"} to rehearse failover. */
const state = { chutes: "up" };

const words = (s: string) => Math.max(1, Math.ceil(s.length / 4));

createServer((req, res) => {
  let raw = "";
  req.on("data", (c) => (raw += c));
  req.on("end", async () => {
    const url = new URL(req.url ?? "/", ME);
    const send = (status: number, body: unknown, type = "application/json") => {
      res.writeHead(status, { "content-type": type });
      res.end(typeof body === "string" ? body : JSON.stringify(body));
    };
    const path = url.pathname;

    if (path === "/control" && req.method === "POST") {
      Object.assign(state, JSON.parse(raw || "{}"));
      return send(200, state);
    }
    if (path === "/fx") return send(200, { rates: { NGN: 1500 } });

    // ---- chat subnets: /chutes/v1/* and /failover/v1/* ----
    const chat = /^\/(chutes|failover)\/v1\/(models|chat\/completions)$/.exec(path);
    if (chat) {
      const [, who, what] = chat;
      if (what === "models") return send(200, { object: "list", data: MODELS });
      if (who === "chutes" && state.chutes === "down") return send(503, { error: "mock outage" });
      const b = JSON.parse(raw);
      const prompt = JSON.stringify(b.messages);
      const text = `Hello from the ${who} mock. You sent ${b.messages.length} message(s).`;
      const usage = { prompt_tokens: words(prompt), completion_tokens: words(text), total_tokens: words(prompt) + words(text) };
      if (!b.stream) {
        return send(200, {
          id: `chatcmpl-${randomUUID()}`, object: "chat.completion", model: b.model,
          choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }], usage,
        });
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      const id = `chatcmpl-${randomUUID()}`;
      for (const piece of text.match(/\S+\s*/g) ?? []) {
        res.write(`data: ${JSON.stringify({ id, object: "chat.completion.chunk", model: b.model, choices: [{ index: 0, delta: { content: piece } }] })}\n\n`);
        await new Promise((r) => setTimeout(r, 60));
      }
      res.write(`data: ${JSON.stringify({ id, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
      if (b.stream_options?.include_usage) res.write(`data: ${JSON.stringify({ id, choices: [], usage })}\n\n`);
      return res.end("data: [DONE]\n\n");
    }

    // ---- Desearch ----
    if (path === "/desearch/search" && req.method === "POST") {
      const b = JSON.parse(raw);
      if (![10, 15, 20].includes(b.count)) return send(422, { detail: "count must be 10, 15 or 20" });
      const n = b.count;
      return send(200, {
        results: Array.from({ length: n }, (_, i) => ({
          url: `https://example.com/${i + 1}`, title: `Result ${i + 1} for ${b.query}`, highlights: [`Mock snippet ${i + 1}.`],
        })),
        cost_usd: 0.0003 * Math.max(b.count ?? 10, 10),
      });
    }

    // ---- Bachs ----
    if (path === "/bachs/v1/checkout-sessions" && req.method === "POST") {
      const b = JSON.parse(raw);
      const id = `chk_mock_${randomUUID().slice(0, 8)}`;
      checkouts.set(id, { amount: b.pricing.amount, metadata: b.metadata, paid: false });
      return send(201, { checkout_id: id, checkout_url: `${ME}/bachs/pay/${id}`, status: "open" });
    }
    if (path === "/bachs/v1/payments") return send(200, { items: [], pagination: { has_more: false } });
    const pay = /^\/bachs\/pay\/([\w-]+)$/.exec(path);
    if (pay) {
      const id = pay[1]!;
      const c = checkouts.get(id);
      if (!c) return send(404, "Unknown checkout", "text/plain");
      if (req.method === "GET") {
        return send(
          200,
          `<!doctype html><meta name=viewport content="width=device-width"><title>Mock bank transfer</title>
           <body style="font:16px system-ui;max-width:420px;margin:60px auto;padding:0 16px">
           <h1>Mock bank transfer</h1><p>Checkout <code>${id}</code></p>
           <p>Amount: <b>NGN ${c.amount}</b></p>
           <p>This stands in for the Bachs checkout page. Pressing the button sends the signed
           <code>collection.succeeded</code> webhook to the gateway.</p>
           <form method=post><button style="font:inherit;padding:10px 16px">Pay NGN ${c.amount}</button></form>`,
          "text/html",
        );
      }
      const event = {
        id: `evt_mock_${randomUUID().slice(0, 8)}`,
        type: "collection.succeeded",
        created_at: new Date().toISOString(),
        data: {
          charge_id: `ch_mock_${id.slice(-8)}`, checkout_id: id, status: "SUCCEEDED",
          amount: c.amount, currency: "NGN", metadata: c.metadata,
          payment_method_details: { type: "bank_transfer", bank_transfer: { session_id: `sess_${id.slice(-8)}` } },
        },
      };
      const body = JSON.stringify(event);
      const t = Math.floor(Date.now() / 1000);
      const sig = createHmac("sha256", SECRET).update(`${t}.${body}`).digest("hex");
      const headers = { "content-type": "application/json", "x-bachs-signature-v2": `t=${t},v1=${sig}` };
      // Deliver twice, as an at-least-once sender may.
      const first = await fetch(`${GATEWAY}/webhooks/bachs`, { method: "POST", headers, body });
      await fetch(`${GATEWAY}/webhooks/bachs`, { method: "POST", headers, body });
      c.paid = true;
      if (!first.ok) return send(502, `Gateway refused the webhook: ${first.status} ${await first.text()}`, "text/plain");
      res.writeHead(303, { location: RETURN_TO });
      return res.end();
    }
    send(404, { error: "not found" });
  });
}).listen(PORT, () => {
  console.log(`mock upstreams on ${ME}\n\nGateway env:\n` + [
    `CHUTES_BASE_URL=${ME}/chutes/v1`, "CHUTES_API_KEY=mock",
    "FAILOVER_NAME=mock-failover", `FAILOVER_BASE_URL=${ME}/failover/v1`, "FAILOVER_API_KEY=mock",
    `FAILOVER_MODEL_MAP={"mock/fast-chat":"mock/fast-chat","mock/big-chat":"mock/big-chat"}`,
    `DESEARCH_BASE_URL=${ME}/desearch`, "DESEARCH_API_KEY=mock",
    `BACHS_BASE_URL=${ME}/bachs`, "BACHS_API_KEY=sk_sandbox_mock", `BACHS_WEBHOOK_SECRET=${SECRET}`,
    `FX_RATE_URL=${ME}/fx`,
  ].join("\n"));
});
