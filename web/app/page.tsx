import Link from "next/link";
import { Calculator } from "@/components/Calculator";
import { HeroCode, HeroFacts } from "@/components/Hero";
import { Contours } from "@/components/Logo";
import { Prices } from "@/components/Prices";

const Ico = ({ d }: { d: string }) => (
  <span className="ico" aria-hidden="true">
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
  </span>
);

export default function Home() {
  return (
    <>
      <section className="hero">
        <Contours />
        <div className="wrap">
          <div>
            <span className="eyebrow">Built on Bittensor subnets</span>
            <h1 style={{ marginTop: 16 }}>
              Build with AI.<br />Pay in <em>naira</em>.
            </h1>
            <p className="lede">
              Terreno is an OpenAI-compatible API with a naira wallet. Top up by bank transfer, create a key and
              point your existing code at a new base URL. No dollar card needed.
            </p>
            <div className="cta">
              <Link className="btn big" href="/signup">Get an API key</Link>
              <Link className="btn big ghost" href="/docs">Read the quickstart</Link>
            </div>
            <HeroFacts />
          </div>
          <HeroCode />
        </div>
      </section>

      <div className="wrap">
        <section className="band" id="how">
          <div className="head">
            <span className="eyebrow">How it works</span>
            <h2 style={{ marginTop: 12 }}>From sign-up to a paid request in about five minutes</h2>
          </div>
          <div className="grid three steps">
            <div className="panel step">
              <h3>Top up by bank transfer</h3>
              <p>Enter an amount from ₦100 and pay the transfer shown. Your wallet is credited when the bank confirms it.</p>
            </div>
            <div className="panel step">
              <h3>Create an API key</h3>
              <p>Keys start with <code>trn_</code>. Give each one its own naira spend limit, and revoke it whenever you like.</p>
            </div>
            <div className="panel step">
              <h3>Change one line</h3>
              <p>Set the base URL in the OpenAI SDK you already use. Streaming works the same way.</p>
            </div>
          </div>
        </section>

        <section className="band" id="why">
          <div className="head">
            <span className="eyebrow">Why Terreno</span>
            <h2 style={{ marginTop: 12 }}>Everything in naira, and nothing hidden</h2>
          </div>
          <div className="grid three">
            <div className="panel feature">
              <Ico d="M4 7h16M4 12h16M4 17h10" />
              <h3>A receipt on every request</h3>
              <p>Each response says what it cost in naira, the exchange rate used and which subnet answered.</p>
            </div>
            <div className="panel feature">
              <Ico d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z" />
              <h3>You cannot overspend</h3>
              <p>The wallet is prepaid, every key can carry a limit, and a request that fails is not charged.</p>
            </div>
            <div className="panel feature">
              <Ico d="M4 12h5l3-7 3 14 2-7h3" />
              <h3>Streaming, the same way</h3>
              <p>Replies stream token by token in the OpenAI format, and you are billed for exactly what was used.</p>
            </div>
            <div className="panel feature">
              <Ico d="M11 19a8 8 0 1 1 5.3-2l4.2 4.2" />
              <h3>Web search included</h3>
              <p>One more endpoint returns search results with sources, paid from the same wallet.</p>
            </div>
            <div className="panel feature">
              <Ico d="M8 9l-4 3 4 3M16 9l4 3-4 3M13 6l-2 12" />
              <h3>Ready for AI agents</h3>
              <p>Terreno is also an MCP server. Add it to Claude and your agent can chat, search and check its balance.</p>
            </div>
            <div className="panel feature">
              <Ico d="M3 17l6-6 4 4 8-8M15 7h6v6" />
              <h3>A rate you can check</h3>
              <p>Prices follow a live market rate for the dollar, refreshed every hour and shown on this page.</p>
            </div>
          </div>
        </section>

        <section className="band" id="subnets">
          <div className="head">
            <span className="eyebrow">Under the ground</span>
            <h2 style={{ marginTop: 12 }}>Served by Bittensor subnets</h2>
            <p>Terreno runs no models of its own. Every request goes to a decentralised subnet, and the dashboard shows your spend on each.</p>
          </div>
          <div className="grid two">
            <div className="panel subnet">
              <span className="sn">SN64</span>
              <div>
                <h3>Chutes</h3>
                <p className="muted" style={{ margin: "6px 0 0" }}>Chat completions, streaming or not, across open models such as Qwen, DeepSeek and Mistral.</p>
              </div>
            </div>
            <div className="panel subnet">
              <span className="sn">SN22</span>
              <div>
                <h3>Desearch</h3>
                <p className="muted" style={{ margin: "6px 0 0" }}>Web search with titles, links and snippets, plus an optional short answer with citations.</p>
              </div>
            </div>
          </div>
        </section>

        <section className="band" id="calculator">
          <div className="head">
            <span className="eyebrow">Cost calculator</span>
            <h2 style={{ marginTop: 12 }}>See your monthly bill before you start</h2>
          </div>
          <Calculator />
        </section>

        <section className="band" id="prices">
          <div className="head">
            <span className="eyebrow">Prices</span>
            <h2 style={{ marginTop: 12 }}>Live prices for every model</h2>
            <p>The subnet&apos;s dollar price, converted at today&apos;s rate, plus our margin. That is the whole formula.</p>
          </div>
          <Prices />
        </section>

        <section className="band" id="faq">
          <div className="head">
            <span className="eyebrow">Questions</span>
            <h2 style={{ marginTop: 12 }}>Good to know</h2>
          </div>
          <details className="faq">
            <summary>Do I need a dollar card or a crypto wallet?</summary>
            <p>No. You pay by ordinary bank transfer in naira, and your balance, prices and usage are all shown in naira.</p>
          </details>
          <details className="faq">
            <summary>Will my existing OpenAI code work?</summary>
            <p>Yes, for chat completions. Terreno follows the OpenAI API format, including streaming, so the official Python and JavaScript SDKs work once you set the base URL and key. Pick a model from the price list.</p>
          </details>
          <details className="faq">
            <summary>How is a request priced?</summary>
            <p>The subnet&apos;s US dollar price, times the dollar rate, plus the margin shown above the price table, rounded up to the next kobo. Before a request runs, its highest possible cost is reserved; afterwards you pay only for the tokens used.</p>
          </details>
          <details className="faq">
            <summary>What happens if a request fails?</summary>
            <p>You get an error and are not charged. The amount reserved for the request goes straight back to your wallet.</p>
          </details>
          <details className="faq">
            <summary>What is the smallest top-up?</summary>
            <p>₦100. You are credited the full amount you transfer.</p>
          </details>
          <details className="faq">
            <summary>Can an AI agent use it?</summary>
            <p>Yes. Add <code>https://terreno.world/mcp</code> to Claude or any MCP client with your API key. Give the agent its own key with a spend limit. The <Link href="/docs#mcp">docs</Link> have the steps.</p>
          </details>
        </section>

        <section className="band">
          <div className="closer">
            <Contours />
            <h2>Start on solid ground.</h2>
            <p>Create an account, top up ₦100 and make your first request today.</p>
            <Link className="btn big" href="/signup">Get an API key</Link>
          </div>
        </section>
      </div>
    </>
  );
}
