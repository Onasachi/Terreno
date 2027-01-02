# Terreno: submission pack

Everything to paste into the HackQuest project form, and the script for the demo video.
Track: **Track 3, Build with Bittensor Subnets**.

## Form fields

**Name**

```
Terreno
```

**Intro** (limit 200 characters)

```
AI APIs, priced in naira. An OpenAI-compatible API Nigerian developers pay for by bank transfer, served by Bittensor subnets Chutes, Desearch and Engy, with a naira receipt on every request.
```

**Sector** (up to 4): `AI`, `Infra`

**Tech tags** (up to 8): `Next`, `React`, `Node`, then add: `TypeScript`, `PostgreSQL`, `Bittensor`, `MCP`, `Docker`

**MVP Link**

```
https://terreno.world
```

**Project Link**

```
https://github.com/Onasachi/Terreno
```

**X (Twitter) Link:** your handle.

**Wallet:** connect the wallet you want prizes paid to. Prizes are paid in USDC and need a KYC check.

**Images** (up to 4, 1280x720), from `submission/checkpoints/`:

1. `01-home.png`
2. `03-subnets.png`
3. `05-prices.png`
4. A screenshot of your own dashboard with real requests in it

**Deployment details**

- Ecosystem: Bittensor
- Network: Mainnet (Terreno calls live mainnet subnets; it deploys no contract or subnet of its own)
- Contract address and deployed link:

```
Terreno is an application built on existing Bittensor subnets. It has no contract or subnet of its own (Track 3).

Live product: https://terreno.world
API base URL: https://terreno.world/v1
MCP server: https://terreno.world/mcp
Public price list (no key needed): https://terreno.world/v1/models
Source: https://github.com/Onasachi/Terreno

Subnets used in production:
- Chutes, SN64: all chat inference (POST /v1/chat/completions)
- Desearch, SN22: web search (POST /v1/search)
- Engy, SN53: chat failover when Chutes cannot answer (six models)

Judges: sign up at https://terreno.world/signup. Contact us for a funded test key if you would rather not make a bank transfer.
```

## Description

Paste into the Description box. Headings can be set with the editor's text-style menu.

> **AI APIs, priced in naira.**
>
> **The problem.** A developer in Lagos who wants to call an AI model hits a wall before writing any code. AI APIs bill in dollars, by card. Naira cards have low or unreliable limits for dollar payments, the naira price of a dollar bill moves every week, and postpaid billing means a bug can run up a bill nobody planned for. Bittensor subnets sell inference and search at low dollar prices, but they are just as hard to pay for from Nigeria. The supply exists. The last mile to a naira bank account does not.
>
> **What Terreno does.** Terreno is that last mile. A developer tops up a naira wallet by ordinary bank transfer, from ₦100. They create an API key with its own spend limit. They change one line in the OpenAI SDK they already use: the base URL. From then on every request is served by a Bittensor subnet, charged in naira for exactly the tokens used, and comes back with a receipt: what it cost, at what exchange rate, and which subnet answered.
>
> **How it uses Bittensor.** Terreno runs no models. Subnets are its entire supply side.
> - Chutes (SN64) serves every chat request, streaming and non-streaming, across 42 open models. Its price list is synced hourly and converted to naira.
> - Desearch (SN22) serves web search with sources.
> - Engy (SN53) is the backup: if Chutes cannot answer, DeepSeek and GLM requests are retried there automatically, at the same price.
> - Every response and every dashboard row names the subnet that did the work, so users see where their money goes.
>
> **What is in the product today.**
> - OpenAI-compatible chat completions with streaming
> - Web search with sources
> - Naira wallet with real bank-transfer top-ups
> - A naira receipt in every response
> - Per-key spend limits on a prepaid wallet that cannot go below zero
> - Dashboard: balance, keys, spend by subnet, a log of every request
> - Live price list and a monthly cost calculator
> - An MCP server, so Claude and other AI agents can chat, search and check the balance from the same wallet
> - Prices that follow a live market rate for the dollar, refreshed hourly
>
> **Why it is built to be trusted with money.** Every amount is an integer number of kobo. The ledger is double entry and immutable. Each request reserves its worst-case cost before it runs and is charged only for what it used. A top-up is credited once even if the payment provider repeats its webhook. Twenty automated tests cover this, including 50 concurrent streams with no billing drift.
>
> **Why it wins.** Dollar-billed gateways cannot offer naira bank transfer, naira prices and a ₦100 starting point without a local payment partner and a naira ledger. Terreno has both, working, with real money. And it brings Bittensor something it does not have today: paying customers whose only payment rail is a naira bank account.
>
> **Business model.** A 15% margin on each request, shown publicly. On a ₦2,000 top-up Terreno keeps about ₦231 after the payment fee and the subnet's cost.
>
> **Go-to-market.** Start with indie developers and students, who have the sharpest pain and decide alone. Reach them through tutorials that answer a real search ("use an OpenAI-compatible API without a dollar card"), developer communities and campus clubs, and the MCP server as a no-code way in. Then startups and agencies that need predictable naira bills. The same product works in any country where developers cannot easily pay in dollars.
>
> Try it: https://terreno.world · Docs: https://terreno.world/docs · Code: https://github.com/Onasachi/Terreno

