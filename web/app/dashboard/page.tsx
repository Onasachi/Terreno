"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Code, CopyButton } from "@/components/Copy";
import { dash, exampleModel, naira, useCatalog } from "@/components/api";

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

  // After a bank transfer, watch the newest top-up until it is credited, instead of asking for a refresh.
  const [waiting, setWaiting] = useState<"no" | "yes" | "slow">("no");
  const [credited, setCredited] = useState("");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("topup") !== "done") return;
    window.history.replaceState(null, "", "/dashboard");
    setWaiting("yes");
    let tries = 0;
    let timer: ReturnType<typeof setTimeout>;
    const check = async () => {
      tries += 1;
      try {
        const newest = (await dash<{ data: TopUp[] }>("/topups")).data.find((t) => t.method === "bachs");
        if (newest && newest.status !== "pending") {
          setWaiting("no");
          if (newest.status === "succeeded") setCredited(newest.credited ?? "");
          void load();
          return;
        }
      } catch {
        /* keep trying */
      }
      if (tries >= 45) {
        setWaiting("slow");
        void load();
        return;
      }
      timer = setTimeout(check, 4000);
    };
    void check();
    return () => clearTimeout(timer);
  }, [load]);

  if (loadError) {
    return (
      <div className="panel" role="alert">
        <h3>Your dashboard could not load</h3>
        <p className="muted">{loadError}</p>
        <button className="btn small" onClick={() => void load()}>Try again</button>
      </div>
    );
  }
  if (!me) return <p className="muted"><span className="spinner" /> Loading your dashboard…</p>;

  const totalCost = usage.by_subnet.reduce((n, s) => n + Number(s.cost_ngn), 0) || 1;
  const liveKeys = keys.filter((k) => !k.revoked);
  const funded = Number(me.balance) > 0 || topups.some((t) => t.status === "succeeded");
  const steps = [
    { done: funded, text: "Top up your wallet", href: "#wallet" },
    { done: liveKeys.length > 0, text: "Create an API key", href: "#keys" },
    { done: usage.requests.length > 0, text: "Make your first request", href: "/docs#request" },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  const low = funded && Number(me.available) < 50;

  return (
    <div>
      <div className="pagehead">
        <div>
          <h1>Dashboard</h1>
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

      <nav className="subnav" aria-label="Dashboard sections">
        <a href="#wallet">Wallet</a>
        <a href="#keys">API keys</a>
        <a href="#agents">AI agents</a>
        <a href="#usage">Usage</a>
        <a href="#requests">Requests</a>
        <a href="#topups">Top-ups</a>
      </nav>

      <div className="grid" style={{ gap: 20 }}>
        {waiting === "yes" && (
          <p className="notice" role="status" style={{ margin: 0 }}>
            <span className="spinner" /> Waiting for the bank to confirm your transfer. Your balance will update here, usually within a minute.
          </p>
        )}
        {waiting === "slow" && (
          <p className="notice warn" role="status" style={{ margin: 0 }}>
            The bank has not confirmed your transfer yet. It will be credited as soon as it does, and will show under <a href="#topups">Top-ups</a>.
          </p>
        )}
        {credited && (
          <p className="notice" role="status" style={{ margin: 0 }}>
            <b>{naira(credited)} added to your wallet.</b> Thank you.
          </p>
        )}
        {low && waiting === "no" && (
          <p className="notice warn" role="status" style={{ margin: 0 }}>
            Your balance is low. Requests are refused once it cannot cover their highest possible cost. <a href="#wallet">Top up</a>
          </p>
        )}

        {doneCount < steps.length && (
          <section className="panel">
            <div className="row between">
              <h3 style={{ margin: 0 }}>Get started</h3>
              <span className="muted small">{doneCount} of {steps.length} done</span>
            </div>
            <div className="progress"><div style={{ width: `${(doneCount / steps.length) * 100}%` }} /></div>
            <ol className="checklist">
              {steps.map((s) => (
                <li key={s.text} className={s.done ? "done" : ""}>
                  <span className="dot" aria-hidden="true">{s.done ? "✓" : ""}</span>
                  <span className="t">{s.done ? s.text : <a href={s.href}>{s.text}</a>}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        <div className="grid two" id="wallet">
          <section className="panel">
            <h3>Balance</h3>
            <div className="stat">{naira(me.available)}</div>
            {me.held !== "0.00" && <p className="muted small" style={{ margin: "8px 0 0" }}>{naira(me.held)} more is reserved by requests in progress.</p>}
            {me.rate && (
              <p className="muted small" style={{ margin: "14px 0 0" }}>
                ₦{Number(me.rate.usd_ngn).toLocaleString("en-NG")} per US dollar, refreshed {when(me.rate.fetched_at)}.
              </p>
            )}
          </section>
          <TopUpPanel me={me} deposit={deposit} onChange={load} />
        </div>

        <KeysPanel keys={keys} onChange={load} />
        <AgentPanel />

        <section className="panel" id="usage">
          <h3>Usage by subnet, last 30 days</h3>
          {usage.by_subnet.length === 0 ? (
            <p className="empty">No requests yet. The <Link href="/docs#request">quickstart</Link> shows a first call.</p>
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
                      <td><div className="bar" style={{ width: `${(Number(s.cost_ngn) / totalCost) * 100}%` }} /></td>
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

        <section className="panel" id="requests">
          <div className="row between" style={{ marginBottom: 12 }}>
            <h3 style={{ margin: 0 }}>Recent requests</h3>
            <button type="button" className="btn ghost small" onClick={() => void load()}>Refresh</button>
          </div>
          {usage.requests.length === 0 ? (
            <p className="empty">Nothing yet. Requests appear here as soon as you make one.</p>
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
                      <td>{r.model ? <code>{r.model}</code> : "—"}</td>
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

        <section className="panel" id="topups">
          <h3>Top-ups</h3>
          {topups.length === 0 ? (
            <p className="empty">No top-ups yet.</p>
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
                      <td>{t.status === "pending" && t.checkout_url && <a href={t.checkout_url}>Finish paying</a>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** How to connect an AI agent over MCP. */
function AgentPanel() {
  const [origin, setOrigin] = useState("https://terreno.world");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}/mcp`;
  return (
    <section className="panel" id="agents">
      <h3>Connect an AI agent</h3>
      <p className="muted small">
        Terreno is also an MCP server. Add this address to Claude or any MCP client and your agent can chat, search and
        check its balance from this wallet.
      </p>
      <div className="row" style={{ gap: 8 }}>
        <code className="keybox" style={{ flex: "1 1 260px", padding: "9px 12px" }}>{url}</code>
        <CopyButton text={url} label="Copy address" className="light" />
      </div>
      <p className="muted small" style={{ margin: "12px 0 0" }}>
        Sign in with an API key, sent as <code>Authorization: Bearer</code>. Create a separate key for the agent and give it
        a spend limit. <Link href="/docs#mcp">Step-by-step guide</Link>
      </p>
    </section>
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
          <div style={{ flex: "1 1 100%" }}>
            <div className="chips" role="group" aria-label="Quick amounts">
              {["1000", "2000", "5000", "10000"].map((v) => (
                <button type="button" key={v} className={`chip ${amount === v ? "on" : ""}`} aria-pressed={amount === v} onClick={() => setAmount(v)}>
                  ₦{Number(v).toLocaleString("en-NG")}
                </button>
              ))}
            </div>
          </div>
          <div style={{ flex: "1 1 140px" }}>
            <label htmlFor="amount">Amount in naira (from ₦100)</label>
            <input id="amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} required />
          </div>
          <button className="btn" disabled={busy}>{busy ? "Opening…" : "Pay by bank transfer"}</button>
        </form>
      ) : (
        <p className="muted small">Bank-transfer top-ups are not switched on for this deployment yet.</p>
      )}
      {me.topups.naira && <p className="muted small" style={{ margin: "12px 0 0" }}>You are credited the full amount you transfer. The next screen shows the account to pay.</p>}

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
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<{ id: number; value: string } | null>(null);
  const [revoking, setRevoking] = useState<number | null>(null);
  const { data } = useCatalog();
  const [origin, setOrigin] = useState("https://terreno.world");
  useEffect(() => setOrigin(window.location.origin), []);

  async function run(fn: () => Promise<unknown>) {
    setError("");
    try {
      await fn();
      onChange();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    await run(async () => {
      const k = await dash<{ key: string }>("/keys", "POST", { label, spend_limit: limit || null });
      setFresh(k.key);
      setLabel("");
      setLimit("");
    });
  }

  const live = keys.filter((k) => !k.revoked);
  return (
    <section className="panel" id="keys">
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
      {error && <p className="error small" role="alert" style={{ margin: "10px 0 0" }}>{error}</p>}
      {fresh && (
        <div style={{ marginTop: 18 }} role="status">
          <p className="small" style={{ marginBottom: 8 }}><b>Copy your key now.</b> It will not be shown again.</p>
          <div className="row" style={{ gap: 8 }}>
            <div className="keybox" style={{ flex: "1 1 260px" }}>{fresh}</div>
            <CopyButton text={fresh} label="Copy key" className="light" />
          </div>
          <p className="small muted" style={{ margin: "16px 0 8px" }}>Try it. This request costs about one kobo:</p>
          <Code title="Terminal">{`curl ${origin}/v1/chat/completions \\
  -H "Authorization: Bearer ${fresh}" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "${data ? exampleModel(data.models) : "MODEL_ID"}", "max_tokens": 40,
       "messages": [{"role": "user", "content": "Say hello from Terreno"}]}'`}</Code>
          <button type="button" className="btn ghost small" onClick={() => setFresh("")}>I have saved it</button>
        </div>
      )}
      {live.length === 0 && !fresh ? (
        <p className="empty" style={{ paddingBottom: 6 }}>No keys yet. Create one above to make requests.</p>
      ) : live.length > 0 && (
        <div className="tablewrap" style={{ marginTop: 16 }}>
          <table>
            <thead><tr><th>Name</th><th>Key</th><th className="num">Spent</th><th className="num">Limit</th><th>Last used</th><th /></tr></thead>
            <tbody>
              {live.map((k) => (
                <tr key={k.id}>
                  <td>{k.label || "—"}</td>
                  <td><code>{k.prefix}…</code></td>
                  <td className="num">{naira(k.spent)}</td>
                  <td className="num">
                    {editing?.id === k.id ? (
                      <form
                        className="inline-edit" style={{ justifyContent: "flex-end" }}
                        onSubmit={(e) => {
                          e.preventDefault();
                          const v = editing.value.trim();
                          setEditing(null);
                          void run(() => dash(`/keys/${k.id}`, "PATCH", { spend_limit: v || null }));
                        }}
                      >
                        <input autoFocus inputMode="decimal" placeholder="No limit" aria-label={`Spend limit for ${k.label || k.prefix}`} value={editing.value} onChange={(e) => setEditing({ id: k.id, value: e.target.value })} />
                        <button className="btn small">Save</button>
                        <button type="button" className="btn small ghost" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : k.spend_limit ? naira(k.spend_limit) : "None"}
                  </td>
                  <td>{k.last_used_at ? when(k.last_used_at) : "Never"}</td>
                  <td>
                    {revoking === k.id ? (
                      <div className="inline-edit">
                        <span className="small">Stop this key at once?</span>
                        <button type="button" className="btn small danger" onClick={() => { setRevoking(null); void run(() => dash(`/keys/${k.id}`, "DELETE")); }}>Yes, revoke</button>
                        <button type="button" className="btn small ghost" onClick={() => setRevoking(null)}>Keep</button>
                      </div>
                    ) : (
                      <div className="inline-edit">
                        <button type="button" className="btn small ghost" onClick={() => setEditing({ id: k.id, value: k.spend_limit ?? "" })}>Set limit</button>
                        <button type="button" className="btn small danger" onClick={() => setRevoking(k.id)}>Revoke</button>
                      </div>
                    )}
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
