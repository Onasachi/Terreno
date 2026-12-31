import Link from "next/link";
import { Prices } from "@/components/Prices";

export default function Home() {
  return (
    <>
      <section style={{ padding: "28px 0 12px" }}>
        <h1>AI APIs you pay for in naira.</h1>
        <p className="lede">
          Terreno is an OpenAI-compatible API. Top up a naira wallet by bank transfer, create a key, and point
          your existing code at a new base URL. No dollar card needed.
        </p>
        <div className="row" style={{ marginTop: 22 }}>
          <Link className="btn" href="/signup">Create an account</Link>
          <Link className="btn ghost" href="/docs">Read the quickstart</Link>
        </div>
      </section>

      <section className="grid three" style={{ marginTop: 36 }}>
        <div className="panel">
          <h3>Pay by bank transfer</h3>
          <p className="muted small" style={{ margin: 0 }}>
            Top up from ₦100 with a normal transfer, or deposit cNGN or USDC. Your balance, prices and receipts
            are all in naira.
          </p>
        </div>
        <div className="panel">
          <h3>Change one line</h3>
          <p className="muted small" style={{ margin: 0 }}>
            The API follows the OpenAI format, including streaming. The official SDKs work once you set the
            base URL and key.
          </p>
        </div>
        <div className="panel">
          <h3>Served by Bittensor subnets</h3>
          <p className="muted small" style={{ margin: 0 }}>
            Chat runs on Chutes (SN64) with automatic failover, and search runs on Desearch (SN22). Every
            request shows which subnet answered it.
          </p>
        </div>
      </section>

      <section id="prices">
        <h2>Prices</h2>
        <Prices />
      </section>
    </>
  );
}
