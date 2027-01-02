"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Code, CodeTabs } from "@/components/Copy";
import { exampleModel, useCatalog } from "@/components/api";

const TOC = [
  ["start", "Quickstart"],
  ["request", "Make a request"],
  ["endpoints", "Endpoints"],
  ["search", "Search"],
  ["mcp", "AI agents (MCP)"],
  ["billing", "How billing works"],
  ["errors", "Errors"],
] as const;

export default function Docs() {
  const [origin, setOrigin] = useState("https://terreno.world");
  const { data } = useCatalog();
  const model = data ? exampleModel(data.models) : "MODEL_ID";
  useEffect(() => setOrigin(window.location.origin), []);
  const base = `${origin}/v1`;

  return (
    <div className="wrap docs" style={{ paddingTop: 44 }}>
      <nav className="toc" aria-label="On this page">
        {TOC.map(([id, text]) => <a key={id} href={`#${id}`}>{text}</a>)}
      </nav>
      <div className="prose">
        <span className="eyebrow">Documentation</span>
        <h1 id="start" style={{ marginTop: 12 }}>Quickstart</h1>
        <p className="lede" style={{ marginTop: 14 }}>From sign-up to a paid request in about five minutes.</p>

        <h2>1. Create an account and top up</h2>
        <p>
          <Link href="/signup">Create an account</Link>, open the dashboard and choose an amount from ₦100 under{" "}
          <b>Top up</b>. Pay the bank transfer shown, and your balance updates when the transfer is confirmed.
        </p>

        <h2>2. Create an API key</h2>
        <p>
          In the dashboard, create a key. It starts with <code>trn_</code> and is shown once, so copy it then.
          You can give each key a naira spend limit.
        </p>

        <h2 id="request">3. Make a request</h2>
        <p>Terreno follows the OpenAI API format. Set the base URL and key in the SDK you already use.</p>
        <CodeTabs
          tabs={[
            {
              name: "Python",
              code: `from openai import OpenAI

client = OpenAI(base_url="${base}", api_key="trn_...")

reply = client.chat.completions.create(
    model="${model}",
    messages=[{"role": "user", "content": "Explain kobo and naira in one sentence."}],
    max_tokens=200,
)
print(reply.choices[0].message.content)`,
            },
            {
              name: "JavaScript",
              code: `import OpenAI from "openai";

const client = new OpenAI({ baseURL: "${base}", apiKey: "trn_..." });

const stream = await client.chat.completions.create({
  model: "${model}",
  messages: [{ role: "user", content: "Say hello in Yoruba, Igbo and Hausa." }],
  max_tokens: 200,
  stream: true,
});
for await (const chunk of stream) process.stdout.write(chunk.choices[0]?.delta?.content ?? "");`,
            },
            {
              name: "curl",
              code: `curl ${base}/chat/completions \\
  -H "Authorization: Bearer trn_..." \\
  -H "Content-Type: application/json" \\
  -d '{"model": "${model}", "max_tokens": 200,
       "messages": [{"role": "user", "content": "Hello"}]}'`,
            },
          ]}
        />
        <p>
          Every non-streaming reply ends with a <code>terreno</code> object: the cost in naira, the rate used and
          the subnet that answered.
        </p>

        <h2 id="endpoints">Endpoints</h2>
        <div className="panel flat tablewrap" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Endpoint</th><th>What it does</th></tr></thead>
            <tbody>
              <tr><td><code>POST /v1/chat/completions</code></td><td>Chat, streaming or not</td></tr>
              <tr><td><code>GET /v1/models</code></td><td>Models and their naira prices (no key needed)</td></tr>
              <tr><td><code>POST /v1/search</code></td><td>Web search with sources</td></tr>
              <tr><td><code>GET /v1/balance</code></td><td>Your wallet balance</td></tr>
              <tr><td><code>GET /v1/usage</code></td><td>Recent requests with subnet, tokens and cost</td></tr>
              <tr><td><code>POST /mcp</code></td><td>The same tools for AI agents</td></tr>
            </tbody>
          </table>
        </div>

        <h2 id="search">Search</h2>
        <Code title="curl">{`curl ${base}/search \\
  -H "Authorization: Bearer trn_..." \\
  -H "Content-Type: application/json" \\
  -d '{"query": "CBN exchange rate policy", "count": 10, "summary": false}'`}</Code>
        <p>
          The response has <code>results</code> (each with <code>title</code>, <code>url</code>,{" "}
          <code>snippet</code>) and, when <code>summary</code> is true, a short answer with citations.{" "}
          <code>count</code> can be 1 to 20. Searches are billed in steps of 10, 15 or 20 results.
        </p>

        <h2 id="mcp">Use it from an AI agent (MCP)</h2>
        <p>
          Terreno is also a Model Context Protocol server, so an agent can chat, search and check its balance
          from the same naira wallet. The address is <code>{origin}/mcp</code> and it takes the same API key.
          Give an agent its own key with a spend limit, so it cannot spend more than you intend.
        </p>
        <h3>Claude app (web, desktop and mobile)</h3>
        <ol>
          <li>Open <b>Customize</b>, then <b>Connectors</b>, and choose <b>Add custom connector</b>.</li>
          <li>Enter the URL <code>{origin}/mcp</code>.</li>
          <li>For the sign-in method choose <b>API key</b>, sent as <b>Authorization: Bearer</b>, and paste your <code>trn_</code> key.</li>
          <li>Choose <b>Add</b>, then <b>Connect</b>. In a new chat, ask: “Use Terreno to check my wallet balance.”</li>
        </ol>
        <h3>Claude Code</h3>
        <Code title="Terminal">{`claude mcp add --transport http terreno ${origin}/mcp \\
  --header "Authorization: Bearer trn_..."`}</Code>
        <h3>Any client that reads a JSON config</h3>
        <Code title="JSON">{`{
  "mcpServers": {
    "terreno": {
      "type": "http",
      "url": "${origin}/mcp",
      "headers": { "Authorization": "Bearer trn_..." }
    }
  }
}`}</Code>
        <div className="panel flat tablewrap" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Tool</th><th>What it does</th><th>Cost</th></tr></thead>
            <tbody>
              <tr><td><code>terreno_chat</code></td><td>Sends a prompt to a chat model</td><td>Same as the API</td></tr>
              <tr><td><code>terreno_search</code></td><td>Searches the web</td><td>Same as the API</td></tr>
              <tr><td><code>terreno_models</code></td><td>Lists models and naira prices</td><td>Free</td></tr>
              <tr><td><code>terreno_balance</code></td><td>Shows the wallet balance</td><td>Free</td></tr>
              <tr><td><code>terreno_usage</code></td><td>Lists recent requests and their cost</td><td>Free</td></tr>
            </tbody>
          </table>
        </div>

        <h2 id="billing">How billing works</h2>
        <ul>
          <li>
            Before a request runs, Terreno reserves its highest possible cost, worked out from your prompt and{" "}
            <code>max_tokens</code>. If your balance cannot cover it, you get HTTP 402 and nothing is charged.
            Setting a lower <code>max_tokens</code> lowers the reserve. Without one, 1,024 is used.
          </li>
          <li>
            After the reply, you are charged for the tokens actually used and the rest of the reserve is
            released. A request that fails is not charged.
          </li>
          <li>
            Price = the subnet&apos;s US dollar price × the dollar rate × (1 + margin). The rate is refreshed
            every hour and fixed for the length of each request.
          </li>
          <li>
            Non-streaming replies carry a <code>terreno</code> object with the cost in naira, the rate used and
            the subnet that answered. Streaming replies carry <code>x-terreno-request-id</code> and{" "}
            <code>x-terreno-subnet</code> headers; look the request up in <code>/v1/usage</code>.
          </li>
          <li>
            Chat runs on Chutes (SN64). If it times out or errors before it starts answering, the request is
            retried once on Engy (SN53) for the models both serve (the DeepSeek Flash family, GLM-5.3 and GLM-5.4).
            The receipt then shows <code>&quot;subnet&quot;: &quot;engy&quot;</code> and <code>&quot;failed_over&quot;: true</code>, and you pay the same price.
          </li>
        </ul>

        <h2 id="errors">Errors</h2>
        <div className="panel flat tablewrap" style={{ padding: 0 }}>
          <table>
            <thead><tr><th>Status</th><th>Code</th><th>Meaning</th></tr></thead>
            <tbody>
              <tr><td>401</td><td><code>invalid_api_key</code></td><td>Key missing, wrong or revoked</td></tr>
              <tr><td>402</td><td><code>insufficient_balance</code></td><td>Top up, or lower <code>max_tokens</code></td></tr>
              <tr><td>403</td><td><code>spend_limit_reached</code></td><td>This key has used its spend limit</td></tr>
              <tr><td>404</td><td><code>model_not_found</code></td><td>Check <code>GET /v1/models</code></td></tr>
              <tr><td>502</td><td><code>upstream_unavailable</code></td><td>No subnet could answer; not charged</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
