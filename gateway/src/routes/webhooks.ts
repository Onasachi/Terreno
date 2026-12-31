import type { FastifyInstance } from "fastify";
import type { Config } from "../config.ts";
import type { Db } from "../db.ts";
import { handleBachsEvent, verifyBachsSignature, type BachsEvent } from "../payments/bachs.ts";

export function registerWebhookRoutes(app: FastifyInstance, db: Db, cfg: Config) {
  // Encapsulated so only this route receives the body as raw bytes: the
  // signature covers the exact bytes Bachs sent, before any JSON parsing.
  app.register(async (scope) => {
    scope.addContentTypeParser("application/json", { parseAs: "buffer" }, (_req, body, done) => done(null, body));

    scope.post("/webhooks/bachs", async (req, reply) => {
      const raw = req.body as Buffer;
      if (!Buffer.isBuffer(raw) || !verifyBachsSignature(raw, req.headers, cfg.bachs.webhookSecret)) {
        return reply.status(400).send({ error: "bad signature" }); // 4xx: Bachs will not retry
      }
      let ev: BachsEvent;
      try {
        ev = JSON.parse(raw.toString("utf8")) as BachsEvent;
      } catch {
        return reply.status(400).send({ error: "bad json" });
      }
      if (typeof ev.id !== "string" || typeof ev.type !== "string") {
        return reply.status(400).send({ error: "bad event" });
      }
      // A thrown error becomes a 500, which Bachs retries.
      const outcome = await handleBachsEvent(db, cfg, ev);
      if (outcome === "unmatched") req.log.warn({ event: ev.id }, "Bachs collection matched no top-up");
      return { received: true, outcome };
    });
  });
}
