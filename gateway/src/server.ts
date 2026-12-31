import { buildApp } from "./app.ts";
import { loadConfig } from "./config.ts";
import { createDb, migrate } from "./db.ts";
import { startJobs } from "./jobs.ts";

const cfg = loadConfig();
const db = createDb(cfg.databaseUrl);
await migrate(db);

const app = buildApp(db, cfg);
const stopJobs = cfg.runJobs ? startJobs(db, cfg, app.log) : () => {};

for (const [name, value] of [
  ["CHUTES_API_KEY", cfg.chutes.apiKey],
  ["DESEARCH_API_KEY", cfg.desearch.apiKey],
  ["BACHS_API_KEY", cfg.bachs.apiKey],
  ["BACHS_WEBHOOK_SECRET", cfg.bachs.webhookSecret],
  ["FAILOVER_BASE_URL", cfg.failover.baseUrl],
] as const) {
  if (!value) app.log.warn(`${name} is not set; the feature that needs it is off`);
}

await app.listen({ port: cfg.port, host: "0.0.0.0" });

const shutdown = async () => {
  stopJobs();
  await app.close();
  await db.end();
  process.exit(0);
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
