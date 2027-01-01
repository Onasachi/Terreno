"use client";
import { useState } from "react";
import { exampleModel, naira, useCatalog } from "./api";

const num = (s: string) => Math.max(0, Number(s.replace(/,/g, "")) || 0);

/** Estimate a monthly bill in naira from live prices. */
export function Calculator() {
  const { data, error } = useCatalog();
  const [model, setModel] = useState("");
  const [perDay, setPerDay] = useState("1000");
  const [tokIn, setTokIn] = useState("500");
  const [tokOut, setTokOut] = useState("300");

  if (error) return <p className="error">The calculator needs live prices, which are unavailable right now.</p>;
  if (!data) return <p className="muted">Loading prices…</p>;
  const id = model || exampleModel(data.models);
  const m = data.models.find((x) => x.id === id);
  if (!m) return null;
  const perRequest =
    (num(tokIn) * Number(m.pricing.input_per_million_tokens) + num(tokOut) * Number(m.pricing.output_per_million_tokens)) / 1e6;
  const month = perRequest * num(perDay) * 30;

  return (
    <div className="calc">
      <div className="panel">
        <div className="fields">
          <div className="full">
            <label htmlFor="c-model">Model</label>
            <select id="c-model" value={id} onChange={(e) => setModel(e.target.value)}>
              {data.models.map((x) => <option key={x.id} value={x.id}>{x.id}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="c-day">Requests per day</label>
            <input id="c-day" inputMode="numeric" value={perDay} onChange={(e) => setPerDay(e.target.value)} />
          </div>
          <div>
            <label htmlFor="c-in">Tokens in, per request</label>
            <input id="c-in" inputMode="numeric" value={tokIn} onChange={(e) => setTokIn(e.target.value)} />
          </div>
          <div>
            <label htmlFor="c-out">Tokens out, per request</label>
            <input id="c-out" inputMode="numeric" value={tokOut} onChange={(e) => setTokOut(e.target.value)} />
          </div>
        </div>
        <p className="muted small" style={{ margin: "16px 0 0" }}>
          A token is about three-quarters of an English word. This model costs {naira(m.pricing.input_per_million_tokens)} per
          million tokens in and {naira(m.pricing.output_per_million_tokens)} out.
        </p>
      </div>
      <div className="out" aria-live="polite">
        <span className="lbl">Estimated cost per month</span>
        <span className="big">{naira(month)}</span>
        <hr />
        <span className="lbl">Per request</span>
        <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 600 }}>
          {perRequest < 0.01 && perRequest > 0 ? "Less than ₦0.01" : naira(perRequest)}
        </span>
        <span className="lbl" style={{ marginTop: 14 }}>
          An estimate at today&apos;s rate. Each request is rounded up to the next kobo.
        </span>
      </div>
    </div>
  );
}
