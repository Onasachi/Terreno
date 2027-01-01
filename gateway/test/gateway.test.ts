import { createHmac } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.ts";
import { loadConfig, type Config } from "../src/config.ts";
import { createDb, migrate, type Db } from "../src/db.ts";
import { auditLedger } from "../src/ledger.ts";
import { decimalToKobo, koboToDecimal, tokenCostKobo } from "../src/money.ts";
import { creditAmountKobo, verifyBachsSignature } from "../src/payments/bachs.ts";

const ADMIN_URL = process.env.TEST_ADMIN_URL ?? "postgres://terreno:terreno@localhost:5544/postgres";
const TEST_DB = "terreno_test";
const SECRET = "whsec_test";
const MODEL = "test/model-a";
// Mock subnet price: $0.20 in, $0.80 out per million tokens. Rate 1500 NGN/USD, margin 15%.
const RATE = { id: 0, koboPerUsd: 150000, marginBps: 1500 };
const PRICE_IN = 200000;
const PRICE_OUT = 800000;
const USAGE = { prompt_tokens: 1000, completion_tokens: 500 };

function listen(handler: (req: IncomingMessage, res: ServerResponse, body: string) => void): Promise<Server> {
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => handler(req, res, body));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}
const urlOf = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;

function chatMock(name: string, state: { mode: "ok" | "500" | "402" | "hang"; calls: number }) {
  return listen((req, res, body) => {
    if (req.url?.endsWith("/models")) {
      res.setHeader("content-type", "application/json");
      return res.end(
        JSON.stringify({
          data: [
            { id: MODEL, context_length: 8000, price: { input: { usd: 0.2 }, output: { usd: 0.8 } } },
            { id: "test/unpriced" },
          ],
        }),
      );
    }
    state.calls++;
    if (state.mode === "500" || state.mode === "402") {
      res.statusCode = Number(state.mode);
      return res.end("boom");
    }
    if (state.mode === "hang") return; // never answers
    const b = JSON.parse(body);
    if (b.stream) {
      res.setHeader("content-type", "text/event-stream");
      const chunk = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      chunk({ id: "c1", choices: [{ index: 0, delta: { role: "assistant", content: `hello from ${name}` } }] });
      chunk({ id: "c1", choices: [{ index: 0, delta: { content: "!" }, finish_reason: "stop" }] });
      if (b.stream_options?.include_usage) chunk({ id: "c1", choices: [], usage: USAGE });
      res.end("data: [DONE]\n\n");
    } else {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          id: "c1",
          model: b.model,
          choices: [{ index: 0, message: { role: "assistant", content: `hello from ${name}` }, finish_reason: "stop" }],
          usage: USAGE,
        }),
      );
    }
  });
}

let db: Db;
let cfg: Config;
let app: ReturnType<typeof buildApp>;
let base: string;
const servers: Server[] = [];
const primary = { mode: "ok" as "ok" | "500" | "402" | "hang", calls: 0 };
const secondary = { mode: "ok" as "ok" | "500" | "402" | "hang", calls: 0 };
let checkoutSeq = 0;

