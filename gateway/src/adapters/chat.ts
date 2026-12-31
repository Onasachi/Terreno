import type { Config } from "../config.ts";

/**
 * One module per subnet behind a common interface. A chat adapter takes an
 * OpenAI-style body and returns the upstream Response untouched.
 */
export interface ChatAdapter {
  /** Name recorded on the request log, e.g. "chutes". */
  name: string;
  /** Upstream model id for a Terreno model id, or null when this subnet cannot serve it. */
  resolveModel(model: string): string | null;
  send(body: Record<string, unknown>, signal: AbortSignal): Promise<Response>;
}

export function openAiCompatAdapter(opts: {
  name: string;
  baseUrl: string;
  apiKey: string;
  resolveModel: (model: string) => string | null;
}): ChatAdapter {
  return {
    name: opts.name,
    resolveModel: opts.resolveModel,
    send(body, signal) {
      return fetch(`${opts.baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${opts.apiKey}`,
          "user-agent": "terreno-gateway/0.1",
        },
        body: JSON.stringify(body),
        signal,
      });
    },
  };
}

/** Chutes (SN64) first, then the configured failover subnet if there is one. */
export function chatAdapters(cfg: Config): ChatAdapter[] {
  const list: ChatAdapter[] = [
    openAiCompatAdapter({
      name: "chutes",
      baseUrl: cfg.chutes.baseUrl,
      apiKey: cfg.chutes.apiKey,
      resolveModel: (m) => m,
    }),
  ];
  if (cfg.failover.baseUrl) {
    list.push(
      openAiCompatAdapter({
        name: cfg.failover.name,
        baseUrl: cfg.failover.baseUrl,
        apiKey: cfg.failover.apiKey,
        resolveModel: (m) => cfg.failover.modelMap[m] ?? null,
      }),
    );
  }
  return list;
}
