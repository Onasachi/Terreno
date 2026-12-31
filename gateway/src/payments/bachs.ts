import { createHmac, timingSafeEqual } from "node:crypto";
import type { Config } from "../config.ts";
import type { Db, Tx } from "../db.ts";
import { withTx } from "../db.ts";
import { ACCOUNT_BACHS, creditWallet } from "../ledger.ts";
import { decimalToKobo, koboToDecimal } from "../money.ts";

export const MIN_TOPUP_KOBO = 100_00; // Bachs: minimum 100 for NGN

/**
 * Verify a Bachs webhook. The signature is lowercase hex HMAC-SHA256 of
 * "{timestamp}.{raw body}". X-Bachs-Signature-V2 ("t=..,v1=..") may carry
 * several v1 values while a secret is being rotated; any match passes.
 */
export function verifyBachsSignature(
  rawBody: Buffer,
  headers: Record<string, string | string[] | undefined>,
  secret: string,
  nowMs = Date.now(),
  toleranceSec = 300,
): boolean {
  if (!secret) return false;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  let timestamp = one(headers["x-bachs-timestamp"]);
  const candidates: string[] = [];
  const v2 = one(headers["x-bachs-signature-v2"]);
  if (v2) {
    for (const part of v2.split(",")) {
      const [k, v] = part.trim().split("=");
      if (k === "t" && v) timestamp = v;
      if (k === "v1" && v) candidates.push(v);
    }
  }
  const v1 = one(headers["x-bachs-signature"]);
  if (v1) candidates.push(v1);
  if (!timestamp || !/^\d+$/.test(timestamp) || candidates.length === 0) return false;
  if (Math.abs(nowMs / 1000 - Number(timestamp)) > toleranceSec) return false;
  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.`)
    .update(rawBody)
    .digest();
  return candidates.some((c) => {
    if (!/^[0-9a-f]{64}$/i.test(c)) return false;
    return timingSafeEqual(expected, Buffer.from(c, "hex"));
  });
}

async function bachs(cfg: Config, method: string, path: string, body?: unknown, idemKey?: string) {
  const headers: Record<string, string> = {
    authorization: `Bearer ${cfg.bachs.apiKey}`,
    "content-type": "application/json",
  };
  if (idemKey) headers["idempotency-key"] = idemKey;
  const res = await fetch(`${cfg.bachs.baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Bachs ${method} ${path} returned ${res.status}: ${text.slice(0, 300)}`);
  return JSON.parse(text) as Record<string, any>;
}

/** Start a top-up: a pending row first, then a Bachs checkout limited to bank transfer. */
export async function createTopUp(
  db: Db,
  cfg: Config,
  user: { userId: number; walletId: number; email: string },
  amountKobo: number,
): Promise<{ id: number; checkoutUrl: string }> {
  if (!cfg.bachs.apiKey) throw new Error("Naira top-ups are not configured (BACHS_API_KEY is empty).");
  const row = await db.query(
    "INSERT INTO top_ups (user_id, wallet_id, method, requested_kobo) VALUES ($1, $2, 'bachs', $3) RETURNING id",
    [user.userId, user.walletId, amountKobo],
  );
  const id: number = row.rows[0].id;
  const body: Record<string, unknown> = {
    pricing: { currency: "NGN", amount: koboToDecimal(amountKobo) },
    payment_method_types: ["NGN_BANK_TRANSFER"],
    customer: { email: user.email },
    reference: `terreno_topup_${id}`,
    metadata: { top_up_id: String(id) },
  };
  // Bachs refuses localhost and private addresses for redirect URLs.
  if (!/\/\/(localhost|127\.|10\.|192\.168\.)/.test(cfg.publicUrl)) {
    body.success_url = `${cfg.publicUrl}/dashboard?topup=done`;
    body.cancel_url = `${cfg.publicUrl}/dashboard?topup=cancelled`;
  }
  try {
    const session = await bachs(cfg, "POST", "/v1/checkout-sessions", body, `terreno-topup-${id}`);
    await db.query("UPDATE top_ups SET checkout_id = $1, checkout_url = $2 WHERE id = $3", [
      session.checkout_id,
      session.checkout_url,
      id,
    ]);
    return { id, checkoutUrl: session.checkout_url };
  } catch (e) {
    await db.query("UPDATE top_ups SET status = 'expired', completed_at = now() WHERE id = $1", [id]);
    throw e;
  }
}

interface CreditMeta {
  eventId?: string | null;
  chargeId?: string | null;
  sessionId?: string | null;
}

/**
 * Credit the wallet behind a checkout exactly once. The status guard on the
 * row is what makes a second call a no-op, whichever path it comes from
 * (webhook, repeated webhook, or the daily reconciliation).
 */
export async function creditTopUp(
  tx: Tx,
  where: { checkoutId?: string | null; topUpId?: number | null },
  kobo: number,
  meta: CreditMeta,
): Promise<"credited" | "duplicate" | "unmatched"> {
  const r = await tx.query(
    `SELECT id, wallet_id, status FROM top_ups
     WHERE method = 'bachs' AND (checkout_id = $1 OR id = $2) FOR UPDATE`,
    [where.checkoutId ?? null, where.topUpId ?? null],
  );
  const row = r.rows[0];
  if (!row) return "unmatched";
  if (row.status === "succeeded") return "duplicate";
  await tx.query(
    `UPDATE top_ups SET status = 'succeeded', credited_kobo = $2, bachs_event_id = $3,
       charge_id = $4, session_id = $5, completed_at = now() WHERE id = $1`,
    [row.id, kobo, meta.eventId ?? null, meta.chargeId ?? null, meta.sessionId ?? null],
  );
  await creditWallet(tx, row.wallet_id, kobo, ACCOUNT_BACHS, "top_up", `top_up:${row.id}`);
  return "credited";
}

/**
 * How much to credit. Never more than Bachs actually collected: when the fee
 * is reported, settlement + fee is the ceiling.
 */
export function creditAmountKobo(
  policy: "amount" | "settlement",
  f: { amount?: string | null; received?: string | null; settlement?: string | null; fee?: string | null },
): number {
  const settlement = f.settlement ? decimalToKobo(f.settlement) : null;
  if (policy === "settlement" && settlement !== null) return settlement;
  let paid = decimalToKobo(f.received ?? f.amount ?? "0");
  if (settlement !== null && f.fee) paid = Math.min(paid, settlement + decimalToKobo(f.fee));
  return paid;
}

export interface BachsEvent {
  id: string;
  type: string;
  data: Record<string, any>;
}

/** Handle one verified webhook event. Safe to call again with the same event. */
export async function handleBachsEvent(db: Db, cfg: Config, ev: BachsEvent): Promise<string> {
  return withTx(db, async (tx) => {
    const ins = await tx.query(
      "INSERT INTO webhook_events (id, type, outcome, payload) VALUES ($1, $2, 'processing', $3) ON CONFLICT (id) DO NOTHING",
      [ev.id, ev.type, JSON.stringify(ev)],
    );
    if (ins.rowCount !== 1) return "duplicate";

    let outcome = "ignored";
    const d = ev.data ?? {};
    if (ev.type === "collection.succeeded") {
      const status = String(d.status ?? "").toUpperCase();
      if (d.currency === "NGN" && ["SUCCEEDED", "ACCEPTED", "OVERPAID"].includes(status)) {
        const kobo = creditAmountKobo(cfg.bachs.creditPolicy, {
          amount: d.amount,
          received: d.received_amount,
          settlement: d.settlement_amount,
          fee: d.processing_fee,
        });
        const topUpId = Number(d.metadata?.top_up_id);
        outcome =
          kobo > 0
            ? await creditTopUp(
                tx,
                { checkoutId: d.checkout_id, topUpId: Number.isInteger(topUpId) ? topUpId : null },
                kobo,
                {
                  eventId: ev.id,
                  chargeId: d.charge_id,
                  sessionId: d.payment_method_details?.bank_transfer?.session_id,
                },
              )
            : "ignored";
      }
    } else if (ev.type === "checkout.expired" && d.checkout_id) {
      await tx.query(
        "UPDATE top_ups SET status = 'expired', completed_at = now() WHERE checkout_id = $1 AND status = 'pending'",
        [d.checkout_id],
      );
    }
    await tx.query("UPDATE webhook_events SET outcome = $2 WHERE id = $1", [ev.id, outcome]);
    return outcome;
  });
}

/**
 * Daily safety net: Bachs fires no event when a held deposit is released, and
 * a webhook can be lost. Credit any succeeded payment whose checkout is still
 * open on our side.
 */
export async function reconcileBachs(db: Db, cfg: Config): Promise<number> {
  if (!cfg.bachs.apiKey) return 0;
  let credited = 0;
  for (let offset = 0; offset < 500; offset += 100) {
    const page = await bachs(cfg, "GET", `/v1/payments?status_filter=succeeded&limit=100&offset=${offset}`);
    const items: Record<string, any>[] = page.items ?? [];
    for (const p of items) {
      const checkoutId = p.source?.checkout_id;
      if (!checkoutId || p.currency !== "NGN") continue;
      const kobo = creditAmountKobo(cfg.bachs.creditPolicy, {
        amount: p.amount,
        received: p.amount_paid,
        settlement: p.settlement_amount,
        fee: p.fee,
      });
      if (kobo <= 0) continue;
      const outcome = await withTx(db, (tx) => creditTopUp(tx, { checkoutId }, kobo, { chargeId: p.id }));
      if (outcome === "credited") credited++;
    }
    if (!page.pagination?.has_more) break;
  }
  return credited;
}
