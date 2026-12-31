# Terreno

An OpenAI-compatible API that developers in Nigeria pay for in naira. Every request is served by a Bittensor subnet: chat by Chutes (SN64) with a failover subnet, search by Desearch (SN22).

A developer tops up a naira wallet by bank transfer, creates an API key, and points existing OpenAI-style code at the Terreno base URL. The gateway checks the balance, routes the request to a subnet, and charges the wallet for what was used.

## Layout

| Path | What it is |
| --- | --- |
| `gateway/` | Fastify service: public API, ledger, pricing, subnet adapters, payments, dashboard API |
| `web/` | Next.js app: landing page, quickstart docs, dashboard |
| `deploy/Caddyfile` | TLS and routing for the production server |
| `deploy/AGENT_DEPLOY_PROMPT.md` | A ready-made prompt for an agent that deploys the stack on a server |
| `docker-compose.yml` | Postgres for local development (port 5544) |
| `docker-compose.prod.yml` | The whole stack for one server |

## Run it locally

Needs Node 22 or newer and Docker.

```sh
npm install
npm run db:up                      # Postgres on localhost:5544
cp .env.example gateway/.env       # fill in the upstream keys you have
npm run dev:gateway                # http://localhost:8787, applies the schema on boot
npm run dev:web                    # http://localhost:3100, proxies /v1 and /dash to the gateway
npm test                           # gateway test suite (uses a throwaway terreno_test database)
```

To try the whole product without real keys or money, run `npx tsx gateway/scripts/mock-upstreams.ts` and start the gateway with the env it prints. It stands in for Chutes, a failover subnet, Desearch, the rate feed and Bachs, including a fake checkout page whose Pay button sends a signed webhook.

With no keys at all the gateway still starts: it loads the live Chutes price list and the exchange rate, and sign-up, keys and the dashboard work. Each feature switches on when its key is set.

## Public API

| Endpoint | Purpose | Served by |
| --- | --- | --- |
| `POST /v1/chat/completions` | OpenAI-style chat, streaming and non-streaming | Chutes, then the failover subnet |
| `GET /v1/models` | Models with their naira price per million tokens | Price table |
| `POST /v1/search` | Web search with sources | Desearch |
| `GET /v1/balance` | Wallet balance in naira | Ledger |
| `GET /v1/usage` | Per-request log: subnet, model, tokens, cost | Request log |

Authenticate with `Authorization: Bearer trn_...`.

## MCP server

`POST /mcp` is a Model Context Protocol server (Streamable HTTP, stateless, JSON responses) that takes the same API key. Its tools, `terreno_chat`, `terreno_search`, `terreno_models`, `terreno_balance` and `terreno_usage`, run the same `/v1` routes internally, so an agent's calls are held, charged and limited exactly like HTTP calls and draw on the same wallet.

```sh
claude mcp add --transport http terreno https://<your domain>/mcp --header "Authorization: Bearer trn_..."
```

## How a request is billed

1. The key is hashed and looked up, with its wallet and spend limit.
2. The worst-case cost is worked out from the prompt size and `max_tokens`, and held on the wallet. If the balance is short the caller gets HTTP 402. If the key's spend limit would be passed, HTTP 403.
3. The request goes to Chutes. On a timeout, 429 or 5xx before the first token, it is retried once on the failover subnet (for models listed in `FAILOVER_MODEL_MAP`).
4. The response is streamed through. Token usage is read from the final chunk; when the subnet omits it, tokens are estimated from the text and the request is flagged `usage_estimated`.
5. The cost is converted to naira at the rate frozen in step 2, the hold is released and the charge is written. The charge never exceeds the hold.
6. The request is logged with the subnet that served it, latency and cost.

Price rule: `naira price = upstream USD cost x USD/NGN rate x (1 + margin)`, rounded up to one kobo. The rate and the Chutes price list refresh hourly.

## Money

- Every amount is an integer number of kobo. Decimal strings exist only at the edges (`gateway/src/money.ts`).
- `ledger_entries` is double entry and immutable (a trigger refuses updates and deletes). Each transaction's rows sum to zero, and a wallet's balance equals the sum of its rows. `auditLedger()` checks both.
- A hold and a settle each run in one database transaction and take row locks in the same order, so concurrent requests can neither overspend a wallet nor deadlock.
- If the gateway dies mid-request, the hold is released without a charge after 15 minutes.

## Naira top-ups (Bachs)

The dashboard creates a Bachs checkout session limited to bank transfer for each top-up. The wallet is credited when the `collection.succeeded` webhook arrives at `POST /webhooks/bachs`.

- The signature (`X-Bachs-Signature-V2`, HMAC-SHA256 over `{timestamp}.{raw body}`, 5-minute window) is verified against the raw bytes before parsing.
- A credit happens once per checkout: the event id is unique in `webhook_events`, and the top-up row's status guards the credit itself.
- `BACHS_CREDIT_POLICY=amount` credits what the user paid and absorbs the Bachs fee; `settlement` credits what Bachs settles. Either way the credit is capped at what Bachs collected.
- A daily job lists succeeded payments and credits any checkout whose webhook was missed.
- A transfer that matches no checkout is stored in `webhook_events` with outcome `unmatched` for manual handling.

To go live: set `BACHS_BASE_URL=https://api.bachs.io`, a live key, and add a webhook endpoint in the Bachs Developer Portal pointing at `https://<your domain>/webhooks/bachs`, then copy its signing secret into `BACHS_WEBHOOK_SECRET`.

## Stablecoin deposits

Optional. Set `STABLECOIN_RPC_URL`, `STABLECOIN_TREASURY` and `STABLECOIN_TOKENS`. A user links the address they send from, sends a listed token to the treasury, then pastes the transaction hash. The gateway reads the receipt, checks the token, recipient, sender and confirmations, and credits each transfer once. An address can be linked to one account only.

## Deploy to a server

The production compose file runs Postgres, the gateway, the web app and Caddy (automatic HTTPS) on one machine.

1. Point a DNS A record for your domain at the server.
2. On the server, with Docker installed:

   ```sh
   git clone <this repo> terreno && cd terreno
   cp .env.example .env        # set DOMAIN, POSTGRES_PASSWORD and the upstream keys
   docker compose -f docker-compose.prod.yml --env-file .env up -d --build
   ```

3. Check `https://<domain>/healthz` and `https://<domain>/v1/models`.

If the server already runs a reverse proxy on ports 80 and 443, remove the `caddy` service and route `/v1/*`, `/dash/*`, `/webhooks/*`, `/mcp` and `/healthz` to `gateway:8787` and everything else to `web:3100`. Turn response buffering off for `/v1/*` so streaming works.

Update with `git pull && docker compose -f docker-compose.prod.yml --env-file .env up -d --build`. The schema is applied on boot.

## Not built yet

- Email verification and password reset.
- A third inference subnet is not wired by name: the failover adapter takes any OpenAI-compatible endpoint through `FAILOVER_*`.
