// All configuration comes from the environment. Nothing here has a secret default.

function int(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) throw new Error(`${name} must be a number`);
  return n;
}

function json<T>(name: string, fallback: T): T {
  const raw = process.env[name];
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`${name} must be valid JSON`);
  }
}

export interface StablecoinToken {
  symbol: string;
  address: string;
  decimals: number;
  /** "ngn" credits 1:1, "usd" credits at the current USD/NGN rate. */
  peg: "ngn" | "usd";
}

export interface Config {
  port: number;
  databaseUrl: string;
  publicUrl: string;
  marginBps: number;
  fxRateUrl: string;
  /** "feed" reads FX_RATE_URL (mid-market); "busha" reads Busha's price to buy USDT with naira. */
  fxRateSource: "feed" | "busha";
  fxBushaUrl: string;
  fxRateFallback: number | null;
  /** If set, this NGN-per-USD rate is used and the feed is not called. */
  fxRateFixed: number | null;
  /** Added on top of the feed's rate, in basis points, to reach the rate dollars really cost. */
  fxRateSpreadBps: number;
  upstreamTimeoutMs: number;
  defaultMaxTokens: number;
  chutes: { baseUrl: string; apiKey: string; modelAllowlist: string[] };
  failover: {
    name: string;
    baseUrl: string;
    apiKey: string;
    /** Terreno model id -> model id on the failover subnet. */
    modelMap: Record<string, string>;
  };
  desearch: { baseUrl: string; apiKey: string };
  bachs: {
    baseUrl: string;
    apiKey: string;
    webhookSecret: string;
    /** "amount": credit what the user paid and absorb the fee. "settlement": credit what Bachs settles. */
    creditPolicy: "amount" | "settlement";
  };
  stablecoin: {
    rpcUrl: string;
    treasury: string;
    confirmations: number;
    tokens: StablecoinToken[];
  };
  runJobs: boolean;
}

function fxSource(): "feed" | "busha" {
  const v = process.env.FX_RATE_SOURCE || "feed";
  if (v !== "feed" && v !== "busha") throw new Error("FX_RATE_SOURCE must be feed or busha");
  return v;
}

function positiveOrNull(name: string): number | null {
  const raw = process.env[name];
  if (!raw) return null;
  const v = Number(raw);
  if (!(v > 0)) throw new Error(`${name} must be a positive number`);
  return v;
}

function nonNegative(name: string): number {
  const raw = process.env[name];
  if (!raw) return 0;
  const v = Number(raw);
  if (!(v >= 0)) throw new Error(`${name} must be zero or more`);
  return v;
}

export function loadConfig(): Config {
  const fallback = process.env.FX_RATE_FALLBACK;
  return {
    port: int("PORT", 8787),
    databaseUrl:
      process.env.DATABASE_URL ?? "postgres://terreno:terreno@localhost:5544/terreno",
    publicUrl: (process.env.PUBLIC_URL ?? "http://localhost:3100").replace(/\/$/, ""),
    marginBps: int("MARGIN_BPS", 1500),
    fxRateUrl: process.env.FX_RATE_URL ?? "https://open.er-api.com/v6/latest/USD",
    fxRateSource: fxSource(),
    fxBushaUrl: process.env.FX_BUSHA_URL ?? "https://api.busha.co/v1/pairs?type=fiat",
    fxRateFallback: fallback ? Number(fallback) : null,
    fxRateFixed: positiveOrNull("FX_RATE_FIXED"),
    fxRateSpreadBps: nonNegative("FX_RATE_SPREAD_BPS"),
    upstreamTimeoutMs: int("UPSTREAM_TIMEOUT_MS", 20000),
    defaultMaxTokens: int("DEFAULT_MAX_TOKENS", 1024),
    chutes: {
      baseUrl: (process.env.CHUTES_BASE_URL ?? "https://llm.chutes.ai/v1").replace(/\/$/, ""),
      apiKey: process.env.CHUTES_API_KEY ?? "",
      modelAllowlist: json<string[]>("CHUTES_MODELS", []),
    },
    failover: {
      name: process.env.FAILOVER_NAME ?? "failover",
      baseUrl: (process.env.FAILOVER_BASE_URL ?? "").replace(/\/$/, ""),
      apiKey: process.env.FAILOVER_API_KEY ?? "",
      modelMap: json<Record<string, string>>("FAILOVER_MODEL_MAP", {}),
    },
    desearch: {
      baseUrl: (process.env.DESEARCH_BASE_URL ?? "https://api.desearch.ai").replace(/\/$/, ""),
      apiKey: process.env.DESEARCH_API_KEY ?? "",
    },
    bachs: {
      baseUrl: (process.env.BACHS_BASE_URL ?? "https://sandbox-api.bachs.io").replace(/\/$/, ""),
      apiKey: process.env.BACHS_API_KEY ?? "",
      webhookSecret: process.env.BACHS_WEBHOOK_SECRET ?? "",
      creditPolicy: process.env.BACHS_CREDIT_POLICY === "settlement" ? "settlement" : "amount",
    },
    stablecoin: {
      rpcUrl: process.env.STABLECOIN_RPC_URL ?? "",
      treasury: (process.env.STABLECOIN_TREASURY ?? "").toLowerCase(),
      confirmations: int("STABLECOIN_CONFIRMATIONS", 3),
      tokens: json<StablecoinToken[]>("STABLECOIN_TOKENS", []).map((t) => ({
        ...t,
        address: t.address.toLowerCase(),
      })),
    },
    runJobs: process.env.RUN_JOBS !== "0",
  };
}
