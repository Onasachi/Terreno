import type { Config } from "../config.ts";
import type { Db } from "../db.ts";
import { withTx } from "../db.ts";
import { ACCOUNT_STABLECOIN, creditWallet } from "../ledger.ts";
import { currentRate } from "../pricing.ts";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";

async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`RPC returned ${res.status}`);
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`RPC error: ${body.error.message}`);
  return body.result as T;
}

interface Receipt {
  status: string;
  blockNumber: string;
  logs: { address: string; topics: string[]; data: string; logIndex: string }[];
}

const topicToAddress = (t: string) => `0x${t.slice(-40)}`.toLowerCase();

export class ClaimError extends Error {}

/**
 * Credit a stablecoin deposit the user points us at. A transfer counts when it
 * is a configured token, sent to the treasury, from an address this user has
 * linked, in a successful transaction with enough confirmations. Each transfer
 * log can be credited once, enforced by the unique chain_ref.
 */
export async function claimDeposit(
  db: Db,
  cfg: Config,
  user: { userId: number; walletId: number },
  txHash: string,
): Promise<{ creditedKobo: number; transfers: number }> {
  const sc = cfg.stablecoin;
  if (!sc.rpcUrl || !sc.treasury || sc.tokens.length === 0) {
    throw new ClaimError("Stablecoin deposits are not configured.");
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) throw new ClaimError("That is not a transaction hash.");
  const hash = txHash.toLowerCase();

  const receipt = await rpc<Receipt | null>(sc.rpcUrl, "eth_getTransactionReceipt", [hash]);
  if (!receipt) throw new ClaimError("Transaction not found yet. Try again once it is mined.");
  if (receipt.status !== "0x1") throw new ClaimError("That transaction failed on-chain.");
  const head = BigInt(await rpc<string>(sc.rpcUrl, "eth_blockNumber", []));
  const confs = head - BigInt(receipt.blockNumber) + 1n;
  if (confs < BigInt(sc.confirmations)) {
    throw new ClaimError(`Waiting for confirmations (${confs} of ${sc.confirmations}).`);
  }

  const linked = await db.query("SELECT address FROM deposit_addresses WHERE user_id = $1", [user.userId]);
  const mine = new Set<string>(linked.rows.map((r) => r.address));
  const rate = await currentRate(db);

  let creditedKobo = 0;
  let transfers = 0;
  for (const log of receipt.logs) {
    const token = sc.tokens.find((t) => t.address === log.address.toLowerCase());
    if (!token || log.topics[0] !== TRANSFER_TOPIC || log.topics.length < 3) continue;
    if (topicToAddress(log.topics[2]!) !== sc.treasury) continue;
    if (!mine.has(topicToAddress(log.topics[1]!))) continue;
    const raw = BigInt(log.data);
    const unit = 10n ** BigInt(token.decimals);
    let kobo: bigint;
    if (token.peg === "ngn") {
      kobo = (raw * 100n) / unit;
    } else {
      if (!rate) throw new ClaimError("No exchange rate has been loaded yet.");
      kobo = (raw * BigInt(rate.koboPerUsd)) / unit; // plain rate, no margin, rounded down
    }
    if (kobo <= 0n) continue;
    const amount = Number(kobo);
    const ref = `${hash}:${Number(BigInt(log.logIndex))}`;
    const fresh = await withTx(db, async (tx) => {
      const ins = await tx.query(
        `INSERT INTO top_ups (user_id, wallet_id, method, status, credited_kobo, chain_ref, token_symbol, fx_rate_id, completed_at)
         VALUES ($1, $2, 'stablecoin', 'succeeded', $3, $4, $5, $6, now())
         ON CONFLICT (chain_ref) DO NOTHING RETURNING id`,
        [user.userId, user.walletId, amount, ref, token.symbol, token.peg === "usd" ? rate!.id : null],
      );
      if (ins.rowCount !== 1) return false;
      await creditWallet(tx, user.walletId, amount, ACCOUNT_STABLECOIN, "top_up", `top_up:${ins.rows[0].id}`);
      return true;
    });
    if (fresh) {
      creditedKobo += amount;
      transfers++;
    }
  }
  if (transfers === 0) {
    throw new ClaimError(
      "No new deposit found in that transaction. It must send a supported token to the treasury from an address you have linked, and can be claimed once.",
    );
  }
  return { creditedKobo, transfers };
}
