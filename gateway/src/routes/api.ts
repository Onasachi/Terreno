import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { FastifyInstance, FastifyReply } from "fastify";
import { chatAdapters, type ChatAdapter } from "../adapters/chat.ts";
import { desearchSearch, searchListMusd, UpstreamError } from "../adapters/desearch.ts";
import { authenticateKey } from "../auth.ts";
import type { Config } from "../config.ts";
import type { Db } from "../db.ts";
import { InsufficientBalance, placeHold, settle, SpendLimitReached } from "../ledger.ts";
import { koboToDecimal, musdToKobo, nairaPerMtok, tokenCostKobo } from "../money.ts";
import { currentRate, getPrice } from "../pricing.ts";

export function apiError(reply: FastifyReply, status: number, code: string, message: string) {
  return reply.status(status).send({ error: { message, type: "terreno_error", code } });
}

/** Rough upper-leaning token estimate, used for the hold and when the upstream omits usage. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3) + 8;
}

interface Opened {
  adapter: ChatAdapter;
  res: Response;
  failedOver: boolean;
  /** Streaming: the reader plus the first chunk already read. */
  reader?: ReadableStreamDefaultReader<Uint8Array>;
  first?: ReadableStreamReadResult<Uint8Array>;
  /** Non-streaming: the whole body. */
  text?: string;
}

/**
 * Try each adapter in order. A timeout, network error, 429, 5xx, or a refusal
 * of our own subnet account (401, 402, 403) before the first byte moves on to
 * the next subnet. Any other 4xx is the caller's own error and is returned as is.
 */
async function openUpstream(
  adapters: ChatAdapter[],
  body: Record<string, unknown>,
  model: string,
  stream: boolean,
  timeoutMs: number,
  clientGone: AbortSignal,
): Promise<Opened | { error: string }> {
  let lastError = "no subnet can serve this model";
  let tried = 0;
  for (const adapter of adapters) {
    const upstreamModel = adapter.resolveModel(model);
    if (!upstreamModel) continue;
    if (clientGone.aborted) return { error: "client disconnected" };
    const ctl = new AbortController();
    const onGone = () => ctl.abort();
    clientGone.addEventListener("abort", onGone, { once: true });
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    const failedOver = tried > 0;
    tried++;
    try {
      const res = await adapter.send({ ...body, model: upstreamModel }, ctl.signal);
      // 401, 402 and 403 are about our account with the subnet (bad key, no credit),
      // never about the caller, so they must not reach the caller as their own error.
      if (res.status >= 500 || [401, 402, 403, 429].includes(res.status)) {
        lastError = `${adapter.name} returned ${res.status}`;
        await res.body?.cancel().catch(() => {});
        continue;
      }
      if (!res.ok || !stream) {
        const text = await res.text();
        return { adapter, res, failedOver, text };
      }
      const reader = res.body!.getReader();
      const first = await reader.read(); // still under the timeout: this is the first token
      return { adapter, res, failedOver, reader, first };
    } catch (e) {
      if (clientGone.aborted) return { error: "client disconnected" };
      lastError = `${adapter.name}: ${ctl.signal.aborted ? "timed out" : (e as Error).message}`;
    } finally {
      clearTimeout(timer);
      // Keep the client-disconnect link alive for the streaming phase.
    }
  }
  return { error: lastError };
}

interface Usage {
  prompt_tokens?: number;
  completion_tokens?: number;
}

