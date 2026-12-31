import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import {
  authenticateSession,
  createSession,
  hashPassword,
  newApiKey,
  readSessionToken,
  sessionCookie,
  sha256,
  verifyPassword,
  type SessionUser,
} from "../auth.ts";
import type { Config } from "../config.ts";
import type { Db } from "../db.ts";
import { withTx } from "../db.ts";
import { decimalToKobo, koboToDecimal } from "../money.ts";
import { createTopUp, MIN_TOPUP_KOBO } from "../payments/bachs.ts";
import { claimDeposit, ClaimError } from "../payments/stablecoin.ts";
import { currentRate } from "../pricing.ts";
import { listRequests } from "./api.ts";

const fail = (reply: FastifyReply, status: number, message: string) =>
  reply.status(status).send({ error: message });

// A small in-memory brake: 10 sign-in tries per email and address, 30 sign-ups per address, per 10 minutes.
const attempts = new Map<string, { n: number; reset: number }>();
function throttled(key: string, max = 10): boolean {
  const now = Date.now();
  const a = attempts.get(key);
  if (!a || a.reset < now) {
    attempts.set(key, { n: 1, reset: now + 600_000 });
    return false;
  }
  a.n++;
  return a.n > max;
}

export function registerDashRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  const secure = cfg.publicUrl.startsWith("https://");

  const requireUser = async (req: FastifyRequest, reply: FastifyReply): Promise<SessionUser | null> => {
    const user = await authenticateSession(db, req);
    if (!user) await fail(reply, 401, "Sign in first.");
    return user;
  };

  app.post("/dash/signup", async (req, reply) => {
    const b = (req.body ?? {}) as { email?: unknown; password?: unknown };
    const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
    const password = typeof b.password === "string" ? b.password : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail(reply, 400, "Enter a valid email address.");
    if (password.length < 8) return fail(reply, 400, "Use a password of at least 8 characters.");
    if (throttled(`signup:${req.ip}`, 30)) return fail(reply, 429, "Too many attempts. Try again later.");
    const hash = await hashPassword(password);
    const userId = await withTx(db, async (tx) => {
      const u = await tx.query(
        "INSERT INTO users (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id",
        [email, hash],
      );
      if (u.rowCount !== 1) return null;
      await tx.query("INSERT INTO wallets (user_id) VALUES ($1)", [u.rows[0].id]);
      return u.rows[0].id as number;
    });
    if (userId === null) return fail(reply, 409, "An account with that email already exists.");
    reply.header("set-cookie", sessionCookie(await createSession(db, userId), secure));
    return { email };
  });

  app.post("/dash/login", async (req, reply) => {
    const b = (req.body ?? {}) as { email?: unknown; password?: unknown };
    const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
    const password = typeof b.password === "string" ? b.password : "";
    if (throttled(`login:${req.ip}:${email}`)) return fail(reply, 429, "Too many attempts. Try again later.");
    const r = await db.query("SELECT id, password_hash FROM users WHERE email = $1", [email]);
    const row = r.rows[0];
    if (!row || !(await verifyPassword(password, row.password_hash))) {
      return fail(reply, 401, "Wrong email or password.");
    }
    reply.header("set-cookie", sessionCookie(await createSession(db, row.id), secure));
    return { email };
  });

  app.post("/dash/logout", async (req, reply) => {
    const token = readSessionToken(req);
    if (token) await db.query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
    reply.header("set-cookie", sessionCookie("", secure, true));
    return { ok: true };
  });

  app.get("/dash/me", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const w = await db.query("SELECT balance_kobo, held_kobo FROM wallets WHERE id = $1", [user.walletId]);
    const rate = await currentRate(db);
    return {
      email: user.email,
      balance: koboToDecimal(w.rows[0].balance_kobo),
      held: koboToDecimal(w.rows[0].held_kobo),
      available: koboToDecimal(w.rows[0].balance_kobo - w.rows[0].held_kobo),
      rate: rate
        ? { usd_ngn: koboToDecimal(rate.koboPerUsd), margin_percent: rate.marginBps / 100, fetched_at: rate.fetchedAt }
        : null,
      topups: {
        naira: Boolean(cfg.bachs.apiKey),
        stablecoin: Boolean(cfg.stablecoin.rpcUrl && cfg.stablecoin.treasury && cfg.stablecoin.tokens.length),
      },
    };
  });

  // ---- API keys ----
  const keyRow = (k: any) => ({
    id: k.id,
    label: k.label,
    prefix: k.prefix,
    spend_limit: k.spend_limit_kobo === null ? null : koboToDecimal(k.spend_limit_kobo),
    spent: koboToDecimal(k.spent_kobo),
    revoked: k.revoked,
    created_at: k.created_at,
    last_used_at: k.last_used_at,
  });

  const parseLimit = (v: unknown): number | null | undefined => {
    if (v === null || v === "" || v === undefined) return null;
    try {
      return decimalToKobo(String(v));
    } catch {
      return undefined;
    }
  };

  app.get("/dash/keys", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const r = await db.query("SELECT * FROM api_keys WHERE user_id = $1 ORDER BY id DESC", [user.userId]);
    return { data: r.rows.map(keyRow) };
  });

  app.post("/dash/keys", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const b = (req.body ?? {}) as { label?: unknown; spend_limit?: unknown };
    const limit = parseLimit(b.spend_limit);
    if (limit === undefined) return fail(reply, 400, "Spend limit must be a naira amount such as 5000 or 5000.50.");
    const k = newApiKey();
    const r = await db.query(
      "INSERT INTO api_keys (user_id, key_hash, prefix, label, spend_limit_kobo) VALUES ($1, $2, $3, $4, $5) RETURNING *",
      [user.userId, k.hash, k.prefix, String(b.label ?? "").slice(0, 80), limit],
    );
    return { ...keyRow(r.rows[0]), key: k.key }; // the only time the full key is returned
  });

  app.patch("/dash/keys/:id", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const b = (req.body ?? {}) as { label?: unknown; spend_limit?: unknown };
    const limit = parseLimit(b.spend_limit);
    if (limit === undefined) return fail(reply, 400, "Spend limit must be a naira amount such as 5000 or 5000.50.");
    const r = await db.query(
      `UPDATE api_keys SET spend_limit_kobo = $1, label = COALESCE($2, label)
       WHERE id = $3 AND user_id = $4 RETURNING *`,
      [limit, typeof b.label === "string" ? b.label.slice(0, 80) : null, Number((req.params as any).id), user.userId],
    );
    if (r.rowCount !== 1) return fail(reply, 404, "No such key.");
    return keyRow(r.rows[0]);
  });

  app.delete("/dash/keys/:id", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const r = await db.query("UPDATE api_keys SET revoked = TRUE WHERE id = $1 AND user_id = $2", [
      Number((req.params as any).id),
      user.userId,
    ]);
    if (r.rowCount !== 1) return fail(reply, 404, "No such key.");
    return { ok: true };
  });

  // ---- Top-ups ----
  app.post("/dash/topups", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    if (!cfg.bachs.apiKey) return fail(reply, 503, "Bank-transfer top-ups are not switched on yet.");
    let kobo: number;
    try {
      kobo = decimalToKobo(String((req.body as any)?.amount ?? ""));
    } catch {
      return fail(reply, 400, "Enter an amount in naira, such as 2000.");
    }
    if (kobo < MIN_TOPUP_KOBO) return fail(reply, 400, "The minimum top-up is NGN 100.");
    if (kobo > 5_000_000_00) return fail(reply, 400, "The maximum top-up is NGN 5,000,000.");
    try {
      const t = await createTopUp(db, cfg, user, kobo);
      return { id: t.id, checkout_url: t.checkoutUrl };
    } catch (e) {
      req.log.error(e, "top-up failed");
      return fail(reply, 502, "Could not start the top-up. Nothing was charged; try again.");
    }
  });

  app.get("/dash/topups", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const r = await db.query(
      "SELECT * FROM top_ups WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50",
      [user.userId],
    );
    return {
      data: r.rows.map((t) => ({
        id: t.id,
        method: t.method,
        status: t.status,
        requested: t.requested_kobo === null ? null : koboToDecimal(t.requested_kobo),
        credited: t.credited_kobo === null ? null : koboToDecimal(t.credited_kobo),
        token: t.token_symbol,
        checkout_url: t.status === "pending" ? t.checkout_url : null,
        created_at: t.created_at,
      })),
    };
  });

  // ---- Stablecoin deposits ----
  app.get("/dash/deposit", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const r = await db.query("SELECT address FROM deposit_addresses WHERE user_id = $1 ORDER BY created_at", [
      user.userId,
    ]);
    return {
      treasury: cfg.stablecoin.treasury || null,
      tokens: cfg.stablecoin.tokens.map((t) => ({ symbol: t.symbol, address: t.address, peg: t.peg })),
      confirmations: cfg.stablecoin.confirmations,
      addresses: r.rows.map((x) => x.address),
    };
  });

  app.post("/dash/deposit/address", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const address = String((req.body as any)?.address ?? "").toLowerCase();
    if (!/^0x[0-9a-f]{40}$/.test(address)) return fail(reply, 400, "Enter a wallet address (0x followed by 40 hex characters).");
    const r = await db.query(
      "INSERT INTO deposit_addresses (address, user_id) VALUES ($1, $2) ON CONFLICT (address) DO NOTHING",
      [address, user.userId],
    );
    if (r.rowCount !== 1) {
      const own = await db.query("SELECT 1 FROM deposit_addresses WHERE address = $1 AND user_id = $2", [address, user.userId]);
      if (own.rowCount !== 1) return fail(reply, 409, "That address is linked to another account.");
    }
    return { ok: true };
  });

  app.post("/dash/deposit/claim", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    try {
      const out = await claimDeposit(db, cfg, user, String((req.body as any)?.tx_hash ?? ""));
      return { credited: koboToDecimal(out.creditedKobo), transfers: out.transfers };
    } catch (e) {
      if (e instanceof ClaimError) return fail(reply, 400, e.message);
      req.log.error(e, "deposit claim failed");
      return fail(reply, 502, "Could not check that transaction. Try again.");
    }
  });

  // ---- Usage ----
  app.get("/dash/usage", async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const bySubnet = await db.query(
      `SELECT COALESCE(subnet, 'none') AS subnet, count(*)::int AS requests,
              COALESCE(sum(charge_kobo), 0)::bigint AS kobo,
              COALESCE(sum(tokens_in), 0)::bigint AS tokens_in,
              COALESCE(sum(tokens_out), 0)::bigint AS tokens_out,
              count(*) FILTER (WHERE failed_over)::int AS failovers,
              COALESCE(round(avg(latency_ms)), 0)::int AS avg_latency_ms
       FROM requests WHERE user_id = $1 AND created_at > now() - interval '30 days' AND status <> 'held'
       GROUP BY 1 ORDER BY kobo DESC`,
      [user.userId],
    );
    return {
      by_subnet: bySubnet.rows.map((s) => ({
        subnet: s.subnet,
        requests: s.requests,
        cost_ngn: koboToDecimal(s.kobo),
        tokens_in: s.tokens_in,
        tokens_out: s.tokens_out,
        failovers: s.failovers,
        avg_latency_ms: s.avg_latency_ms,
      })),
      requests: await listRequests(db, user.userId, 50),
    };
  });
}
