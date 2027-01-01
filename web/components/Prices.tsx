"use client";
import { useState } from "react";
import { naira, useCatalog } from "./api";

type Sort = "name" | "input" | "output";

export function Prices() {
  const { data, error } = useCatalog();
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<Sort>("input");

  if (error) return <p className="error">Prices are unavailable right now: {error}</p>;
  if (!data) return <p className="muted">Loading prices…</p>;
  const { models, rate } = data;
  if (models.length === 0) return <p className="muted">No models are listed yet.</p>;
  const shown = models
    .filter((m) => m.id.toLowerCase().includes(filter.toLowerCase()))
    .sort((a, b) =>
      sort === "name"
        ? a.id.localeCompare(b.id)
        : Number(sort === "input" ? a.pricing.input_per_million_tokens : a.pricing.output_per_million_tokens) -
          Number(sort === "input" ? b.pricing.input_per_million_tokens : b.pricing.output_per_million_tokens),
    );
  const head = (key: Sort, text: string) => (
    <button type="button" onClick={() => setSort(key)} aria-pressed={sort === key}>
      {text}{sort === key ? " ↑" : ""}
    </button>
  );

  return (
    <>
      <div className="row between" style={{ marginBottom: 14 }}>
        <div style={{ flex: "1 1 240px", maxWidth: 340 }}>
          <input type="search" placeholder={`Search ${models.length} models`} value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Search models" />
        </div>
        {rate && (
          <p className="muted small" style={{ margin: 0 }}>
            ₦{Number(rate.usd_ngn).toLocaleString("en-NG")} per US dollar, refreshed{" "}
            {new Date(rate.fetched_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}. Includes a{" "}
            {rate.margin_percent}% margin.
          </p>
        )}
      </div>
      <div className="panel tablewrap" style={{ padding: 0, maxHeight: 480, overflowY: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>{head("name", "Model")}</th>
              <th>Subnet</th>
              <th className="num">{head("input", "Input / 1M tokens")}</th>
              <th className="num">{head("output", "Output / 1M tokens")}</th>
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
            {shown.length === 0 && (
              <tr><td colSpan={4} className="empty">No model matches “{filter}”.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ margin: "12px 0 0" }}>
        Web search costs $0.30 per 1,000 results at the same rate and margin, billed in steps of 10, 15 or 20 results.
      </p>
    </>
  );
}
