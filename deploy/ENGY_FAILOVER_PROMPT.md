# Prompt for the server agent: switch on Engy (SN53) failover

Paste everything below the line to the agent that manages the Hetzner server. Replace `<ENGY KEY>` with the value of `FAILOVER_API_KEY` from your local `.env` first.

---

Update Terreno at `/opt/terreno` to the latest `main` and switch on chat failover to Engy (Bittensor subnet 53). Do not print any secret values in your replies.

1. Back up the env file: `cp /opt/terreno/.env /root/terreno-backup/.env.before-engy`.
2. `cd /opt/terreno && git pull --ff-only origin main`.
3. In `/opt/terreno/.env`, remove any existing lines that start with `FAILOVER_`, then add these four lines. Copy the `FAILOVER_MODEL_MAP` line exactly as it appears in `/opt/terreno/.env.example` (one line of JSON, no quotes around it).

   ```
   FAILOVER_NAME=engy
   FAILOVER_BASE_URL=https://api.engy.ai/v1
   FAILOVER_API_KEY=<ENGY KEY>
   FAILOVER_MODEL_MAP=<the line from .env.example>
   ```

4. Check that the compose files pass these four variables to the `gateway` service. `docker-compose.prod.yml` should already list them; if the server-only `docker-compose.server.yml` overrides the gateway's environment, make sure it does not drop them.
5. Rebuild and restart the gateway and web services the same way as the previous deploys (memory-capped build, then `up -d`). Leave Postgres and the proxy alone.
6. Verify, and report each result:
   - `curl -s https://terreno.world/healthz` returns ok.
   - `docker compose ... exec gateway printenv FAILOVER_NAME FAILOVER_BASE_URL` prints `engy` and the Engy URL, and `printenv FAILOVER_MODEL_MAP | head -c 40` starts with `{"deepseek-ai/`. Do not print `FAILOVER_API_KEY`; only report whether it is non-empty.
   - From inside the gateway container, `wget -qO- --header "Authorization: Bearer $FAILOVER_API_KEY" https://api.engy.ai/v1/models | head -c 80` returns JSON (this proves the key and the network path work).
   - `curl -s https://terreno.world/ | grep -c "SUBNET 53"` is at least 1.
   - The gateway log has no errors since the restart.

If anything fails, restore `/root/terreno-backup/.env.before-engy`, restart the gateway, and report what failed.
