import Fastify, { type FastifyInstance } from "fastify";
import type { Config } from "./config.ts";
import type { Db } from "./db.ts";
import { registerApiRoutes } from "./routes/api.ts";
import { registerDashRoutes } from "./routes/dash.ts";
import { registerMcpRoutes } from "./routes/mcp.ts";
import { registerWebhookRoutes } from "./routes/webhooks.ts";

export function buildApp(db: Db, cfg: Config, opts: { logger?: boolean } = {}): FastifyInstance {
  const app = Fastify({
    logger: opts.logger ?? true,
    bodyLimit: 2 * 1024 * 1024,
    trustProxy: true,
  });

  app.get("/healthz", async () => {
    await db.query("SELECT 1");
    return { ok: true };
  });

  registerApiRoutes(app, db, cfg);
  registerDashRoutes(app, db, cfg);
  registerWebhookRoutes(app, db, cfg);
  registerMcpRoutes(app, db);

  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    const status = err.statusCode && err.statusCode < 500 ? err.statusCode : 500;
    if (status === 500) req.log.error(err);
    const message = status === 500 ? "Internal error." : err.message;
    if (req.url.startsWith("/v1/")) {
      return reply.status(status).send({ error: { message, type: "terreno_error", code: "error" } });
    }
    return reply.status(status).send({ error: message });
  });

  return app;
}
