"use client";
import Link from "next/link";
import { useState } from "react";
import { Contours } from "./Logo";
import { dash } from "./api";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await dash(signup ? "/signup" : "/login", "POST", { email, password });
      window.location.href = "/dashboard";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <div className="auth">
        <div className="form">
          <h1 style={{ fontSize: "1.9rem" }}>{signup ? "Create your account" : "Welcome back"}</h1>
          <p className="muted" style={{ margin: "8px 0 24px" }}>
            {signup ? "It takes a minute. No card needed." : "Sign in to your dashboard."}
          </p>
          <form className="stack" onSubmit={submit}>
            <div>
              <label htmlFor="email">Email</label>
              <input id="email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div>
              <label htmlFor="password">Password{signup ? " (at least 8 characters)" : ""}</label>
              <div className="pw">
                <input
                  id="password" type={show ? "text" : "password"} required minLength={signup ? 8 : undefined}
                  autoComplete={signup ? "new-password" : "current-password"}
                  value={password} onChange={(e) => setPassword(e.target.value)}
                />
                <button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}</button>
              </div>
            </div>
            {error && <p className="error small" role="alert" style={{ marginBottom: 0 }}>{error}</p>}
            <button className="btn big" style={{ width: "100%" }} disabled={busy}>
              {busy ? "Please wait…" : signup ? "Create account" : "Sign in"}
            </button>
          </form>
          <p className="small muted" style={{ margin: "20px 0 0" }}>
            {signup ? <>Already have an account? <Link href="/login">Sign in</Link></> : <>New here? <Link href="/signup">Create an account</Link></>}
          </p>
        </div>
        <div className="side">
          <Contours />
          <h2>AI, priced in <em>naira</em>.</h2>
          <ul>
            <li>Top up by bank transfer from ₦100</li>
            <li>Works with the OpenAI SDKs</li>
            <li>A naira receipt on every request</li>
            <li>Spend limits on every key</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
