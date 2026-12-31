// Money helpers. Kobo integers inside; decimal strings only at the edges.

const DECIMAL = /^(\d+)(?:\.(\d{1,2}))?$/;

/** "29.00" -> 2900. Throws on anything that is not a plain 0-2 decimal amount. */
export function decimalToKobo(s: string): number {
  const m = DECIMAL.exec(String(s).trim());
  if (!m) throw new Error(`not a decimal amount: ${JSON.stringify(s)}`);
  const kobo = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(kobo)) throw new Error("amount too large");
  return kobo;
}

/** 2900 -> "29.00" */
export function koboToDecimal(kobo: number): string {
  const sign = kobo < 0 ? "-" : "";
  const abs = Math.abs(kobo);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export interface Rate {
  id: number;
  koboPerUsd: number;
  marginBps: number;
}

function ceilDiv(a: bigint, b: bigint): bigint {
  return (a + b - 1n) / b;
}

/**
 * naira price = upstream USD cost x USD/NGN rate x (1 + margin), rounded up to a kobo.
 * `musd` is micro-USD (1e-6 USD).
 */
export function musdToKobo(musd: bigint, rate: Rate, withMargin = true): number {
  const margin = withMargin ? BigInt(10000 + rate.marginBps) : 10000n;
  const kobo = ceilDiv(musd * BigInt(rate.koboPerUsd) * margin, 1_000_000n * 10000n);
  return Number(kobo);
}

/** Cost of a token count at per-million-token prices given in micro-USD. */
export function tokenCostKobo(
  tokensIn: number,
  tokensOut: number,
  inputMusdPerMtok: number,
  outputMusdPerMtok: number,
  rate: Rate,
): number {
  // Keep full precision until the single final rounding.
  const scaled =
    BigInt(tokensIn) * BigInt(inputMusdPerMtok) + BigInt(tokensOut) * BigInt(outputMusdPerMtok);
  const margin = BigInt(10000 + rate.marginBps);
  const kobo = ceilDiv(
    scaled * BigInt(rate.koboPerUsd) * margin,
    1_000_000n * 1_000_000n * 10000n,
  );
  return Number(kobo);
}

/** Naira per million tokens, as a decimal string, for the model list. */
export function nairaPerMtok(musdPerMtok: number, rate: Rate): string {
  return koboToDecimal(musdToKobo(BigInt(musdPerMtok), rate));
}
