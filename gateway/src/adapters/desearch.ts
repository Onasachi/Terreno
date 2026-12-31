import type { Config } from "../config.ts";

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  published_date: string | null;
}

export interface SearchResponse {
  results: SearchResult[];
  summary: { text: string; citations: { index: number; url: string; title: string }[] } | null;
  /** What Desearch says it charged, in micro-USD, when it reports it. */
  costMusd: number | null;
}

/** Desearch bills POST /search at $0.30 per 1,000 results with at least 10 billed. */
export function searchListMusd(count: number): number {
  return Math.max(count, 10) * 300;
}

export class UpstreamError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Desearch (SN22) web search. Note the Authorization header carries the bare key, no "Bearer". */
export async function desearchSearch(
  cfg: Config,
  query: string,
  count: number,
  summary: boolean,
): Promise<SearchResponse> {
  const res = await fetch(`${cfg.desearch.baseUrl}/search`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: cfg.desearch.apiKey,
      "user-agent": "terreno-gateway/0.1",
    },
    body: JSON.stringify({ query, count, summary }),
    signal: AbortSignal.timeout(cfg.upstreamTimeoutMs),
  });
  if (!res.ok) {
    throw new UpstreamError(res.status, `Desearch returned ${res.status}`);
  }
  const body = (await res.json()) as {
    results?: { url?: string; title?: string; published_date?: string; highlights?: string[] }[];
    summary?: { text?: string; citations?: { index: number; url: string; title: string }[] };
    cost_usd?: number;
  };
  return {
    results: (body.results ?? []).map((r) => ({
      title: r.title ?? "",
      url: r.url ?? "",
      snippet: (r.highlights ?? []).join(" … "),
      published_date: r.published_date ?? null,
    })),
    summary: body.summary?.text
      ? { text: body.summary.text, citations: body.summary.citations ?? [] }
      : null,
    costMusd: typeof body.cost_usd === "number" ? Math.round(body.cost_usd * 1e6) : null,
  };
}
