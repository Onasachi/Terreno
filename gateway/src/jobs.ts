import type { FastifyBaseLogger } from "fastify";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { releaseStaleHolds } from "./ledger.ts";
import { reconcileBachs } from "./payments/bachs.ts";
import { refreshRate, syncChutesPrices } from "./pricing.ts";

const HOUR = 3_600_000;

/** Background work: hourly rate and price refresh, stale-hold release, daily Bachs reconciliation. */
export function startJobs(db: Db, cfg: Config, log: FastifyBaseLogger): () => void {
  const run = (name: string, fn: () => Promise<unknown>) => async () => {
    try {
      const out = await fn();
      log.info({ job: name, out }, "job ok");
    } catch (e) {
      log.error({ job: name, err: (e as Error).message }, "job failed");
    }
  };
  const rate = run("fx-rate", () => refreshRate(db, cfg));
  const prices = run("chutes-prices", () => syncChutesPrices(db, cfg));
  const holds = run("stale-holds", () => releaseStaleHolds(db));
  const reconcile = run("bachs-reconcile", () => reconcileBachs(db, cfg));

  void rate();
  void prices();
  void holds();
  void reconcile();
  const timers = [
    setInterval(rate, HOUR),
    setInterval(prices, HOUR),
    setInterval(holds, 5 * 60_000),
    setInterval(reconcile, 24 * HOUR),
  ];
  return () => timers.forEach(clearInterval);
}