## Progress During Hackathon

Paste into the "Progress During Hackathon" box.

> Terreno was designed and built entirely during the hackathon. No code existed before it.
>
> **Built**
> - The gateway: OpenAI-compatible chat with streaming on Chutes (SN64), web search on Desearch (SN22), a public naira price list, balance and usage endpoints.
> - The money layer: a double-entry ledger in integer kobo, hold-then-settle billing, per-key spend limits, and release of stale holds.
> - Payments: real naira bank-transfer top-ups with signed, idempotent webhooks and a daily reconciliation job.
> - Pricing at a live market rate for the dollar, with a safe fallback.
> - An MCP server with five tools, used from Claude Code and the Claude mobile app.
> - The web app: a designed brand, landing page, cost calculator, docs and dashboard.
> - Automatic failover to Engy (SN53), tested with real requests.
> - 20 automated tests, including concurrency and ledger-balance checks.
>
> **Shipped**
> - Deployed on a public domain with TLS: https://terreno.world
> - Real money end to end: a bank transfer credited a wallet, which paid for chat on Chutes and search on Desearch.
> - An AI agent in the Claude app searched the web and called a model, paying in naira.
>
> **Heard from users**
> - We showed it to Nigerian developers. Almost all said the same thing: many AI models without hunting for a card each provider accepts, and paying from a bank account is what they valued most.
>
> **Found and fixed along the way**
> - A deadlock between holding and settling under 50 concurrent streams.
> - A subnet's own "payment required" error reaching the caller as if their wallet were empty.
> - Desearch's rule that results come in steps of 10, 15 or 20.
> - Pricing at a mid-market rate about 6.5% below the real cost of a dollar.
>
> **Next**
> - Turning the developers we interviewed into first paying users.

## Demo video

Paste this link in the form's Demo Video field:

```
https://youtu.be/DoZmf0bO1NU
```

## Demo video script

Target length: **about three minutes**. Record at 1920x1080. Speak slowly; the pictures carry it.

| # | Time | On screen | Say |
| --- | --- | --- | --- |
| 1 | 0:00 to 0:15 | Terreno home page, hero | "This is Terreno. AI APIs, priced in naira. If you build software in Nigeria, paying for AI is harder than using it. The APIs bill in dollars, by card, and our cards mostly don't work." |
| 2 | 0:15 to 0:30 | Scroll to "Served by Bittensor subnets" | "Bittensor subnets already sell inference and search cheaply. Terreno connects them to something every Nigerian developer has: a bank account." |
| 3 | 0:30 to 0:55 | Sign up, land on the dashboard, enter ₦100, pay by bank transfer, return and watch the balance update | "I sign up. I top up one hundred naira by ordinary bank transfer. No card, no crypto. When the bank confirms, the money is in my wallet." |
| 4 | 0:55 to 1:15 | Create a key with a ₦500 limit; the key and test command appear | "I create an API key and give it a spend limit. This key can never spend more than five hundred naira." |
| 5 | 1:15 to 1:45 | Terminal or editor: the Python snippet with only `base_url` changed; run it; show the reply and the `terreno` receipt | "Now the only change to my code is one line, the base URL. The request is served by Chutes, subnet 64. And look at the response: it cost one kobo, at today's rate, and it tells me which subnet answered." |
| 6 | 1:45 to 2:05 | Run the search curl; then the dashboard's "Usage by subnet" and "Recent requests" | "Search comes from a different subnet, Desearch, subnet 22. Same key, same wallet. The dashboard shows what I spent on each subnet, request by request." |
| 7 | 2:05 to 2:35 | Phone: the Claude app using Terreno to check the balance, then search | "Terreno is also an MCP server. Here is Claude on my phone, searching the web and calling a model, paying in naira from the same wallet." |
| 8 | 2:35 to 2:50 | Price table and cost calculator | "Every price is public, in naira, at a live market rate. A thousand requests a day on this model costs about twelve hundred naira a month." |
| 9 | 2:50 to 3:05 | Home page, closing banner | "Terreno is live today at terreno dot world, taking real naira and running on Bittensor. Start on solid ground." |

**Recording tips**

- Use a fresh browser window with no other tabs or bookmarks showing.
- Do the bank transfer for real. That moment is the proof.
- Create the key for the video, then revoke it afterwards, since it will be visible on screen.
- Keep the terminal font large (18pt or more).