async function signup(email: string) {
  const res = await fetch(`${base}/dash/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "correct horse" }),
  });
  expect(res.status).toBe(200);
  const cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  const dash = (path: string, method = "GET", body?: unknown) =>
    fetch(`${base}${path}`, {
      method,
      headers: { cookie, ...(body ? { "content-type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  return { cookie, dash };
}

function signedWebhook(event: unknown, secret = SECRET) {
  const raw = JSON.stringify(event);
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex");
  return fetch(`${base}/webhooks/bachs`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-bachs-signature-v2": `t=${t},v1=${sig}` },
    body: raw,
  });
}

/** Sign up, top up through the mocked Bachs checkout + webhook, and create an API key. */
async function fundedUser(email: string, naira: string, keyBody: object = {}) {
  const u = await signup(email);
  const top = await (await u.dash("/dash/topups", "POST", { amount: naira })).json();
  expect(top.checkout_url).toContain("https://pay.example/");
  const checkoutId = top.checkout_url.split("/").pop();
  const event = {
    id: `evt_${checkoutId}`,
    type: "collection.succeeded",
    data: { checkout_id: checkoutId, status: "SUCCEEDED", amount: naira, currency: "NGN", charge_id: "ch_1" },
  };
  expect((await signedWebhook(event)).status).toBe(200);
  const key = await (await u.dash("/dash/keys", "POST", { label: "test", ...keyBody })).json();
  const api = (path: string, body?: unknown) =>
    fetch(`${base}${path}`, {
      method: body ? "POST" : "GET",
      headers: { authorization: `Bearer ${key.key}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  const balance = async () => decimalToKobo((await (await api("/v1/balance")).json()).available);
  return { ...u, key, api, balance, event };
}

beforeAll(async () => {
  const admin = new pg.Client({ connectionString: ADMIN_URL });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${TEST_DB} WITH (FORCE)`);
  await admin.query(`CREATE DATABASE ${TEST_DB}`);
  await admin.end();

  const chutes = await chatMock("chutes", primary);
  const failover = await chatMock("failover", secondary);
  const desearch = await listen((req, res, body) => {
    const b = JSON.parse(body);
    if (req.headers.authorization !== "desearch-key") {
      res.statusCode = 401;
      return res.end("{}");
    }
    if (![10, 15, 20].includes(b.count)) {
      res.statusCode = 422; // the real API accepts only these sizes
      return res.end("{}");
    }
    res.setHeader("content-type", "application/json");
    res.end(
      JSON.stringify({
        results: Array.from({ length: b.count }, () => ({ url: "https://example.com", title: `About ${b.query}`, highlights: ["one", "two"] })),
        cost_usd: 0.0003 * b.count,
      }),
    );
  });
  const bachs = await listen((req, res, body) => {
    res.setHeader("content-type", "application/json");
    if (req.method === "POST" && req.url === "/v1/checkout-sessions") {
      const b = JSON.parse(body);
      if (b.payment_method_types[0] !== "NGN_BANK_TRANSFER" || !/^\d+\.\d{2}$/.test(b.pricing.amount)) {
        res.statusCode = 400;
        return res.end("{}");
      }
      const id = `chk_${++checkoutSeq}`;
      res.statusCode = 201;
      return res.end(JSON.stringify({ checkout_id: id, checkout_url: `https://pay.example/${id}`, status: "open" }));
    }
    res.end(JSON.stringify({ items: [], pagination: { has_more: false } }));
  });
  const fx = await listen((_req, res) => {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ rates: { NGN: 1500 } }));
  });
  servers.push(chutes, failover, desearch, bachs, fx);

  Object.assign(process.env, {
    DATABASE_URL: ADMIN_URL.replace(/\/postgres$/, `/${TEST_DB}`),
    CHUTES_BASE_URL: `${urlOf(chutes)}/v1`,
    CHUTES_API_KEY: "chutes-key",
    FAILOVER_NAME: "nineteen",
    FAILOVER_BASE_URL: `${urlOf(failover)}/v1`,
    FAILOVER_API_KEY: "failover-key",
    FAILOVER_MODEL_MAP: JSON.stringify({ [MODEL]: "mapped/model-a" }),
    DESEARCH_BASE_URL: urlOf(desearch),
    DESEARCH_API_KEY: "desearch-key",
    BACHS_BASE_URL: urlOf(bachs),
    BACHS_API_KEY: "sk_sandbox_x",
    BACHS_WEBHOOK_SECRET: SECRET,
    FX_RATE_URL: urlOf(fx),
    MARGIN_BPS: "1500",
    UPSTREAM_TIMEOUT_MS: "400",
  });
  cfg = loadConfig();
  db = createDb(cfg.databaseUrl);
  await migrate(db);
  const { refreshRate, syncChutesPrices } = await import("../src/pricing.ts");
  await refreshRate(db, cfg);
  expect(await syncChutesPrices(db, cfg)).toBe(1); // the unpriced model is skipped
  app = buildApp(db, cfg, { logger: false });
  await app.listen({ port: 0, host: "127.0.0.1" });
  base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await app?.close();
  await db?.end();
  servers.forEach((s) => s.close());
});

