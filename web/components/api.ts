"use client";
import { useEffect, useState } from "react";

/** Call the dashboard API with the session cookie. Throws the server's message on failure. */
export async function dash<T = any>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(`/dash${path}`, {
    method,
    credentials: "same-origin",
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? `Request failed (${res.status})`) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export const naira = (s: string | number | null | undefined) =>
  s == null ? "—" : `₦${Number(s).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export interface Model {
  id: string;
  owned_by: string;
  context_length: number | null;
  pricing: { input_per_million_tokens: string; output_per_million_tokens: string };
}
export interface RateInfo {
  usd_ngn: string;
  margin_percent: number;
  fetched_at: string;
}
export interface Catalog {
  models: Model[];
  rate: RateInfo | null;
}

let catalog: Promise<Catalog> | null = null;
/** The public model list, fetched once per page load and shared by every component that needs it. */
export function useCatalog(): { data: Catalog | null; error: string } {
  const [data, setData] = useState<Catalog | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    catalog ??= fetch("/v1/models").then(async (r) => {
      const body = await r.json();
      if (!r.ok) throw new Error(body.error?.message ?? "Could not load prices");
      return { models: body.data as Model[], rate: body.rate as RateInfo | null };
    });
    catalog.then(setData).catch((e: Error) => {
      catalog = null;
      setError(e.message);
    });
  }, []);
  return { data, error };
}

/** A sensible model to show in examples: small, cheap and widely known. */
export const exampleModel = (models: Model[]) =>
  (models.find((m) => m.id.includes("Mistral-Nemo")) ?? models[0])?.id ?? "MODEL_ID";
