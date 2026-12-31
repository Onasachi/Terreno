# Prompt for the agent on the Hetzner server

Fill in the domain, then paste everything below the line to the agent.

---

Deploy the Terreno stack on this server and prove it works. Do not change application code; if something in the repo looks wrong, stop and report it.

**Values**

- Repository: `https://github.com/Onasachi/Terreno.git`
- Domain: `<DOMAIN>` (its DNS A record must already point at this server's public IP)
- Install directory: `/opt/terreno`

**What Terreno is**

A naira-billed, OpenAI-compatible API gateway. The repo ships a production Docker Compose file, `docker-compose.prod.yml`, with four services: `db` (Postgres 17), `gateway` (Node, port 8787), `web` (Next.js, port 3100) and `caddy` (ports 80 and 443, automatic HTTPS). Caddy sends `/v1/*`, `/dash/*`, `/webhooks/*` and `/healthz` to the gateway and everything else to the web app. The gateway applies its own database schema on boot. `README.md` has the details.

**Before you change anything, check and report**

1. `dig +short <DOMAIN>` matches this server's public IP. If it does not, stop: Caddy cannot get a certificate.
2. What is listening on ports 80 and 443 (`ss -ltnp`). If another web server or proxy already owns them, stop and tell me what it is. Do not stop, reconfigure or remove existing services, containers, volumes or firewall rules without asking me first.
3. Docker Engine and the Compose plugin are installed (`docker compose version`). If not, install them from Docker's official apt repository.
4. Free disk space and memory (`df -h /`, `free -m`). The web image build needs about 2 GB of RAM; if the server has less, add a 2 GB swap file and tell me you did.

**Steps**

1. Clone the repository to `/opt/terreno`. If the directory already exists, `git pull` instead.
2. Create `/opt/terreno/.env` from `.env.example`, with file mode `600`:
   - `DOMAIN=<DOMAIN>`
   - `POSTGRES_PASSWORD=` a new random value from `openssl rand -hex 24`. If `.env` already exists, keep its `POSTGRES_PASSWORD`: changing it locks the gateway out of the existing database.
   - Leave `CHUTES_API_KEY`, `FAILOVER_*`, `DESEARCH_API_KEY`, `BACHS_API_KEY`, `BACHS_WEBHOOK_SECRET` and `STABLECOIN_*` empty unless I give you values. I will add those keys myself. Never print the contents of `.env` or any secret in your output.
3. If a firewall is active (`ufw status`), allow 80/tcp and 443/tcp. Leave SSH as it is.
4. Build and start:
   `cd /opt/terreno && docker compose -f docker-compose.prod.yml --env-file .env up -d --build`
5. Wait until all four containers are running and `db` is healthy (`docker compose -f docker-compose.prod.yml ps`).

**Verify, and show me the output of each**

1. `curl -sS https://<DOMAIN>/healthz` returns `{"ok":true}` over a valid certificate.
2. `curl -sS https://<DOMAIN>/v1/models | head -c 400` returns JSON with a `rate` object and a `data` list of models with naira prices. This works with no keys set, because the price list and exchange rate are public.
3. `curl -sS -o /dev/null -w '%{http_code}\n' https://<DOMAIN>/` and the same for `/docs`, `/signup` and `/dashboard` each return `200`.
4. `curl -sS -o /dev/null -w '%{http_code}\n' -X POST https://<DOMAIN>/webhooks/bachs -H 'content-type: application/json' -d '{}'` returns `400` (unsigned webhooks are refused).
5. `curl -sS -o /dev/null -w '%{http_code}\n' https://<DOMAIN>/v1/balance` returns `401`.
6. `docker compose -f docker-compose.prod.yml logs --tail 40 gateway` shows `Server listening` and `job ok` lines for `fx-rate` and `chutes-prices`. Warnings that a key "is not set" are expected until I add keys.
7. Postgres is not reachable from outside: port 5432 does not appear in `ss -ltnp` on a public address.

**If something fails**

- Certificate errors: check `docker compose -f docker-compose.prod.yml logs caddy`. The usual causes are DNS not pointing here or port 80 blocked.
- Build killed or out of memory: add swap as above and rebuild.
- `gateway` restarting: read its logs. A database authentication error means `POSTGRES_PASSWORD` no longer matches the existing `pgdata` volume. Do not delete the volume; tell me.
- Do not run `docker compose down -v`, `docker volume rm` or `docker system prune`. They can destroy the ledger database.

**Report back**

The check results from "Before you change anything", the output of the seven verification steps, anything you installed or changed on the server outside `/opt/terreno`, and anything that did not work.

**Afterwards, for reference (do not do these now)**

- When keys are added to `.env`, apply them with `docker compose -f docker-compose.prod.yml --env-file .env up -d` (this recreates the gateway).
- The Bachs webhook endpoint to register is `https://<DOMAIN>/webhooks/bachs`.
- To update: `git pull && docker compose -f docker-compose.prod.yml --env-file .env up -d --build`.