describe("money", () => {
  it("converts decimal strings to kobo and back without floats", () => {
    expect(decimalToKobo("29.00")).toBe(2900);
    expect(decimalToKobo("0.1")).toBe(10);
    expect(decimalToKobo("75000")).toBe(7500000);
    expect(koboToDecimal(7500005)).toBe("75000.05");
    for (const bad of ["1.234", "-5", "1e3", "", "abc", "1,000"]) expect(() => decimalToKobo(bad)).toThrow();
  });

  it("prices tokens as USD cost x rate x (1 + margin), rounded up to a kobo", () => {
    // 1000 in at $0.20/M + 500 out at $0.80/M = $0.0006; x 1500 = NGN 0.90; x 1.15 = 103.5 kobo -> 104
    expect(tokenCostKobo(1000, 500, PRICE_IN, PRICE_OUT, RATE)).toBe(104);
    expect(tokenCostKobo(0, 0, PRICE_IN, PRICE_OUT, RATE)).toBe(0);
    expect(tokenCostKobo(1, 0, PRICE_IN, PRICE_OUT, RATE)).toBe(1);
  });

  it("never credits more than Bachs collected", () => {
    expect(creditAmountKobo("amount", { amount: "1000.00", settlement: "985.00", fee: "15.00" })).toBe(100000);
    expect(creditAmountKobo("settlement", { amount: "1000.00", settlement: "985.00", fee: "15.00" })).toBe(98500);
    // An under-payment reported with the requested amount is capped at settlement + fee.
    expect(creditAmountKobo("amount", { amount: "1000.00", settlement: "492.50", fee: "7.50" })).toBe(50000);
  });
});

describe("bachs webhook signature", () => {
  const raw = Buffer.from('{"id":"evt_1"}');
  const t = 1_800_000_000;
  const sig = createHmac("sha256", SECRET).update(`${t}.`).update(raw).digest("hex");
  it("accepts V2 and legacy headers, including a rotated secret list", () => {
    expect(verifyBachsSignature(raw, { "x-bachs-signature-v2": `t=${t},v1=${sig}` }, SECRET, t * 1000)).toBe(true);
    expect(verifyBachsSignature(raw, { "x-bachs-signature-v2": `t=${t},v1=${"0".repeat(64)},v1=${sig}` }, SECRET, t * 1000)).toBe(true);
    expect(verifyBachsSignature(raw, { "x-bachs-timestamp": String(t), "x-bachs-signature": sig }, SECRET, t * 1000)).toBe(true);
  });
  it("rejects a wrong secret, a changed body, a stale timestamp and an empty secret", () => {
    const h = { "x-bachs-signature-v2": `t=${t},v1=${sig}` };
    expect(verifyBachsSignature(raw, h, "other", t * 1000)).toBe(false);
    expect(verifyBachsSignature(Buffer.from('{"id":"evt_2"}'), h, SECRET, t * 1000)).toBe(false);
    expect(verifyBachsSignature(raw, h, SECRET, (t + 301) * 1000)).toBe(false);
    expect(verifyBachsSignature(raw, h, "", t * 1000)).toBe(false);
  });
});

