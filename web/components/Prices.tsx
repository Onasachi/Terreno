"use client";
import { useEffect, useState } from "react";
import { naira } from "./api";

interface Model {
  id: string;
  owned_by: string;
  pricing: { input_per_million_tokens: string; output_per_million_tokens: string };
}

export function Prices() {
  const [models, setModels] = useState<Model[] | null>(null);
  const [rate, setRate] = useState<{ usd_ngn: string; margin_percent: number; fetched_at: string } | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");

  useEffect(() => {
    fetch("/v1/models")
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error?.message ?? "Could not load prices");
        setModels(body.data);
        setRate(body.rate);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="error">Prices are unavailable right now: {error}</p>;
  if (!models) return <p className="muted">Loading prices…</p>;
  if (models.length === 0) return <p className="muted">No models are listed yet.</p>;
  const shown = models.filter((m) => m.id.toLowerCase().includes(filter.toLowerCase()));

  return (
    <>
      {rate && (
        <p className="muted small">
          {models.length} models. Prices use ₦{Number(rate.usd_ngn).toLocaleString("en-NG")} per US dollar, refreshed{" "}
          {new Date(rate.fetched_at).toLocaleString()}, and include a {rate.margin_percent}% margin.
        </p>
      )}
      <div style={{ maxWidth: 320, marginBottom: 12 }}>
        <input placeholder="Filter models" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter models" />
      </div>
      <div className="panel tablewrap" style={{ padding: 4, maxHeight: 460, overflowY: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Subnet</th>
              <th className="num">Input / 1M tokens</th>
              <th className="num">Output / 1M tokens</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((m) => (
              <tr key={m.id}>
                <td><code>{m.id}</code></td>
                <td>{m.owned_by}</td>
                <td className="num">{naira(m.pricing.input_per_million_tokens)}</td>
                <td className="num">{naira(m.pricing.output_per_million_tokens)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
