# Terreno

**AI APIs, priced in naira.** Terreno is an OpenAI-compatible API that Nigerian developers pay for by bank transfer. Every request is served by a Bittensor subnet, and every response carries a receipt in naira.

| | |
| --- | --- |
| Live product | https://terreno.world |
| Quickstart and API docs | https://terreno.world/docs |
| MCP server for AI agents | `https://terreno.world/mcp` |
| Demo video | **[Watch on YouTube (2:29)](https://youtu.be/DoZmf0bO1NU)** · [script and build kit](submission/video) |
| Hackathon | 2026 Bittensor Global Hackathon, **Track 3: Build with Bittensor Subnets** |
| Licence | MIT |

```python
from openai import OpenAI

client = OpenAI(base_url="https://terreno.world/v1", api_key="trn_...")
reply = client.chat.completions.create(
    model="mistralai/Mistral-Nemo-Instruct-2407-TEE",
    messages=[{"role": "user", "content": "Ẹ káàárọ̀!"}],
)
```

```json
"terreno": { "subnet": "chutes", "failed_over": false, "cost_ngn": "0.01", "usd_ngn": "1483.16" }
```

## Contents

1. [The problem](#the-problem)
2. [What Terreno does](#what-terreno-does)
3. [How it uses Bittensor](#how-it-uses-bittensor)
4. [Try it in five minutes](#try-it-in-five-minutes)
5. [How it maps to the judging criteria](#how-it-maps-to-the-judging-criteria)
6. [Architecture](#architecture)
7. [How a request is billed](#how-a-request-is-billed)
8. [Go-to-market](#go-to-market)
9. [Business model](#business-model)
10. [Roadmap](#roadmap)
11. [Run it yourself](#run-it-yourself)
12. [Technical reference](#technical-reference)
13. [What is live and what is not](#what-is-live-and-what-is-not)
14. [Work done during the hackathon](#work-done-during-the-hackathon)

## The problem

A developer in Lagos who wants to call an AI model meets three obstacles before writing a line of code.

- **Payment.** AI APIs bill in US dollars, by card. Naira cards have low or unreliable limits for dollar payments, so many developers cannot pay at all, or pay through a friend abroad or a virtual dollar card with its own fees.
- **Price they cannot predict.** The naira moves against the dollar from week to week. A bill in dollars is a bill whose naira size is unknown until the bank statement arrives.
- **No cap on spend.** Postpaid billing means a bug or a leaked key can run up a bill the developer cannot cover.

Bittensor subnets already sell inference and search at low dollar prices. They are just as hard to pay for from Nigeria as any other dollar API. The supply exists; the last mile to a naira bank account does not.

## What Terreno does

Terreno is that last mile. A developer:

1. **Tops up a naira wallet by bank transfer**, from ₦100. No card, no crypto wallet.
2. **Creates an API key** with its own naira spend limit.
3. **Changes one line** in the OpenAI SDK they already use: the base URL.

Then, on every request:

- The request is served by a Bittensor subnet.
- The wallet is charged in naira for exactly the tokens used.
- The response says what it cost, at what exchange rate, and which subnet answered.

| Feature | What the developer gets |
| --- | --- |
| Chat completions, streaming and non-streaming | OpenAI format, served by Chutes (SN64). 42 open models today. |
| Automatic failover | If Chutes cannot answer, the request is retried on Engy (SN53) for the models both serve. |
| Web search | `POST /v1/search` returns results with sources, served by Desearch (SN22). |
| Naira wallet | Bank-transfer top-ups through Bachs, credited in full. |
| A receipt on every request | Cost in naira, the rate used, and the subnet, in the response body. |
| Spend limits | Per key. A prepaid wallet cannot go below zero. |
| Dashboard | Balance, keys, spend by subnet, a log of every request, top-up history. |
| MCP server | AI agents (Claude and others) chat, search and check the balance from the same wallet. |
| Live prices | Every model's price in naira at today's market rate, public at `/v1/models`. |

## How it uses Bittensor

Terreno runs no models. Its whole supply side is Bittensor subnets, and each does a different job in the product.

| Subnet | Job in Terreno | Where you can see it |
| --- | --- | --- |
| **Chutes, SN64** | All chat inference: every model in the price list, streaming and non-streaming. Its public price list is synced hourly and converted to naira. | `POST /v1/chat/completions`, `GET /v1/models` |
| **Desearch, SN22** | Web search with sources and an optional cited summary. | `POST /v1/search`, MCP tool `terreno_search` |
| **Engy, SN53** | Failover for chat. When Chutes fails before the first token, the request is retried on Engy for the models both serve, and the receipt says `"subnet": "engy", "failed_over": true`. | Any chat request during a Chutes outage; the `failed_over` field and the Failovers column in the dashboard |

Three subnets are integrated, and each is functional and does distinct work: one serves inference, one serves search, one keeps inference up when the first is down.

**About the failover, precisely.** Six models fail over today: the four DeepSeek Flash versions, GLM-5.3 and GLM-5.4. They are the same open models on both subnets, and they cost less on Engy than on Chutes, so a failed-over request is charged the listed price and never loses money. Models whose name ends in `-TEE` do not fail over, on purpose: that suffix promises a trusted execution environment, and we will not silently serve the request somewhere that does not make the same promise.

**How to see it without waiting for an outage.** Run the gateway locally with `CHUTES_API_KEY` left empty and the Engy settings from `.env.example`. Chutes refuses the request, Engy answers it. We ran exactly this on 2 January 2027: a non-streaming DeepSeek request and a streaming GLM-5.4 request were both answered by Engy and charged ₦0.33 and ₦0.59; a model outside the list returned 502 and was not charged.

**Why subnets and not a centralised API.** Three reasons, all visible in the product:

- **Price.** Open models on Chutes cost a small fraction of closed-model APIs. The cheapest model in the live list is about ₦51 per million tokens, so a short chat request costs one kobo. That is what makes a ₦100 top-up a real product and not a demo.
- **Choice without lock-in.** The adapter layer treats each subnet as a replaceable supplier. A new subnet is a new adapter and a price table entry, and users keep the same key, wallet and code.
- **Transparency.** Every request records the subnet that served it. Users see their spend per subnet in the dashboard, so subnets compete for that traffic on price and reliability.

**What Terreno gives back to Bittensor.** A paying customer base that subnets cannot reach today: developers whose only payment rail is a naira bank account. Every naira a Nigerian developer spends on Terreno becomes dollar revenue for a subnet.

## Try it in five minutes

Everything below runs against the live site.

**Without an account** (no key needed):

```sh
curl https://terreno.world/v1/models | head -c 600     # models, naira prices, today's rate
```

**With an account:**

1. Sign up at https://terreno.world/signup.
2. In the dashboard, top up ₦100 by bank transfer. The balance updates when the bank confirms.
3. Create an API key. The dashboard shows a ready-to-run test command with your key in it.

```sh
# Chat, served by Chutes (SN64). Costs about one kobo.
curl https://terreno.world/v1/chat/completions \
  -H "Authorization: Bearer trn_..." -H "Content-Type: application/json" \
  -d '{"model":"mistralai/Mistral-Nemo-Instruct-2407-TEE","max_tokens":40,
       "messages":[{"role":"user","content":"Say hello from Terreno"}]}'

# Search, served by Desearch (SN22). Costs about five naira.
curl https://terreno.world/v1/search \
  -H "Authorization: Bearer trn_..." -H "Content-Type: application/json" \
  -d '{"query":"Central Bank of Nigeria exchange rate","count":3}'

# What you have left, and what each request cost.
curl https://terreno.world/v1/balance -H "Authorization: Bearer trn_..."
curl https://terreno.world/v1/usage   -H "Authorization: Bearer trn_..."
```

**From an AI agent.** In the Claude app: Customize, Connectors, Add custom connector, URL `https://terreno.world/mcp`, sign-in method API key sent as `Authorization: Bearer`. In Claude Code:

```sh
claude mcp add --transport http terreno https://terreno.world/mcp --header "Authorization: Bearer trn_..."
```

Then ask: "Use Terreno to search the web for today's dollar to naira rate." The agent pays in naira from your wallet and reports the cost.

## How it maps to the judging criteria

Track 3 criteria, with where to look for each.

| Criterion | Weight | Terreno |
| --- | --- | --- |
| Product relevance and utility | 20% | Solves a concrete blocker, paying for AI from a naira bank account, end to end: sign-up, bank transfer, key, paid request. Live and taking real money. |
| Effective use of Bittensor subnets | 20% | Subnets are the entire supply side, not an add-on. Chutes serves every chat request and its price list drives Terreno's prices; Desearch serves every search. The subnet is named on every response and in the dashboard. |
| Creativity and innovation | 15% | A naira receipt on every API response; prices that follow a live market rate for the dollar; one prepaid wallet shared by code and AI agents; an MCP server that lets an agent spend naira on decentralised inference. |
| Technical execution and reliability | 15% | Double-entry ledger with integer kobo; hold-then-settle billing that cannot overspend; idempotent webhook credits; 20 automated tests including 50 concurrent streams with no billing drift; deployed with TLS on a public domain. |
| Product design and user experience | 10% | A designed brand and site; five-minute quickstart; get-started checklist; copyable test command with the new key; cost calculator; live price table; light and dark modes; works on a phone. |
| Competitive advantage | 10% | Local payment rail plus local-currency pricing plus prepaid spend control. Dollar-billed gateways cannot match this without a Nigerian payment partner and a naira ledger. |
| Growth and commercialisation potential | 10% | A working revenue model today (margin on each request), a market that repeats in every country with the same payment problem, and a supplier base that grows with every new subnet. See [Go-to-market](#go-to-market). |
| Bonus: multiple subnet integrations | up to +10 | Three subnets with distinct, demonstrable jobs: Chutes (inference), Desearch (search), Engy (failover). |

## Architecture

```
 Developer's code            AI agent (Claude, any MCP client)
 (OpenAI SDK, curl)                    │
        │  /v1/*                       │  /mcp
        ▼                              ▼
 ┌───────────────────────────────────────────────────────────┐
 │                     Terreno gateway                       │
 │                                                           │
 │  auth ─► price and hold ─► route ─► stream ─► settle      │
 │   key      worst case       pick      pass      charge    │
 │   + limit  in kobo          subnet    through   actual    │
 │                                                           │
 │  Ledger (double entry, kobo)   Price table   Request log  │
 └───────┬───────────────┬───────────────┬───────────────────┘
         │               │               │
         ▼               ▼               ▼
   Chutes (SN64)   Desearch (SN22)   Engy (SN53)
   chat inference  web search        chat failover

 Money in:  bank transfer ─► Bachs ─► signed webhook ─► wallet credit
 Rate:      Busha USDT/NGN buy price, hourly ─► naira prices
```

| Path | What it is |
| --- | --- |
| `gateway/` | Fastify service in TypeScript: public API, MCP server, ledger, pricing, subnet adapters, payments, dashboard API |
| `gateway/src/adapters/` | One adapter per subnet. Adding a subnet means adding a file here. |
| `gateway/src/ledger.ts` | Holds, settlements and credits |
| `gateway/test/` | The test suite, run against a real Postgres with stand-in subnets |
| `web/` | Next.js app: landing page, docs, dashboard |
| `deploy/` | Caddy config and a deployment runbook |
| `docker-compose.prod.yml` | The whole stack for one server |

Stack: Node 22, TypeScript, Fastify, Postgres 17, Next.js, Docker Compose, Caddy.

## How a request is billed

1. **Authenticate.** The key is hashed and looked up with its wallet and spend limit.
2. **Hold.** The worst-case cost is worked out from the prompt size and `max_tokens` and reserved on the wallet. If the balance cannot cover it the caller gets HTTP 402 and nothing is charged. If the key's limit would be passed, HTTP 403.
3. **Route.** The request goes to the subnet. An upstream failure before the first token (timeout, 429, 5xx, or the subnet refusing our own account) never reaches the caller as their error.
4. **Stream.** The response is passed through as it arrives. Token usage is read from the subnet's final chunk.
5. **Settle.** The actual cost is charged at the rate frozen in step 2, and the rest of the hold is released. The charge can never exceed the hold.
6. **Log.** The request is recorded with subnet, model, tokens, cost and latency.

**Price rule:** `naira price = subnet's USD price × USD/NGN rate × (1 + margin)`, rounded up to one kobo.

**The rate is a market rate.** Mid-market feeds sit several percent below what a dollar really costs in Nigeria. Terreno prices at the live cost of buying one USDT with naira (Busha's buy price), refreshed hourly. If that source fails, or returns a price far from mid-market, the hour falls back to a mid-market feed plus a configured spread.

**Money is handled the way a payments system handles it:**

- Every amount is an integer number of kobo. No floating point touches money.
- The ledger is double entry and immutable: a database trigger refuses updates and deletes. Every transaction sums to zero, and every wallet balance equals the sum of its entries.
- Holds and settlements take row locks in a fixed order, so concurrent requests can neither overspend a wallet nor deadlock.
- A top-up is credited once, even if the payment provider sends the webhook many times. Webhook signatures are verified against the raw bytes.
- If the gateway dies mid-request, the hold is released without a charge after 15 minutes.

## Go-to-market

### Who it is for

| Segment | Why they need it | How we reach them |
| --- | --- | --- |
| **Indie developers and students** building AI features, bots and side projects | No dollar card; want to start with ₦100, not $5 | Developer communities, campus tech clubs, build-in-public posts |
| **Early-stage startups** adding AI to a product | Need naira invoices they can predict, and a hard cap on spend | Founder communities, accelerators, direct outreach |
| **Agencies and freelancers** building for Nigerian clients | Must bill clients in naira and cannot carry dollar exposure | Referrals; per-client keys with spend limits |
| **People using AI agents** (Claude, coding agents) | Want an agent that can search and call models without a dollar subscription | MCP directories, agent communities |

The beachhead is the first segment. They have the sharpest pain, decide alone, and try things the same day.

### Why they would choose Terreno

| | Dollar AI APIs | Dollar-billed gateways | **Terreno** |
| --- | --- | --- | --- |
| Pay by naira bank transfer | No | No | **Yes** |
| Prices shown in naira | No | No | **Yes** |
| Smallest payment | Several dollars | Several dollars | **₦100** |
| Prepaid, with per-key limits | Varies | Varies | **Yes** |
| Cost in the response body | No | Sometimes, in dollars | **Yes, in naira** |
| Works with OpenAI SDKs | Yes | Yes | **Yes** |
| Decentralised supply | No | Partly | **Yes, by design** |

### How we acquire the first 100 developers

1. **Product-led.** The landing page shows live prices and a cost calculator with no sign-up. A ₦100 top-up buys thousands of requests, so the first payment is a low-risk decision.
2. **Content that answers a search.** "How to use an OpenAI-compatible API without a dollar card", tutorials for WhatsApp bots, customer-support assistants and Yoruba, Igbo and Hausa language tools, each ending in working code against Terreno.
3. **Community.** Workshops and office hours with developer communities and university tech clubs; free starter credit for hackathon participants.
4. **Build in public.** Share real numbers: requests served, what things cost, what broke.
5. **Agents as a channel.** Anyone who adds the MCP server to Claude becomes a user without writing code. List Terreno in MCP directories.
6. **Referrals.** Wallet credit for both sides when a referred developer makes a first top-up.

### What we will measure

| Stage | Metric |
| --- | --- |
| Activation | Share of sign-ups that make a first top-up; time from sign-up to first paid request |
| Retention | Share of funded wallets that top up a second time |
| Revenue | Naira of usage billed per week; margin after payment and FX costs |
| Supply | Share of requests served per subnet; failure rate per subnet |

### Validation so far

This section is deliberately plain about what is and is not proven.

- **Proven:** the whole flow works with real money on the live site: bank transfer, credit, key, paid chat and search, from code and from the Claude app.
- **What developers told us:** we showed Terreno to Nigerian developers, and almost all of them said the same thing. It gives them many AI models without hunting for a card that each provider will accept, and paying from a bank account was the part they valued most.
- **Not yet proven:** demand at scale. These were informal conversations, not a structured study, and interest is not yet paying usage.

## Business model

Terreno earns a margin on every request. Nothing is charged for an account, a key or a failed request.

| For a ₦2,000 top-up, fully spent | Naira |
| --- | --- |
| User pays | 2,000 |
| Payment provider fee (1.5%, capped at ₦2,000 per payment) | −30 |
| Subnet cost, bought at the market rate (2,000 ÷ 1.15) | −1,739 |
| **Terreno keeps** | **about 231 (11.5%)** |

- The margin is a single setting (15% today) and is shown publicly above the price table.
- Because prices follow the market rate for the dollar, a falling naira raises prices automatically; Terreno does not carry that loss.
- The payment fee is capped, so larger top-ups carry a smaller percentage cost.
- Subnets are prepaid in dollars, so Terreno's working capital need is small: roughly the dollars for the balances users currently hold.

**Scale.** Costs grow with usage, not ahead of it. The gateway is stateless apart from Postgres, so capacity is added by running more copies. Each new subnet widens the catalogue without a new sales motion, and the same product works in any country where developers cannot easily pay in dollars; the payment partner and currency are the only parts that change.

## Roadmap

| When | What |
| --- | --- |
| **Before submission** | Curated model list. Turning interested developers into first paying users. Failover for more models as the two subnets' catalogues overlap further. |
| **Month 1** | Password reset and email verification. Low-balance alerts by email. Automatic handling of under- and over-paid transfers. Image generation through a media subnet. |
| **Month 2 to 3** | Team accounts and naira invoices for companies. Usage exports. Embeddings and speech through further subnets. Subnet routing by price and latency, per request. |
| **Month 4 to 6** | Stablecoin deposits switched on. A second country and currency. A public status page with per-subnet reliability. |

## Run it yourself

Needs Node 22 or newer and Postgres (Docker is the easiest way).

```sh
git clone https://github.com/Onasachi/Terreno.git && cd Terreno
npm install
npm run db:up                      # Postgres on localhost:5544
cp .env.example gateway/.env       # fill in the keys you have; none are required to start
npm run dev:gateway                # http://localhost:8787, applies the schema on boot
npm run dev:web                    # http://localhost:3100
npm test                           # the gateway test suite
```

**With no keys at all** the gateway still starts: it loads the live Chutes price list and the exchange rate, and sign-up, keys and the dashboard work. Each feature switches on when its key is set.

**To try everything without real keys or money**, run the stand-in upstreams and start the gateway with the settings it prints:

```sh
npx tsx gateway/scripts/mock-upstreams.ts
```

It stands in for Chutes, a failover subnet, Desearch, the rate feed and the payment provider, including a checkout page whose Pay button sends a correctly signed webhook.

### Settings

All settings are environment variables, documented in [`.env.example`](.env.example).

| Setting | Purpose |
| --- | --- |
| `CHUTES_API_KEY` | Chat inference on Chutes (SN64) |
| `DESEARCH_API_KEY` | Search on Desearch (SN22) |
| `FAILOVER_NAME`, `FAILOVER_BASE_URL`, `FAILOVER_API_KEY`, `FAILOVER_MODEL_MAP` | Chat failover on Engy (SN53), or any OpenAI-compatible subnet endpoint |
| `BACHS_API_KEY`, `BACHS_WEBHOOK_SECRET`, `BACHS_BASE_URL` | Naira bank-transfer top-ups |
| `MARGIN_BPS` | Margin in basis points (1500 = 15%) |
| `FX_RATE_SOURCE`, `FX_RATE_SPREAD_BPS`, `FX_RATE_FIXED`, `FX_RATE_URL` | Where the dollar rate comes from |
| `CHUTES_MODELS` | Optional list of model ids to offer; empty means all priced models |
| `DOMAIN`, `POSTGRES_PASSWORD` | Production deployment |

### Deploy to a server

```sh
git clone https://github.com/Onasachi/Terreno.git terreno && cd terreno
cp .env.example .env        # set DOMAIN, POSTGRES_PASSWORD and your keys
docker compose -f docker-compose.prod.yml --env-file .env up -d --build
```

This runs Postgres, the gateway, the web app and Caddy with automatic HTTPS. Point a DNS A record at the server first, then check `https://<domain>/healthz`.

If the server already has a reverse proxy on ports 80 and 443, leave out the `caddy` service and route `/v1/*`, `/dash/*`, `/webhooks/*`, `/mcp` and `/healthz` to `gateway:8787`, and everything else to `web:3100`. Turn response buffering off for `/v1/*` so streaming works. [`deploy/AGENT_DEPLOY_PROMPT.md`](deploy/AGENT_DEPLOY_PROMPT.md) is a full runbook.

## Technical reference

### Public API

Authenticate with `Authorization: Bearer trn_...`.

| Endpoint | Purpose | Served by |
| --- | --- | --- |
| `POST /v1/chat/completions` | OpenAI-style chat, streaming and non-streaming | Chutes (SN64) |
| `GET /v1/models` | Models with naira prices and today's rate. No key needed. | Price table |
| `POST /v1/search` | Web search with sources; `count` 1 to 20, optional `summary` | Desearch (SN22) |
| `GET /v1/balance` | Wallet balance in naira | Ledger |
| `GET /v1/usage` | Per-request log: subnet, model, tokens, cost | Request log |
| `POST /mcp` | The same capabilities as tools for AI agents | All of the above |

| Status | Code | Meaning |
| --- | --- | --- |
| 401 | `invalid_api_key` | Key missing, wrong or revoked |
| 402 | `insufficient_balance` | Top up, or lower `max_tokens` |
| 403 | `spend_limit_reached` | This key has used its spend limit |
| 404 | `model_not_found` | Check `GET /v1/models` |
| 502 | `upstream_unavailable` | No subnet could answer; not charged |

### MCP server

`POST /mcp` is a Model Context Protocol server (Streamable HTTP, stateless, JSON responses) that takes the same API key. Each tool runs the same `/v1` route internally, so an agent's calls are held, charged and limited exactly like HTTP calls, on the same wallet.

| Tool | What it does | Cost |
| --- | --- | --- |
| `terreno_chat` | Sends a prompt to a chat model | Same as the API |
| `terreno_search` | Searches the web | Same as the API |
| `terreno_models` | Lists models and naira prices | Free |
| `terreno_balance` | Shows the wallet balance | Free |
| `terreno_usage` | Lists recent requests and their cost | Free |

### Naira top-ups

The dashboard creates a Bachs checkout session limited to bank transfer. The wallet is credited when the `collection.succeeded` webhook arrives at `POST /webhooks/bachs`.

- The signature (`X-Bachs-Signature-V2`, HMAC-SHA256 over `{timestamp}.{raw body}`, five-minute window) is verified against the raw bytes before parsing.
- A credit happens once per checkout: the event id is unique, and the top-up's status guards the credit itself.
- The credit is capped at what the provider actually collected.
- A daily job lists succeeded payments and credits any checkout whose webhook was missed.

### Tests

`npm test` runs 20 tests against a real Postgres database with stand-in subnets and payment provider. Among them:

- Prices are the USD cost × rate × (1 + margin), rounded up to a kobo.
- A chat completion is charged the exact naira cost; a stream is billed from its final usage.
- A wallet that cannot cover the worst case gets 402 and nothing is held.
- A top-up is credited once even when the webhook repeats; a bad signature is rejected.
- A per-key spend limit is enforced.
- A failing primary subnet fails over to the second; the caller never sees an error about Terreno's own subnet account.
- The MCP server's tools charge the same wallet as the HTTP API.
- The rate follows the market quote, and falls back when the quote is missing or implausible.
- **50 concurrent streams produce no billing drift.**
- **Concurrent requests on a thin wallet never push it below zero.**
- **Every ledger transaction sums to zero and every wallet matches its entries.**

## What is live and what is not

| | Status |
| --- | --- |
| Chat on Chutes (SN64), streaming and non-streaming | Live |
| Search on Desearch (SN22) | Live |
| Naira bank-transfer top-ups | Live, real money |
| API keys, spend limits, dashboard, request log | Live |
| MCP server | Live; used from Claude Code and the Claude app |
| Market-rate pricing | Live |
| Failover to Engy (SN53) | Live for six models |
| Stablecoin deposits | Built; off on the live site |
| Email verification and password reset | Not built |
| Image, audio and video models | Not built |

## Work done during the hackathon

All of Terreno was designed and built during the hackathon period; the first commit is dated 31 December 2026. No code existed before it. The project depends on these third-party services: Chutes, Desearch and Engy (Bittensor subnets), Bachs (payments) and Busha's public price endpoint (exchange rate).

## Licence

MIT. See [LICENSE](LICENSE).