describe("gateway", () => {
  it("lists models with naira prices", async () => {
    const body = await (await fetch(`${base}/v1/models`)).json();
    expect(body.data).toHaveLength(1);
    // $0.20 x 1500 x 1.15 = NGN 345.00 per million input tokens
    expect(body.data[0].pricing).toEqual({
      currency: "NGN",
      input_per_million_tokens: "345.00",
      output_per_million_tokens: "1380.00",
    });
  });

  it("rejects a missing or revoked key", async () => {
    const res = await fetch(`${base}/v1/balance`, { headers: { authorization: "Bearer trn_nope" } });
    expect(res.status).toBe(401);
    const u = await fundedUser("revoked@example.com", "500.00");
    await u.dash(`/dash/keys/${u.key.id}`, "DELETE");
    expect((await u.api("/v1/balance")).status).toBe(401);
  });

  it("credits a top-up once even when the webhook repeats, and rejects a bad signature", async () => {
    const u = await fundedUser("topup@example.com", "2000.00");
    expect(await u.balance()).toBe(200000);
    const again = await signedWebhook(u.event);
    expect(again.status).toBe(200);
    expect((await again.json()).outcome).toBe("duplicate");
    // A different event id for the same checkout must not credit again either.
    const other = await signedWebhook({ ...u.event, id: `${u.event.id}_b` });
    expect((await other.json()).outcome).toBe("duplicate");
    expect(await u.balance()).toBe(200000);

    const forged = await signedWebhook({ ...u.event, id: "evt_forged" }, "wrong-secret");
    expect(forged.status).toBe(400);
    expect(await u.balance()).toBe(200000);
  });

  it("charges a chat completion the exact naira cost", async () => {
    const u = await fundedUser("chat@example.com", "1000.00");
    const res = await u.api("/v1/chat/completions", { model: MODEL, messages: [{ role: "user", content: "hi" }] });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.choices[0].message.content).toBe("hello from chutes");
    expect(body.terreno.subnet).toBe("chutes");
    expect(body.terreno.cost_ngn).toBe("1.04");
    expect(await u.balance()).toBe(100000 - 104);

    const usage = await (await u.api("/v1/usage")).json();
    expect(usage.data[0]).toMatchObject({ subnet: "chutes", tokens_in: 1000, tokens_out: 500, cost_ngn: "1.04", status: "settled" });
  });

  it("streams, hides the usage chunk the caller did not ask for, and bills from it", async () => {
    const u = await fundedUser("stream@example.com", "1000.00");
    const res = await u.api("/v1/chat/completions", { model: MODEL, stream: true, messages: [{ role: "user", content: "hi" }] });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("x-terreno-subnet")).toBe("chutes");
    const text = await res.text();
    expect(text).toContain("hello from chutes");
    expect(text).toContain("data: [DONE]");
    expect(text).not.toContain("prompt_tokens");
    expect(await u.balance()).toBe(100000 - 104);

    const asked = await u.api("/v1/chat/completions", {
      model: MODEL, stream: true, stream_options: { include_usage: true }, messages: [{ role: "user", content: "hi" }],
    });
    expect(await asked.text()).toContain("prompt_tokens");
  });

  it("returns 402 when the wallet cannot cover the worst case, and holds nothing", async () => {
    const u = await fundedUser("poor@example.com", "100.00");
    // 100k output tokens would cost far more than NGN 100, but the model's context caps the hold at 8000.
    // 8000 out x $0.80/M x 1500 x 1.15 = NGN 11.04, so drain the wallet first with a small limit.
    const drained = await db.query("UPDATE wallets SET balance_kobo = 5 WHERE user_id = (SELECT id FROM users WHERE email = 'poor@example.com')");
    expect(drained.rowCount).toBe(1);
    const before = primary.calls;
    const res = await u.api("/v1/chat/completions", { model: MODEL, max_tokens: 4000, messages: [{ role: "user", content: "hi" }] });
    expect(res.status).toBe(402);
    expect((await res.json()).error.code).toBe("insufficient_balance");
    expect(primary.calls).toBe(before); // never reached the subnet
    const w = await db.query("SELECT held_kobo FROM wallets WHERE user_id = (SELECT id FROM users WHERE email = 'poor@example.com')");
    expect(w.rows[0].held_kobo).toBe(0);
    // Put the ledger-backed balance back so the audit at the end stays meaningful.
    await db.query("UPDATE wallets SET balance_kobo = 10000 WHERE user_id = (SELECT id FROM users WHERE email = 'poor@example.com')");
  });

  it("fails over to the second subnet when the primary errors or hangs", async () => {
    const u = await fundedUser("failover@example.com", "1000.00");
    for (const mode of ["500", "hang"] as const) {
      primary.mode = mode;
      const res = await u.api("/v1/chat/completions", { model: MODEL, messages: [{ role: "user", content: "hi" }] });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.choices[0].message.content).toBe("hello from failover");
      expect(body.terreno).toMatchObject({ subnet: "nineteen", failed_over: true });
      expect(body.model).toBe(MODEL);
    }
    primary.mode = "500";
    const s = await u.api("/v1/chat/completions", { model: MODEL, stream: true, messages: [{ role: "user", content: "hi" }] });
    expect(await s.text()).toContain("hello from failover");

    // Both down: 502 and no charge.
    secondary.mode = "500";
    const before = await u.balance();
    const down = await u.api("/v1/chat/completions", { model: MODEL, messages: [{ role: "user", content: "hi" }] });
    expect(down.status).toBe(502);
    expect(await u.balance()).toBe(before);
    primary.mode = "ok";
    secondary.mode = "ok";

    const usage = await (await u.dash("/dash/usage")).json();
    const nineteen = usage.by_subnet.find((x: any) => x.subnet === "nineteen");
    expect(nineteen).toMatchObject({ requests: 3, failovers: 3 });
  });

  it("never shows the caller a 402 that is about our own subnet account", async () => {
    const u = await fundedUser("upstream402@example.com", "1000.00");
    primary.mode = "402";
    const viaFailover = await u.api("/v1/chat/completions", { model: MODEL, messages: [{ role: "user", content: "hi" }] });
    expect(viaFailover.status).toBe(200);
    expect((await viaFailover.json()).terreno.subnet).toBe("nineteen");
    secondary.mode = "402";
    const before = await u.balance();
    const res = await u.api("/v1/chat/completions", { model: MODEL, messages: [{ role: "user", content: "hi" }] });
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe("upstream_unavailable");
    expect(await u.balance()).toBe(before);
    primary.mode = "ok";
    secondary.mode = "ok";
  });

  it("enforces a per-key spend limit", async () => {
    // Each call holds about NGN 1.42 (1024 default max tokens) and costs NGN 1.04.
    const u = await fundedUser("limit@example.com", "1000.00", { spend_limit: "2.50" });
    const call = () => u.api("/v1/chat/completions", { model: MODEL, messages: [{ role: "user", content: "hi" }] });
    expect((await call()).status).toBe(200);
    expect((await call()).status).toBe(200);
    const third = await call();
    expect(third.status).toBe(403);
    expect((await third.json()).error.code).toBe("spend_limit_reached");
    expect(await u.balance()).toBe(100000 - 208);
  });

  it("serves search through Desearch and charges for it", async () => {
    const u = await fundedUser("search@example.com", "1000.00");
    const res = await u.api("/v1/search", { query: "lagos weather" });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.results[0]).toMatchObject({ title: "About lagos weather", url: "https://example.com", snippet: "one … two" });
    // $0.003 x 1500 x 1.15 = NGN 5.175 -> 518 kobo
    expect(body.terreno.cost_ngn).toBe("5.18");
    expect(await u.balance()).toBe(100000 - 518);
    expect((await u.api("/v1/search", { query: "" })).status).toBe(400);
    // 3 results asked: Desearch is sent 10, the caller gets 3.
    const three = await (await u.api("/v1/search", { query: "x", count: 3 })).json();
    expect(three.results).toHaveLength(3);
    expect(three.terreno.cost_ngn).toBe("5.18");
    // 12 asked: sent as 15 and billed as 15 ($0.0045 x 1500 x 1.15 = 776.25 -> 777 kobo).
    const twelve = await (await u.api("/v1/search", { query: "x", count: 12 })).json();
    expect(twelve.results).toHaveLength(12);
    expect(twelve.terreno.cost_ngn).toBe("7.77");
    expect((await u.api("/v1/search", { query: "x", count: 21 })).status).toBe(400);
  });

  it("prices at the feed rate plus a spread, or at a fixed rate", async () => {
    const { refreshRate, currentRate } = await import("../src/pricing.ts");
    const before = await currentRate(db);
    try {
      await refreshRate(db, { ...cfg, fxRateSpreadBps: 650 });
      const spread = await currentRate(db);
      expect(spread!.koboPerUsd).toBe(159750); // 1500 x 1.065
      expect(spread!.source).toContain("+650bps");

      await refreshRate(db, { ...cfg, fxRateFixed: 1480, fxRateUrl: "http://127.0.0.1:1/unreachable" });
      const fixed = await currentRate(db);
      expect(fixed!.koboPerUsd).toBe(148000);
      expect(fixed!.source).toBe("FX_RATE_FIXED");
      const models = await (await fetch(`${base}/v1/models`)).json();
      expect(models.rate.usd_ngn).toBe("1480.00");

      // A live market quote: Busha's price to buy USDT with naira.
      let quote = "1590.50";
      const busha = createServer((_q, r) => {
        r.setHeader("content-type", "application/json");
        r.end(JSON.stringify({ data: [{ id: "BTCNGN", buy_price: { amount: "9" } }, { id: "USDTNGN", buy_price: { amount: quote } }] }));
      });
      await new Promise<void>((ok) => busha.listen(0, "127.0.0.1", ok));
      const market = { ...cfg, fxRateSource: "busha" as const, fxBushaUrl: urlOf(busha), fxRateSpreadBps: 650 };
      try {
        await refreshRate(db, market);
        expect(await currentRate(db)).toMatchObject({ koboPerUsd: 159050, source: "busha USDTNGN buy" });
        // A quote far from mid-market is refused; the feed plus the spread is used instead.
        quote = "15.90";
        await refreshRate(db, market);
        expect((await currentRate(db))!.koboPerUsd).toBe(159750);
        // Busha unreachable: same fallback.
        await refreshRate(db, { ...market, fxBushaUrl: "http://127.0.0.1:1/unreachable" });
        expect((await currentRate(db))!.source).toContain("+650bps");
      } finally {
        busha.close();
      }
    } finally {
      await refreshRate(db, cfg); // back to the plain feed rate for the other tests
    }
    expect((await currentRate(db))!.koboPerUsd).toBe(before!.koboPerUsd);
  });

  it("serves MCP: agents call tools on the same wallet", async () => {
    const u = await fundedUser("mcp@example.com", "1000.00");
    const mcp = (body: unknown, key = u.key.key) =>
      fetch(`${base}/mcp`, {
        method: "POST",
        headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify(body),
      });
    const call = async (name: string, args: object = {}) =>
      (await (await mcp({ jsonrpc: "2.0", id: 9, method: "tools/call", params: { name, arguments: args } })).json()).result;

    expect((await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }, "trn_wrong")).status).toBe(401);

    const init = await (await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "t", version: "0" } } })).json();
    expect(init.result).toMatchObject({ protocolVersion: "2025-03-26", serverInfo: { name: "terreno" }, capabilities: { tools: {} } });
    // An unknown future version gets the newest one this server speaks.
    const future = await (await mcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2099-01-01" } })).json();
    expect(future.result.protocolVersion).toBe("2025-06-18");

    expect((await mcp({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);

    const list = await (await mcp({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
    expect(list.result.tools.map((t: any) => t.name)).toEqual(["terreno_chat", "terreno_search", "terreno_models", "terreno_balance", "terreno_usage"]);

    const chat = await call("terreno_chat", { model: MODEL, prompt: "hi", system: "be brief" });
    expect(chat.isError).toBe(false);
    expect(chat.content[0].text).toContain("hello from chutes");
    expect(chat.content[0].text).toContain("₦1.04 via chutes");
    expect(chat.structuredContent).toMatchObject({ cost_ngn: "1.04", subnet: "chutes" });

    const search = await call("terreno_search", { query: "lagos", count: 2 });
    expect(search.structuredContent.results).toHaveLength(2);

    const models = await call("terreno_models");
    expect(models.structuredContent.models[0]).toMatchObject({ id: MODEL, input_ngn_per_million: "345.00" });

    // Chat and search were charged to the same wallet the HTTP API uses.
    expect(await u.balance()).toBe(100000 - 104 - 518);
    const balance = await call("terreno_balance");
    expect(balance.structuredContent.available).toBe("993.78");
    const usage = await call("terreno_usage", { limit: 5 });
    expect(usage.structuredContent.requests).toHaveLength(2);

    // Failures come back as tool errors the agent can read, not protocol errors.
    const bad = await call("terreno_chat", { model: "nope", prompt: "hi" });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toContain("Unknown model");
    const unknown = await (await mcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "nope", arguments: {} } })).json();
    expect(unknown.error.code).toBe(-32602);
    const method = await (await mcp({ jsonrpc: "2.0", id: 4, method: "resources/list" })).json();
    expect(method.error.code).toBe(-32601);
    expect((await fetch(`${base}/mcp`)).status).toBe(405);
  });

  it("runs 50 concurrent streams with no billing drift", async () => {
    const u = await fundedUser("load@example.com", "5000.00");
    const results = await Promise.all(
      Array.from({ length: 50 }, async () => {
        const res = await u.api("/v1/chat/completions", { model: MODEL, stream: true, messages: [{ role: "user", content: "hi" }] });
        return { status: res.status, text: await res.text() };
      }),
    );
    expect(results.every((r) => r.status === 200 && r.text.includes("[DONE]"))).toBe(true);
    expect(await u.balance()).toBe(500000 - 50 * 104);
    const w = await db.query("SELECT held_kobo FROM wallets w JOIN users u ON u.id = w.user_id WHERE u.email = 'load@example.com'");
    expect(w.rows[0].held_kobo).toBe(0);
  });

  it("cannot overspend: concurrent requests on a thin wallet never push it below zero", async () => {
    const u = await fundedUser("thin@example.com", "100.00");
    // Leave room for exactly three holds of 142 kobo.
    await db.query(
      `INSERT INTO ledger_entries (txn_id, wallet_id, amount_kobo, kind, ref) SELECT gen_random_uuid(), w.id, -9570, 'test', 'drain' FROM wallets w JOIN users u ON u.id = w.user_id WHERE u.email = 'thin@example.com'`,
    );
    await db.query(
      `INSERT INTO ledger_entries (txn_id, account, amount_kobo, kind, ref) SELECT txn_id, 'test:drain', 9570, 'test', 'drain' FROM ledger_entries WHERE ref = 'drain' AND wallet_id IS NOT NULL`,
    );
    await db.query("UPDATE wallets w SET balance_kobo = 430 FROM users u WHERE u.id = w.user_id AND u.email = 'thin@example.com'");
    const statuses = await Promise.all(
      Array.from({ length: 12 }, async () =>
        (await u.api("/v1/chat/completions", { model: MODEL, messages: [{ role: "user", content: "hi" }] })).status,
      ),
    );
    const ok = statuses.filter((s) => s === 200).length;
    expect(ok).toBeGreaterThanOrEqual(3);
    expect(statuses.every((s) => s === 200 || s === 402)).toBe(true);
    expect(await u.balance()).toBe(430 - ok * 104);
    expect(await u.balance()).toBeGreaterThanOrEqual(0);
  });

  it("keeps the ledger balanced: every transaction sums to zero and every wallet matches its entries", async () => {
    // The 402 test edited one balance by hand; rebuild that wallet's cache from the ledger first.
    await db.query(
      `UPDATE wallets w SET balance_kobo = (SELECT COALESCE(sum(amount_kobo), 0) FROM ledger_entries e WHERE e.wallet_id = w.id)
       FROM users u WHERE u.id = w.user_id AND u.email = 'poor@example.com'`,
    );
    const audit = await auditLedger(db);
    expect(audit).toEqual({ unbalancedTxns: 0, walletsOffLedger: 0, ledgerTotal: 0 });
    const held = await db.query("SELECT count(*)::int AS n FROM requests WHERE status = 'held'");
    expect(held.rows[0].n).toBe(0);
  });
});
