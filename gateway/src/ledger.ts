import { randomUUID } from "node:crypto";
import type { Db, Tx } from "./db.ts";
import { withTx } from "./db.ts";

// System accounts. Their entries mirror wallet entries so every txn sums to zero.
export const ACCOUNT_BACHS = "clearing:bachs";
export const ACCOUNT_STABLECOIN = "clearing:stablecoin";
export const ACCOUNT_REVENUE = "revenue:usage";

export class InsufficientBalance extends Error {
  constructor() {
    super("insufficient balance");
  }
}
export class SpendLimitReached extends Error {
  constructor() {
    super("API key spend limit reached");
  }
}

/** Credit a wallet from a clearing account. Must run inside the caller's transaction. */
export async function creditWallet(
  tx: Tx,
  walletId: number,
  amountKobo: number,
  fromAccount: string,
  kind: string,
  ref: string,
): Promise<void> {
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) throw new Error("bad credit amount");
  const txn = randomUUID();
  await tx.query(
    `INSERT INTO ledger_entries (txn_id, wallet_id, account, amount_kobo, kind, ref)
     VALUES ($1, $2, NULL, $3, $4, $5), ($1, NULL, $6, -$3::bigint, $4, $5)`,
    [txn, walletId, amountKobo, kind, ref, fromAccount],
  );
  await tx.query("UPDATE wallets SET balance_kobo = balance_kobo + $1 WHERE id = $2", [
    amountKobo,
    walletId,
  ]);
}

export interface HoldInput {
  requestId: string;
  userId: number;
  walletId: number;
  apiKeyId: number;
  endpoint: string;
  model: string | null;
  holdKobo: number;
  fxRateId: number;
}

/**
 * Reserve the worst-case cost of a request. Both guards are single conditional
 * UPDATEs, so concurrent requests cannot reserve the same naira twice.
 */
export async function placeHold(db: Db, h: HoldInput): Promise<void> {
  await withTx(db, async (tx) => {
    const key = await tx.query(
      `UPDATE api_keys SET reserved_kobo = reserved_kobo + $1, last_used_at = now()
       WHERE id = $2 AND (spend_limit_kobo IS NULL
                          OR spent_kobo + reserved_kobo + $1 <= spend_limit_kobo)`,
      [h.holdKobo, h.apiKeyId],
    );
    if (key.rowCount !== 1) throw new SpendLimitReached();
    const w = await tx.query(
      `UPDATE wallets SET held_kobo = held_kobo + $1
       WHERE id = $2 AND balance_kobo - held_kobo >= $1`,
      [h.holdKobo, h.walletId],
    );
    if (w.rowCount !== 1) throw new InsufficientBalance();
    await tx.query(
      `INSERT INTO requests (id, user_id, wallet_id, api_key_id, endpoint, model, hold_kobo, fx_rate_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [h.requestId, h.userId, h.walletId, h.apiKeyId, h.endpoint, h.model, h.holdKobo, h.fxRateId],
    );
  });
}

export interface SettleInput {
  requestId: string;
  chargeKobo: number;
  subnet: string | null;
  failedOver: boolean;
  tokensIn: number | null;
  tokensOut: number | null;
  usageEstimated: boolean;
  latencyMs: number;
  error?: string | null;
}

/**
 * Release the hold and write the charge. Idempotent: a request that is no
 * longer 'held' is left alone. The charge never exceeds the hold, so a wallet
 * cannot go negative.
 */
export async function settle(db: Db, s: SettleInput): Promise<number> {
  return withTx(db, async (tx) => {
    const r = await tx.query(
      "SELECT wallet_id, api_key_id, hold_kobo FROM requests WHERE id = $1 AND status = 'held' FOR UPDATE",
      [s.requestId],
    );
    const row = r.rows[0];
    if (!row) return 0;
    const hold: number = row.hold_kobo;
    const charge = Math.max(0, Math.min(Math.trunc(s.chargeKobo), hold));
    // Same lock order as placeHold (key row, then wallet row), so the two cannot deadlock.
    await tx.query(
      "UPDATE api_keys SET reserved_kobo = reserved_kobo - $1, spent_kobo = spent_kobo + $2 WHERE id = $3",
      [hold, charge, row.api_key_id],
    );
    await tx.query(
      "UPDATE wallets SET held_kobo = held_kobo - $1, balance_kobo = balance_kobo - $2 WHERE id = $3",
      [hold, charge, row.wallet_id],
    );
    if (charge > 0) {
      await tx.query(
        `INSERT INTO ledger_entries (txn_id, wallet_id, account, amount_kobo, kind, ref)
         VALUES ($1, $2, NULL, -$3::bigint, 'usage', $4), ($1, NULL, $5, $3, 'usage', $4)`,
        [randomUUID(), row.wallet_id, charge, s.requestId, ACCOUNT_REVENUE],
      );
    }
    await tx.query(
      `UPDATE requests SET status = $2, charge_kobo = $3, subnet = $4, failed_over = $5,
         tokens_in = $6, tokens_out = $7, usage_estimated = $8, latency_ms = $9, error = $10,
         settled_at = now()
       WHERE id = $1`,
      [
        s.requestId,
        s.error && charge === 0 ? "failed" : "settled",
        charge,
        s.subnet,
        s.failedOver,
        s.tokensIn,
        s.tokensOut,
        s.usageEstimated,
        s.latencyMs,
        s.error ?? null,
      ],
    );
    return charge;
  });
}

/** Release holds left behind by a crash mid-request. Charges nothing. */
export async function releaseStaleHolds(db: Db, olderThanMinutes = 15): Promise<number> {
  const stale = await db.query(
    "SELECT id FROM requests WHERE status = 'held' AND created_at < now() - make_interval(mins => $1)",
    [olderThanMinutes],
  );
  for (const row of stale.rows) {
    await settle(db, {
      requestId: row.id,
      chargeKobo: 0,
      subnet: null,
      failedOver: false,
      tokensIn: null,
      tokensOut: null,
      usageEstimated: false,
      latencyMs: 0,
      error: "hold released after gateway restart",
    });
  }
  return stale.rowCount ?? 0;
}

export interface Drift {
  unbalancedTxns: number;
  walletsOffLedger: number;
  ledgerTotal: number;
}

/** The ledger's own audit: every txn sums to zero and every balance equals its entries. */
export async function auditLedger(db: Db): Promise<Drift> {
  const a = await db.query(
    "SELECT count(*)::int AS n FROM (SELECT txn_id FROM ledger_entries GROUP BY txn_id HAVING sum(amount_kobo) <> 0) t",
  );
  const b = await db.query(
    `SELECT count(*)::int AS n FROM wallets w
     WHERE w.balance_kobo <> COALESCE((SELECT sum(amount_kobo) FROM ledger_entries e WHERE e.wallet_id = w.id), 0)`,
  );
  const c = await db.query("SELECT COALESCE(sum(amount_kobo), 0)::bigint AS n FROM ledger_entries");
  return {
    unbalancedTxns: a.rows[0].n,
    walletsOffLedger: b.rows[0].n,
    ledgerTotal: c.rows[0].n,
  };
}
