import Link from "next/link";
import { Calculator } from "@/components/Calculator";
import { HeroCode, HeroFacts } from "@/components/Hero";
import { Contours } from "@/components/Logo";
import { Prices } from "@/components/Prices";

/** A hand-drawn underline. */
const Underline = () => (
  <svg viewBox="0 0 200 14" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d="M3 9.5C32 3.5 61 12 94 7.2c30-4.3 62-3.4 103 1.6" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" />
  </svg>
);

const reasons = [
  ["A receipt on every request", "Each response says what it cost in naira, the exchange rate used and which subnet answered."],
  ["You cannot overspend", "The wallet is prepaid, every key can carry a limit, and a request that fails is not charged."],
  ["A rate you can check", "Prices follow a live market rate for the dollar, refreshed every hour and shown on this page."],
  ["A backup subnet", "If the subnet serving your model goes down, DeepSeek and GLM requests are retried on a second one, at the same price."],
  ["Streaming, the same way", "Replies stream token by token in the OpenAI format, and you pay for exactly what was used."],
  ["Web search included", "One more endpoint returns search results with sources, paid from the same wallet."],
  ["Ready for AI agents", "Terreno is also an MCP server. Add it to Claude and your agent can chat, search and check its balance."],
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap">
          <div>
            <span className="eyebrow">An AI API for Nigerian builders</span>
            <h1 style={{ marginTop: 14 }}>
              Build with AI.<br />Pay in <em>naira<Underline /></em>.
            </h1>
            <p className="lede">
              Top up a naira wallet by bank transfer, create a key, and point the OpenAI code you already have
              at a new address. No dollar card. No surprises.
            </p>
            <div className="cta">
              <Link className="btn big" href="/signup">Get an API key</Link>
              <Link className="textlink" href="/docs">Read the quickstart</Link>
            </div>
            <HeroFacts />
          </div>
          <HeroCode />
        </div>
      </section>

      <div className="wrap">
        <section className="band" id="how" style={{ paddingTop: 40 }}>
          <div className="head">
            <span className="eyebrow">How it works</span>
            <h2>Five minutes from sign-up to your first paid request</h2>
          </div>
          <div className="steps">
            <div className="step">
              <span className="n">01</span>
              <h3>Top up by bank transfer</h3>
              <p>Enter an amount from ₦100 and pay the transfer shown. Your wallet is credited when the bank confirms it.</p>
            </div>
            <div className="step">
              <span className="n">02</span>
              <h3>Create an API key</h3>
              <p>Keys start with <code>trn_</code>. Give each one its own naira spend limit, and revoke it whenever you like.</p>
            </div>
            <div className="step">
              <span className="n">03</span>
              <h3>Change one line</h3>
              <p>Set the base URL in the OpenAI SDK you already use. Streaming works the same way.</p>
            </div>
          </div>
        </section>

        <section className="band split" id="why">
          <div className="head">
            <span className="eyebrow">Why Terreno</span>
            <h2>Everything in naira, and nothing hidden</h2>
            <p>We built the billing first, so you always know what a request cost and why.</p>
          </div>
          <ul className="reasons">
            {reasons.map(([title, text]) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="band" id="subnets">
          <div className="head">
            <span className="eyebrow">Under the ground</span>
            <h2>Served by Bittensor subnets</h2>
            <p>Terreno runs no models of its own. Three decentralised subnets do the work, and your dashboard shows your spend on each.</p>
          </div>
          <div className="subnets">
            <div className="subnet">
              <span className="sn">SUBNET 64</span>
              <h3>Chutes</h3>
              <p>Chat completions, streaming or not, across 40 and more open models such as Qwen, DeepSeek and Mistral.</p>
            </div>
            <div className="subnet b">
              <span className="sn">SUBNET 22</span>
              <h3>Desearch</h3>
              <p>Web search with titles, links and snippets, plus an optional short answer with citations.</p>
            </div>
            <div className="subnet c">
              <span className="sn">SUBNET 53</span>
              <h3>Engy</h3>
              <p>The backup. If Chutes cannot answer, DeepSeek and GLM requests are retried here, and your receipt says so.</p>
            </div>
          </div>
        </section>

        <section className="band" id="calculator">
          <div className="head">
            <span className="eyebrow">Cost calculator</span>
            <h2>See your monthly bill before you start</h2>
          </div>
          <Calculator />
        </section>

        <section className="band" id="prices">
          <div className="head">
            <span className="eyebrow">Prices</span>
            <h2>Live prices for every model</h2>
            <p>The subnet&apos;s dollar price, converted at today&apos;s rate, plus our margin. That is the whole formula.</p>
          </div>
          <Prices />
        </section>

        <section className="band split" id="faq">
          <div className="head">
            <span className="eyebrow">Questions</span>
            <h2>Good to know before you start</h2>
          </div>
          <div>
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
              <p>For models that two subnets serve, Terreno retries the request on the second subnet before you see anything, and the receipt tells you it did. If no subnet can answer, you get an error and are not charged: the amount reserved goes straight back to your wallet.</p>
            </details>
            <details className="faq">
              <summary>What is the smallest top-up?</summary>
              <p>₦100. You are credited the full amount you transfer.</p>
            </details>
            <details className="faq">
              <summary>Can an AI agent use it?</summary>
              <p>Yes. Add <code>https://terreno.world/mcp</code> to Claude or any MCP client with your API key. Give the agent its own key with a spend limit. The <Link href="/docs#mcp">docs</Link> have the steps.</p>
            </details>
          </div>
        </section>

        <section className="band">
          <div className="closer">
            <Contours />
            <h2>Start on <em>solid ground</em>.</h2>
            <p>Create an account, top up ₦100 and make your first request today.</p>
            <Link className="btn big" href="/signup">Get an API key</Link>
          </div>
        </section>
      </div>
    </>
  );
}
