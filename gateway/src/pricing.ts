import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import type { Rate } from "./money.ts";

export interface Price {
  model: string;
  subnet: string;
  inputMusdPerMtok: number;
  outputMusdPerMtok: number;
  contextLength: number | null;
}

/** The newest rate row. Requests store its id, so the rate is frozen per request. */
export async function currentRate(db: Db): Promise<(Rate & { fetchedAt: Date; source: string }) | null> {
  const r = await db.query(
    "SELECT id, kobo_per_usd, margin_bps, source, fetched_at FROM fx_rates ORDER BY id DESC LIMIT 1",
  );
  const row = r.rows[0];
  if (!row) return null;
  return {
    id: row.id,
    koboPerUsd: row.kobo_per_usd,
    marginBps: row.margin_bps,
    source: row.source,
    fetchedAt: row.fetched_at,
  };
}

export async function getPrice(db: Db, model: string): Promise<Price | null> {
  const r = await db.query("SELECT * FROM prices WHERE model = $1 AND active", [model]);
  const row = r.rows[0];
  if (!row) return null;
  return {
    model: row.model,
    subnet: row.subnet,
    inputMusdPerMtok: row.input_musd_per_mtok,
    outputMusdPerMtok: row.output_musd_per_mtok,
    contextLength: row.context_length,
  };
}

/** Fetch USD/NGN and append a rate row. Falls back to FX_RATE_FALLBACK only when no rate exists yet. */
export async function refreshRate(db: Db, cfg: Config): Promise<void> {
  let ngnPerUsd: number | null = null;
  let source = cfg.fxRateUrl;
  try {
    const res = await fetch(cfg.fxRateUrl, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`rate source returned ${res.status}`);
    const body = (await res.json()) as { rates?: Record<string, number> };
    const v = body.rates?.NGN;
    if (typeof v !== "number" || !(v > 0)) throw new Error("rate source has no NGN rate");
    ngnPerUsd = v;
  } catch (e) {
    if ((await currentRate(db)) !== null) throw e; // keep the last good rate
    if (cfg.fxRateFallback === null) throw e;
    ngnPerUsd = cfg.fxRateFallback;
    source = "FX_RATE_FALLBACK";
  }
  await db.query("INSERT INTO fx_rates (kobo_per_usd, margin_bps, source) VALUES ($1, $2, $3)", [
    Math.round(ngnPerUsd * 100),
    cfg.marginBps,
    source,
  ]);
}

interface ChutesModel {
  id: string;
  context_length?: number;
  price?: { input?: { usd?: number }; output?: { usd?: number } };
}

/** Copy Chutes' USD prices (per million tokens) into the price table. */
export async function syncChutesPrices(db: Db, cfg: Config): Promise<number> {
  const headers: Record<string, string> = {};
  if (cfg.chutes.apiKey) headers.authorization = `Bearer ${cfg.chutes.apiKey}`;
  const res = await fetch(`${cfg.chutes.baseUrl}/models`, {
    headers,
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Chutes /models returned ${res.status}`);
  const body = (await res.json()) as { data?: ChutesModel[] };
  const allow = new Set(cfg.chutes.modelAllowlist);
  const seen: string[] = [];
  for (const m of body.data ?? []) {
    const input = m.price?.input?.usd;
    const output = m.price?.output?.usd;
    if (typeof input !== "number" || typeof output !== "number") continue; // unpriced: cannot bill it
    if (allow.size > 0 && !allow.has(m.id)) continue;
    await db.query(
      `INSERT INTO prices (model, subnet, input_musd_per_mtok, output_musd_per_mtok, context_length)
       VALUES ($1, 'chutes', $2, $3, $4)
       ON CONFLICT (model) DO UPDATE SET input_musd_per_mtok = $2, output_musd_per_mtok = $3,
         context_length = $4, active = TRUE, effective_at = now()`,
      [m.id, Math.round(input * 1e6), Math.round(output * 1e6), m.context_length ?? null],
    );
    seen.push(m.id);
  }
  if (seen.length > 0) {
    await db.query("UPDATE prices SET active = FALSE WHERE subnet = 'chutes' AND NOT (model = ANY($1))", [
      seen,
    ]);
  }
  return seen.length;
}
