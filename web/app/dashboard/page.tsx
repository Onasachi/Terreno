"use client";
import { useCallback, useEffect, useState } from "react";
import { dash, naira } from "@/components/api";

interface Me {
  email: string;
  balance: string;
  held: string;
  available: string;
  rate: { usd_ngn: string; margin_percent: number; fetched_at: string } | null;
  topups: { naira: boolean; stablecoin: boolean };
}
interface Key {
  id: number;
  label: string;
  prefix: string;
  spend_limit: string | null;
  spent: string;
  revoked: boolean;
  last_used_at: string | null;
}
interface SubnetRow {
  subnet: string;
  requests: number;
  cost_ngn: string;
  tokens_in: number;
  tokens_out: number;
  failovers: number;
  avg_latency_ms: number;
}
interface Req {
  id: string;
  created_at: string;
  endpoint: string;
  model: string | null;
  subnet: string | null;
  failed_over: boolean;
  status: string;
  tokens_in: number | null;
  tokens_out: number | null;
  cost_ngn: string | null;
  latency_ms: number | null;
  error: string | null;
}
interface TopUp {
  id: number;
  method: string;
  status: string;
  requested: string | null;
  credited: string | null;
  token: string | null;
  checkout_url: string | null;
  created_at: string;
}
interface Deposit {
  treasury: string | null;
  tokens: { symbol: string; address: string; peg: string }[];
  confirmations: number;
  addresses: string[];
}