export function registerApiRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  const adapters = chatAdapters(cfg);

  // ---- GET /v1/models: public, so prices can be read before signing up ----
  app.get("/v1/models", async (_req, reply) => {
    const rate = await currentRate(db);
    if (!rate) return apiError(reply, 503, "rate_unavailable", "No exchange rate has been loaded yet.");
    const rows = await db.query("SELECT * FROM prices WHERE active ORDER BY model");
    return {
      object: "list",
      rate: {
        usd_ngn: koboToDecimal(rate.koboPerUsd),
        margin_percent: rate.marginBps / 100,
        fetched_at: rate.fetchedAt,
      },
      data: rows.rows.map((p) => ({
        id: p.model,
        object: "model",
        owned_by: p.subnet,
        context_length: p.context_length,
        pricing: {
          currency: "NGN",
          input_per_million_tokens: nairaPerMtok(p.input_musd_per_mtok, rate),
          output_per_million_tokens: nairaPerMtok(p.output_musd_per_mtok, rate),
        },
      })),
    };
  });

  // ---- POST /v1/chat/completions ----
  app.post("/v1/chat/completions", async (req, reply) => {
    const key = await authenticateKey(db, req);
    if (!key) return apiError(reply, 401, "invalid_api_key", "Missing or invalid API key.");

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body.model !== "string" || !Array.isArray(body.messages)) {
      return apiError(reply, 400, "invalid_request", "`model` and `messages` are required.");
    }
    const model = body.model;
    const price = await getPrice(db, model);
    if (!price) return apiError(reply, 404, "model_not_found", `Unknown model: ${model}. See GET /v1/models.`);
    const rate = await currentRate(db);
    if (!rate) return apiError(reply, 503, "rate_unavailable", "No exchange rate has been loaded yet.");

    // Worst case: every prompt character is expensive and the reply uses all of max_tokens.
    const asked = body.max_completion_tokens ?? body.max_tokens;
    if (asked !== undefined && (typeof asked !== "number" || !Number.isInteger(asked) || asked < 1)) {
      return apiError(reply, 400, "invalid_request", "`max_tokens` must be a positive integer.");
    }
    let maxTokens = (asked as number | undefined) ?? cfg.defaultMaxTokens;
    if (price.contextLength) maxTokens = Math.min(maxTokens, price.contextLength);
    const estIn = estimateTokens(JSON.stringify(body.messages) + JSON.stringify(body.tools ?? ""));
    const holdKobo = Math.max(
      1,
      tokenCostKobo(estIn, maxTokens, price.inputMusdPerMtok, price.outputMusdPerMtok, rate),
    );

    const requestId = randomUUID();
    try {
      await placeHold(db, {
        requestId,
        userId: key.userId,
        walletId: key.walletId,
        apiKeyId: key.apiKeyId,
        endpoint: "chat.completions",
        model,
        holdKobo,
        fxRateId: rate.id,
      });
    } catch (e) {
      if (e instanceof InsufficientBalance) {
        return apiError(
          reply,
          402,
          "insufficient_balance",
          `This request could cost up to NGN ${koboToDecimal(holdKobo)}. Top up your wallet or lower max_tokens.`,
        );
      }
      if (e instanceof SpendLimitReached) {
        return apiError(reply, 403, "spend_limit_reached", "This API key has reached its spend limit.");
      }
      throw e;
    }

    const started = Date.now();
    const stream = body.stream === true;
    const clientWantsUsage =
      (body.stream_options as { include_usage?: boolean } | undefined)?.include_usage === true;
    const outBody: Record<string, unknown> = { ...body };
    if (asked === undefined) outBody.max_tokens = maxTokens; // the hold assumed this bound
    if (stream) outBody.stream_options = { ...(body.stream_options as object), include_usage: true };

    const gone = new AbortController();
    reply.raw.on("close", () => {
      if (!reply.raw.writableFinished) gone.abort();
    });

    let subnet: string | null = null;
    let failedOver = false;
    let usage: Usage | null = null;
    let outChars = 0;
    let error: string | null = null;
    let produced = false;

    const finish = async () => {
      const tokensIn = usage?.prompt_tokens ?? (produced ? estIn : 0);
      const tokensOut = usage?.completion_tokens ?? Math.ceil(outChars / 4);
      const charge = produced
        ? tokenCostKobo(tokensIn, tokensOut, price.inputMusdPerMtok, price.outputMusdPerMtok, rate)
        : 0;
      const charged = await settle(db, {
        requestId,
        chargeKobo: charge,
        subnet,
        failedOver,
        tokensIn: produced ? tokensIn : null,
        tokensOut: produced ? tokensOut : null,
        usageEstimated: produced && !usage,
        latencyMs: Date.now() - started,
        error,
      });
      return { charged, tokensIn, tokensOut };
    };

    try {
      const opened = await openUpstream(adapters, outBody, model, stream, cfg.upstreamTimeoutMs, gone.signal);
      if ("error" in opened) {
        error = opened.error;
        await finish();
        return apiError(reply, 502, "upstream_unavailable", `No subnet could serve the request (${opened.error}).`);
      }
      subnet = opened.adapter.name;
      failedOver = opened.failedOver;
      reply.header("x-terreno-request-id", requestId).header("x-terreno-subnet", subnet);

      if (!opened.res.ok) {
        // The caller's own 4xx from the subnet. Nothing was generated, nothing is charged.
        error = `${subnet} returned ${opened.res.status}`;
        await finish();
        return reply
          .status(opened.res.status)
          .header("content-type", opened.res.headers.get("content-type") ?? "application/json")
          .send(opened.text);
      }

      if (!stream) {
        let parsed: Record<string, unknown>;
        try {
          parsed = JSON.parse(opened.text ?? "") as Record<string, unknown>;
        } catch {
          error = `${subnet} returned a body that is not JSON`;
          await finish();
          return apiError(reply, 502, "upstream_invalid", "The subnet returned an unreadable response.");
        }
        produced = true;
        usage = (parsed.usage as Usage | undefined) ?? null;
        outChars = JSON.stringify(parsed.choices ?? "").length;
        const done = await finish();
        parsed.model = model;
        parsed.terreno = {
          request_id: requestId,
          subnet,
          failed_over: failedOver,
          cost_ngn: koboToDecimal(done.charged),
          usd_ngn: koboToDecimal(rate.koboPerUsd),
        };
        return reply.send(parsed);
      }

      // ---- streaming ----
      reply.hijack();
      reply.raw.writeHead(200, {
        "content-type": "text/event-stream; charset=utf-8",
        "cache-control": "no-cache, no-transform",
        connection: "keep-alive",
        "x-accel-buffering": "no",
        "x-terreno-request-id": requestId,
        "x-terreno-subnet": subnet,
      });
      const decoder = new TextDecoder();
      let buffer = "";
      const write = async (s: string) => {
        if (gone.signal.aborted) return;
        if (!reply.raw.write(s)) await once(reply.raw, "drain").catch(() => {});
      };
      const handleEvent = async (block: string) => {
        let forward = true;
        for (const line of block.split(/\r?\n/)) {
          if (!line.startsWith("data:")) continue;
          const data = line.slice(5).trim();
          if (data === "[DONE]") continue;
          try {
            const chunk = JSON.parse(data) as {
              usage?: Usage | null;
              choices?: { delta?: Record<string, unknown> }[];
            };
            if (chunk.usage) usage = chunk.usage; // keep the latest snapshot, never sum
            const choices = chunk.choices ?? [];
            for (const c of choices) {
              const d = c.delta ?? {};
              for (const k of ["content", "reasoning_content", "reasoning"]) {
                if (typeof d[k] === "string") outChars += (d[k] as string).length;
              }
              if (d.tool_calls) outChars += JSON.stringify(d.tool_calls).length;
            }
            if (choices.length > 0 || chunk.usage) produced = true;
            // We always ask the subnet for usage. Hide the usage-only chunk from callers who did not.
            if (chunk.usage && choices.length === 0 && !clientWantsUsage) forward = false;
          } catch {
            // Not JSON: pass it through untouched.
          }
        }
        if (forward) await write(block + "\n\n");
      };

      try {
        let next = opened.first!;
        const reader = opened.reader!;
        while (!next.done) {
          buffer += decoder.decode(next.value, { stream: true });
          let cut: RegExpExecArray | null;
          while ((cut = /\r?\n\r?\n/.exec(buffer))) {
            const block = buffer.slice(0, cut.index);
            buffer = buffer.slice(cut.index + cut[0].length);
            if (block.trim()) await handleEvent(block);
          }
          if (gone.signal.aborted) {
            await reader.cancel().catch(() => {});
            break;
          }
          next = await reader.read();
        }
        if (buffer.trim()) await handleEvent(buffer);
      } catch (e) {
        error = gone.signal.aborted ? "client disconnected" : `stream interrupted: ${(e as Error).message}`;
      }
      if (gone.signal.aborted && !error) error = "client disconnected";
      await finish();
      if (!reply.raw.writableEnded) reply.raw.end();
      return;
    } catch (e) {
      error = (e as Error).message;
      await finish().catch((err) => req.log.error(err, "settle failed"));
      if (reply.raw.headersSent) {
        if (!reply.raw.writableEnded) reply.raw.end();
        return;
      }
      throw e;
    }
  });

  // ---- POST /v1/search ----
  app.post("/v1/search", async (req, reply) => {
    const key = await authenticateKey(db, req);
    if (!key) return apiError(reply, 401, "invalid_api_key", "Missing or invalid API key.");
    const body = (req.body ?? {}) as { query?: unknown; count?: unknown; summary?: unknown };
    if (typeof body.query !== "string" || !body.query.trim()) {
      return apiError(reply, 400, "invalid_request", "`query` is required.");
    }
    const count = body.count === undefined ? 10 : Number(body.count);
    if (!Number.isInteger(count) || count < 1 || count > 20) {
      return apiError(reply, 400, "invalid_request", "`count` must be an integer from 1 to 20.");
    }
    // Desearch only accepts 10, 15 or 20 results. Ask for the next size up and trim.
    const upstreamCount = Math.max(10, Math.ceil(count / 5) * 5);
    const rate = await currentRate(db);
    if (!rate) return apiError(reply, 503, "rate_unavailable", "No exchange rate has been loaded yet.");

    const holdKobo = Math.max(1, musdToKobo(BigInt(searchListMusd(upstreamCount)), rate));
    const requestId = randomUUID();
    try {
      await placeHold(db, {
        requestId,
        userId: key.userId,
        walletId: key.walletId,
        apiKeyId: key.apiKeyId,
        endpoint: "search",
        model: null,
        holdKobo,
        fxRateId: rate.id,
      });
    } catch (e) {
      if (e instanceof InsufficientBalance) {
        return apiError(reply, 402, "insufficient_balance", `A search costs NGN ${koboToDecimal(holdKobo)}. Top up your wallet.`);
      }
      if (e instanceof SpendLimitReached) {
        return apiError(reply, 403, "spend_limit_reached", "This API key has reached its spend limit.");
      }
      throw e;
    }

    const started = Date.now();
    const base = {
      requestId,
      subnet: "desearch",
      failedOver: false,
      tokensIn: null,
      tokensOut: null,
      usageEstimated: false,
    };
    try {
      const out = await desearchSearch(cfg, body.query, upstreamCount, body.summary === true);
      const charge = out.costMusd === null ? holdKobo : Math.max(1, musdToKobo(BigInt(out.costMusd), rate));
      const charged = await settle(db, { ...base, chargeKobo: charge, latencyMs: Date.now() - started });
      reply.header("x-terreno-request-id", requestId).header("x-terreno-subnet", "desearch");
      return {
        results: out.results.slice(0, count),
        summary: out.summary,
        terreno: {
          request_id: requestId,
          subnet: "desearch",
          cost_ngn: koboToDecimal(charged),
          usd_ngn: koboToDecimal(rate.koboPerUsd),
        },
      };
    } catch (e) {
      await settle(db, { ...base, chargeKobo: 0, latencyMs: Date.now() - started, error: (e as Error).message });
      const status = e instanceof UpstreamError && e.status < 500 && ![401, 402, 403, 429].includes(e.status) ? 400 : 502;
      return apiError(reply, status, "upstream_error", `Search failed: ${(e as Error).message}`);
    }
  });

  // ---- GET /v1/balance ----
  app.get("/v1/balance", async (req, reply) => {
    const key = await authenticateKey(db, req);
    if (!key) return apiError(reply, 401, "invalid_api_key", "Missing or invalid API key.");
    const r = await db.query("SELECT balance_kobo, held_kobo FROM wallets WHERE id = $1", [key.walletId]);
    const w = r.rows[0];
    return {
      currency: "NGN",
      balance: koboToDecimal(w.balance_kobo),
      held: koboToDecimal(w.held_kobo),
      available: koboToDecimal(w.balance_kobo - w.held_kobo),
    };
  });

  // ---- GET /v1/usage ----
  app.get("/v1/usage", async (req, reply) => {
    const key = await authenticateKey(db, req);
    if (!key) return apiError(reply, 401, "invalid_api_key", "Missing or invalid API key.");
    const q = req.query as { limit?: string };
    const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200);
    return { object: "list", data: await listRequests(db, key.userId, limit) };
  });
}

export async function listRequests(db: Db, userId: number, limit: number) {
  const r = await db.query(
    `SELECT r.*, f.kobo_per_usd FROM requests r LEFT JOIN fx_rates f ON f.id = r.fx_rate_id
     WHERE r.user_id = $1 ORDER BY r.created_at DESC LIMIT $2`,
    [userId, limit],
  );
  return r.rows.map((x) => ({
    id: x.id,
    created_at: x.created_at,
    endpoint: x.endpoint,
    model: x.model,
    subnet: x.subnet,
    failed_over: x.failed_over,
    status: x.status,
    tokens_in: x.tokens_in,
    tokens_out: x.tokens_out,
    usage_estimated: x.usage_estimated,
    cost_ngn: x.charge_kobo === null ? null : koboToDecimal(x.charge_kobo),
    usd_ngn: x.kobo_per_usd ? koboToDecimal(x.kobo_per_usd) : null,
    latency_ms: x.latency_ms,
    error: x.error,
  }));
}