const when = (s: string) => new Date(s).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function Dashboard() {
  const [me, setMe] = useState<Me | null>(null);
  const [keys, setKeys] = useState<Key[]>([]);
  const [usage, setUsage] = useState<{ by_subnet: SubnetRow[]; requests: Req[] }>({ by_subnet: [], requests: [] });
  const [topups, setTopups] = useState<TopUp[]>([]);
  const [deposit, setDeposit] = useState<Deposit | null>(null);
  const [loadError, setLoadError] = useState("");

  const load = useCallback(async () => {
    try {
      const m = await dash<Me>("/me");
      setMe(m);
      const [k, u, t] = await Promise.all([dash("/keys"), dash("/usage"), dash("/topups")]);
      setKeys(k.data);
      setUsage(u);
      setTopups(t.data);
      if (m.topups.stablecoin) setDeposit(await dash<Deposit>("/deposit"));
      setLoadError("");
    } catch (e) {
      if ((e as { status?: number }).status === 401) window.location.href = "/login";
      else setLoadError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loadError) return <p className="error">Could not load your dashboard: {loadError}</p>;
  if (!me) return <p className="muted">Loading…</p>;

  const maxCost = Math.max(1, ...usage.by_subnet.map((s) => Number(s.cost_ngn)));
  const returned = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("topup");

  return (
    <div className="grid" style={{ gap: 20 }}>
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <h2 style={{ margin: 0 }}>Dashboard</h2>
          <span className="muted small">{me.email}</span>
        </div>
        <button
          className="btn ghost small"
          onClick={async () => {
            await dash("/logout", "POST");
            window.location.href = "/";
          }}
        >
          Sign out
        </button>
      </div>

      {returned === "done" && (
        <p className="panel small" role="status">
          Thanks. Your balance updates as soon as the bank confirms the transfer, usually within a minute.{" "}
          <a href="/dashboard">Refresh</a>
        </p>
      )}

      <div className="grid two">
        <section className="panel">
          <h3>Balance</h3>
          <div className="stat">{naira(me.available)}</div>
          {me.held !== "0.00" && <p className="muted small">{naira(me.held)} more is reserved by requests in progress.</p>}
          {me.rate && (
            <p className="muted small" style={{ marginBottom: 0 }}>
              Rate: ₦{Number(me.rate.usd_ngn).toLocaleString("en-NG")} per US dollar, refreshed {when(me.rate.fetched_at)}.
            </p>
          )}
        </section>
        <TopUpPanel me={me} deposit={deposit} onChange={load} />
      </div>

      <KeysPanel keys={keys} onChange={load} />

      <section className="panel">
        <h3>Usage by subnet, last 30 days</h3>
        {usage.by_subnet.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No requests yet. The <a href="/docs">quickstart</a> shows a first call.</p>
        ) : (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Subnet</th><th style={{ width: "30%" }}>Share of spend</th><th className="num">Spend</th>
                  <th className="num">Requests</th><th className="num">Failovers</th>
                  <th className="num">Tokens in / out</th><th className="num">Avg latency</th>
                </tr>
              </thead>
              <tbody>
                {usage.by_subnet.map((s) => (
                  <tr key={s.subnet}>
                    <td>{s.subnet}</td>
                    <td><div className="bar" style={{ width: `${(Number(s.cost_ngn) / maxCost) * 100}%` }} /></td>
                    <td className="num">{naira(s.cost_ngn)}</td>
                    <td className="num">{s.requests}</td>
                    <td className="num">{s.failovers}</td>
                    <td className="num">{Number(s.tokens_in).toLocaleString()} / {Number(s.tokens_out).toLocaleString()}</td>
                    <td className="num">{s.avg_latency_ms} ms</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h3>Recent requests</h3>
        {usage.requests.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>Nothing yet.</p>
        ) : (
          <div className="tablewrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th><th>Endpoint</th><th>Model</th><th>Subnet</th><th>Status</th>
                  <th className="num">Tokens in / out</th><th className="num">Cost</th><th className="num">Latency</th>
                </tr>
              </thead>
              <tbody>
                {usage.requests.map((r) => (
                  <tr key={r.id} title={r.error ?? undefined}>
                    <td>{when(r.created_at)}</td>
                    <td>{r.endpoint}</td>
                    <td>{r.model ?? "—"}</td>
                    <td>{r.subnet ?? "—"}{r.failed_over && <> <span className="tag">failover</span></>}</td>
                    <td><span className={`tag ${r.status === "settled" ? "ok" : r.status === "failed" ? "bad" : ""}`}>{r.status === "settled" ? "charged" : r.status === "failed" ? "not charged" : "running"}</span></td>
                    <td className="num">{r.tokens_in ?? "—"} / {r.tokens_out ?? "—"}</td>
                    <td className="num">{naira(r.cost_ngn)}</td>
                    <td className="num">{r.latency_ms == null ? "—" : `${r.latency_ms} ms`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="panel">
        <h3>Top-ups</h3>
        {topups.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No top-ups yet.</p>
        ) : (
          <div className="tablewrap">
            <table>
              <thead><tr><th>Time</th><th>Method</th><th>Status</th><th className="num">Requested</th><th className="num">Credited</th><th /></tr></thead>
              <tbody>
                {topups.map((t) => (
                  <tr key={t.id}>
                    <td>{when(t.created_at)}</td>
                    <td>{t.method === "bachs" ? "Bank transfer" : `Stablecoin${t.token ? ` (${t.token})` : ""}`}</td>
                    <td><span className={`tag ${t.status === "succeeded" ? "ok" : ""}`}>{t.status === "succeeded" ? "credited" : t.status === "pending" ? "awaiting payment" : "expired"}</span></td>
                    <td className="num">{naira(t.requested)}</td>
                    <td className="num">{naira(t.credited)}</td>
                    <td>{t.checkout_url && <a href={t.checkout_url}>Finish paying</a>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function TopUpPanel({ me, deposit, onChange }: { me: Me; deposit: Deposit | null; onChange: () => void }) {
  const [amount, setAmount] = useState("2000");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [address, setAddress] = useState("");
  const [txHash, setTxHash] = useState("");
  const [note, setNote] = useState("");

  async function topUp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const out = await dash<{ checkout_url: string }>("/topups", "POST", { amount });
      window.location.href = out.checkout_url;
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  async function act(fn: () => Promise<string>) {
    setError("");
    setNote("");
    try {
      setNote(await fn());
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <section className="panel">
      <h3>Top up</h3>
      {me.topups.naira ? (
        <form className="row" onSubmit={topUp} style={{ alignItems: "flex-end" }}>
          <div style={{ flex: "1 1 140px" }}>
            <label htmlFor="amount">Amount in naira (from ₦100)</label>
            <input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <button className="btn" disabled={busy}>{busy ? "Opening…" : "Pay by bank transfer"}</button>
        </form>
      ) : (
        <p className="muted small">Bank-transfer top-ups are not switched on for this deployment yet.</p>
      )}
      <p className="muted small" style={{ margin: "10px 0 0" }}>You are credited the full amount you transfer.</p>

      {deposit?.treasury && (
        <details style={{ marginTop: 14 }}>
          <summary className="small">Deposit {deposit.tokens.map((t) => t.symbol).join(" or ")} instead</summary>
          <ol className="small" style={{ paddingLeft: 18 }}>
            <li>
              Link the wallet address you will send from.
              <div className="row" style={{ margin: "6px 0" }}>
                <input style={{ flex: 1 }} placeholder="0x…" value={address} onChange={(e) => setAddress(e.target.value)} aria-label="Your sending address" />
                <button type="button" className="btn small ghost" onClick={() => act(async () => { await dash("/deposit/address", "POST", { address }); setAddress(""); return "Address linked."; })}>Link</button>
              </div>
              {deposit.addresses.length > 0 && <span className="muted">Linked: {deposit.addresses.map((a) => <code key={a}>{a.slice(0, 8)}…{a.slice(-4)} </code>)}</span>}
            </li>
            <li>Send {deposit.tokens.map((t) => t.symbol).join(" or ")} to <code style={{ wordBreak: "break-all" }}>{deposit.treasury}</code>.</li>
            <li>
              Paste the transaction hash after {deposit.confirmations} confirmations.
              <div className="row" style={{ margin: "6px 0" }}>
                <input style={{ flex: 1 }} placeholder="0x… transaction hash" value={txHash} onChange={(e) => setTxHash(e.target.value)} aria-label="Transaction hash" />
                <button type="button" className="btn small ghost" onClick={() => act(async () => { const o = await dash("/deposit/claim", "POST", { tx_hash: txHash }); setTxHash(""); return `Credited ${naira(o.credited)}.`; })}>Claim</button>
              </div>
            </li>
          </ol>
          <p className="muted small">Dollar stablecoins are credited at the current rate with no margin.</p>
        </details>
      )}
      {note && <p className="small" role="status">{note}</p>}
      {error && <p className="error small" role="alert">{error}</p>}
    </section>
  );
}

function KeysPanel({ keys, onChange }: { keys: Key[]; onChange: () => void }) {
  const [label, setLabel] = useState("");
  const [limit, setLimit] = useState("");
  const [fresh, setFresh] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const k = await dash<{ key: string }>("/keys", "POST", { label, spend_limit: limit || null });
      setFresh(k.key);
      setCopied(false);
      setLabel("");
      setLimit("");
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function setKeyLimit(k: Key) {
    const v = window.prompt("Spend limit in naira. Leave empty for no limit.", k.spend_limit ?? "");
    if (v === null) return;
    try {
      await dash(`/keys/${k.id}`, "PATCH", { spend_limit: v.trim() || null });
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function revoke(k: Key) {
    if (!window.confirm(`Revoke the key ${k.prefix}…? Requests using it will stop working at once.`)) return;
    try {
      await dash(`/keys/${k.id}`, "DELETE");
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const live = keys.filter((k) => !k.revoked);
  return (
    <section className="panel">
      <h3>API keys</h3>
      <form className="row" onSubmit={create} style={{ alignItems: "flex-end" }}>
        <div style={{ flex: "2 1 160px" }}>
          <label htmlFor="label">Name</label>
          <input id="label" placeholder="e.g. production" value={label} onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div style={{ flex: "1 1 140px" }}>
          <label htmlFor="limit">Spend limit in naira (optional)</label>
          <input id="limit" inputMode="decimal" placeholder="No limit" value={limit} onChange={(e) => setLimit(e.target.value)} />
        </div>
        <button className="btn">Create key</button>
      </form>
      {error && <p className="error small" role="alert">{error}</p>}
      {fresh && (
        <div style={{ marginTop: 14 }}>
          <p className="small" style={{ marginBottom: 6 }}>Copy your key now. It will not be shown again.</p>
          <div className="keybox">{fresh}</div>
          <button
            type="button" className="btn small ghost" style={{ marginTop: 8 }}
            onClick={async () => { await navigator.clipboard.writeText(fresh); setCopied(true); }}
          >
            {copied ? "Copied" : "Copy key"}
          </button>
        </div>
      )}
      {live.length > 0 && (
        <div className="tablewrap" style={{ marginTop: 14 }}>
          <table>
            <thead><tr><th>Name</th><th>Key</th><th className="num">Spent</th><th className="num">Limit</th><th>Last used</th><th /></tr></thead>
            <tbody>
              {live.map((k) => (
                <tr key={k.id}>
                  <td>{k.label || "—"}</td>
                  <td><code>{k.prefix}…</code></td>
                  <td className="num">{naira(k.spent)}</td>
                  <td className="num">{k.spend_limit ? naira(k.spend_limit) : "None"}</td>
                  <td>{k.last_used_at ? when(k.last_used_at) : "Never"}</td>
                  <td>
                    <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                      <button type="button" className="btn small ghost" onClick={() => setKeyLimit(k)}>Set limit</button>
                      <button type="button" className="btn small danger" onClick={() => revoke(k)}>Revoke</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
