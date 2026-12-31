import type { FastifyInstance } from "fastify";
import { authenticateKey } from "../auth.ts";
import type { Db } from "../db.ts";

// A Model Context Protocol server over Streamable HTTP, at POST /mcp.
// It is stateless: every request carries the caller's Terreno key and gets a
// plain JSON response. Each tool runs the same /v1 route an HTTP caller would
// use, so holds, charges and limits are identical and come from one wallet.

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER_INFO = { name: "terreno", title: "Terreno", version: "0.1.0" };
const INSTRUCTIONS =
  "Terreno gives you chat models and web search served by Bittensor subnets, paid from a prepaid naira (NGN) wallet. " +
  "Every chat and search call costs money from that wallet; the cost is reported in each result. " +
  "Call terreno_models to pick a model id and see prices, and terreno_balance to see what is left.";

interface Tool {
  name: string;
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  annotations: Record<string, unknown>;
}

const TOOLS: Tool[] = [
  {
    name: "terreno_chat",
    title: "Chat completion",
    description:
      "Send a prompt to a chat model served by a Bittensor subnet (Chutes, with failover). Costs naira from the wallet; the result reports the cost and which subnet answered. Use terreno_models for valid model ids.",
    inputSchema: {
      type: "object",
      properties: {
        model: { type: "string", description: "Model id from terreno_models." },
        prompt: { type: "string", description: "The user message. Use this or `messages`." },
        system: { type: "string", description: "Optional system instruction, used with `prompt`." },
        messages: {
          type: "array",
          description: "Full OpenAI-style message list, instead of `prompt`.",
          items: {
            type: "object",
            properties: { role: { type: "string" }, content: { type: "string" } },
            required: ["role", "content"],
          },
        },
        max_tokens: {
          type: "integer",
          minimum: 1,
          description: "Upper bound on reply tokens. The wallet must cover this worst case. Default 1024.",
        },
        temperature: { type: "number" },
      },
      required: ["model"],
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  {
    name: "terreno_search",
    title: "Web search",
    description:
      "Search the web through Desearch (Bittensor SN22). Returns titles, URLs and snippets. Costs naira from the wallet; billed in steps of 10, 15 or 20 results.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string" },
        count: { type: "integer", minimum: 1, maximum: 20, description: "Results wanted. Default 10." },
        summary: { type: "boolean", description: "Also return a short answer with citations." },
        full_text: { type: "boolean", description: "Return whole snippets instead of the first 500 characters." },
      },
      required: ["query"],
    },
    annotations: { readOnlyHint: false, openWorldHint: true },
  },
  {
    name: "terreno_models",
    title: "List models and prices",
    description: "List chat models with their naira price per million input and output tokens. Free.",
    inputSchema: {
      type: "object",
      properties: { filter: { type: "string", description: "Only models whose id contains this text." } },
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "terreno_balance",
    title: "Wallet balance",
    description: "Show the naira wallet balance, including any amount held by requests in progress. Free.",
    inputSchema: { type: "object", properties: {} },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "terreno_usage",
    title: "Recent usage",
    description: "List recent requests with subnet, tokens, cost and latency. Free.",
    inputSchema: {
      type: "object",
      properties: { limit: { type: "integer", minimum: 1, maximum: 50, description: "Default 10." } },
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

interface RpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, any>;
}

const rpcError = (id: RpcRequest["id"], code: number, message: string) => ({
  jsonrpc: "2.0",
  id: id ?? null,
  error: { code, message },
});
const toolText = (text: string, isError = false) => ({ content: [{ type: "text", text }], isError });

export function registerMcpRoutes(app: FastifyInstance, db: Db) {
  /** Run one of our own /v1 routes with the caller's key. */
  async function v1(auth: string, method: "GET" | "POST", url: string, payload?: unknown) {
    const res = await app.inject({
      method,
      url,
      headers: { authorization: auth, ...(payload ? { "content-type": "application/json" } : {}) },
      payload: payload ? JSON.stringify(payload) : undefined,
    });
    let body: any = null;
    try {
      body = JSON.parse(res.body);
    } catch {
      /* leave null */
    }
    return { status: res.statusCode, body };
  }

  const failure = (r: { status: number; body: any }) =>
    toolText(r.body?.error?.message ?? `Request failed with status ${r.status}.`, true);

  async function callTool(auth: string, name: string, args: Record<string, any>) {
    switch (name) {
      case "terreno_chat": {
        let messages = args.messages;
        if (!Array.isArray(messages)) {
          if (typeof args.prompt !== "string" || !args.prompt) {
            return toolText("Give either `prompt` or `messages`.", true);
          }
          messages = [
            ...(typeof args.system === "string" && args.system ? [{ role: "system", content: args.system }] : []),
            { role: "user", content: args.prompt },
          ];
        }
        const body: Record<string, unknown> = { model: args.model, messages };
        if (args.max_tokens !== undefined) body.max_tokens = args.max_tokens;
        if (typeof args.temperature === "number") body.temperature = args.temperature;
        const r = await v1(auth, "POST", "/v1/chat/completions", body);
        if (r.status !== 200) return failure(r);
        const choice = r.body.choices?.[0];
        const t = r.body.terreno ?? {};
        const note =
          `[Terreno: ₦${t.cost_ngn} via ${t.subnet}${t.failed_over ? " (failover)" : ""}` +
          `${choice?.finish_reason === "length" ? "; reply was cut off at max_tokens" : ""}]`;
        return {
          ...toolText(`${choice?.message?.content ?? ""}\n\n${note}`),
          structuredContent: {
            reply: choice?.message?.content ?? "",
            finish_reason: choice?.finish_reason ?? null,
            usage: r.body.usage ?? null,
            cost_ngn: t.cost_ngn,
            subnet: t.subnet,
            failed_over: t.failed_over ?? false,
          },
        };
      }
      case "terreno_search": {
        const r = await v1(auth, "POST", "/v1/search", {
          query: args.query,
          count: args.count,
          summary: args.summary === true,
        });
        if (r.status !== 200) return failure(r);
        const results = (r.body.results as any[]).map((x) => ({
          ...x,
          snippet: args.full_text || x.snippet.length <= 500 ? x.snippet : `${x.snippet.slice(0, 500)}…`,
        }));
        const lines = results.map((x, i) => `${i + 1}. ${x.title}\n   ${x.url}\n   ${x.snippet.replace(/\s+/g, " ")}`);
        const summary = r.body.summary?.text ? `Summary: ${r.body.summary.text}\n\n` : "";
        return {
          ...toolText(`${summary}${lines.join("\n\n")}\n\n[Terreno: ₦${r.body.terreno.cost_ngn} via desearch]`),
          structuredContent: { results, summary: r.body.summary, cost_ngn: r.body.terreno.cost_ngn },
        };
      }
      case "terreno_models": {
        const r = await v1(auth, "GET", "/v1/models");
        if (r.status !== 200) return failure(r);
        const f = typeof args.filter === "string" ? args.filter.toLowerCase() : "";
        const models = (r.body.data as any[])
          .filter((m) => m.id.toLowerCase().includes(f))
          .map((m) => ({
            id: m.id,
            subnet: m.owned_by,
            context_length: m.context_length,
            input_ngn_per_million: m.pricing.input_per_million_tokens,
            output_ngn_per_million: m.pricing.output_per_million_tokens,
          }));
        const lines = models.map(
          (m) => `${m.id} — in ₦${m.input_ngn_per_million}, out ₦${m.output_ngn_per_million} per 1M tokens`,
        );
        return {
          ...toolText(`${models.length} models (₦${r.body.rate.usd_ngn} per US dollar):\n${lines.join("\n")}`),
          structuredContent: { rate: r.body.rate, models },
        };
      }
      case "terreno_balance": {
        const r = await v1(auth, "GET", "/v1/balance");
        if (r.status !== 200) return failure(r);
        return {
          ...toolText(`Available: ₦${r.body.available} (balance ₦${r.body.balance}, held ₦${r.body.held})`),
          structuredContent: r.body,
        };
      }
      case "terreno_usage": {
        const limit = Number.isInteger(args.limit) ? Math.min(Math.max(args.limit, 1), 50) : 10;
        const r = await v1(auth, "GET", `/v1/usage?limit=${limit}`);
        if (r.status !== 200) return failure(r);
        const rows = r.body.data as any[];
        const lines = rows.map(
          (x) =>
            `${x.created_at} ${x.endpoint} ${x.model ?? ""} via ${x.subnet ?? "none"}: ` +
            `${x.status === "settled" ? `₦${x.cost_ngn}` : "not charged"}` +
            `${x.tokens_in === null ? "" : `, ${x.tokens_in} in / ${x.tokens_out} out`}`,
        );
        return {
          ...toolText(rows.length ? lines.join("\n") : "No requests yet."),
          structuredContent: { requests: rows },
        };
      }
      default:
        return null;
    }
  }

  async function handle(auth: string, msg: RpcRequest): Promise<object | null> {
    const isNotification = msg.id === undefined || msg.id === null;
    if (msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
      return rpcError(msg.id, -32600, "Invalid JSON-RPC request.");
    }
    if (isNotification) return null; // notifications/initialized, cancellations: nothing to answer
    const ok = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id, result });
    switch (msg.method) {
      case "initialize": {
        const asked = msg.params?.protocolVersion;
        return ok({
          protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        });
      }
      case "ping":
        return ok({});
      case "tools/list":
        return ok({ tools: TOOLS });
      case "tools/call": {
        const name = msg.params?.name;
        const args = msg.params?.arguments ?? {};
        if (typeof name !== "string" || typeof args !== "object") {
          return rpcError(msg.id, -32602, "tools/call needs `name` and `arguments`.");
        }
        const result = await callTool(auth, name, args);
        return result ? ok(result) : rpcError(msg.id, -32602, `Unknown tool: ${name}`);
      }
      default:
        return rpcError(msg.id, -32601, `Method not found: ${msg.method}`);
    }
  }

  app.post("/mcp", async (req, reply) => {
    const key = await authenticateKey(db, req);
    if (!key) {
      return reply
        .status(401)
        .header("www-authenticate", 'Bearer realm="terreno"')
        .send(rpcError(null, -32001, "Send your Terreno API key as `Authorization: Bearer trn_...`."));
    }
    const auth = req.headers.authorization as string;
    const body = req.body as RpcRequest | RpcRequest[] | null;
    if (!body || typeof body !== "object") return reply.status(400).send(rpcError(null, -32700, "Parse error."));

    if (Array.isArray(body)) {
      const out = (await Promise.all(body.map((m) => handle(auth, m)))).filter(Boolean);
      return out.length ? reply.send(out) : reply.status(202).send();
    }
    const out = await handle(auth, body);
    return out ? reply.send(out) : reply.status(202).send();
  });

  // No server-initiated stream and no sessions to end.
  const notAllowed = async (_req: unknown, reply: any) =>
    reply.status(405).header("allow", "POST").send(rpcError(null, -32000, "Use POST."));
  app.get("/mcp", notAllowed);
  app.delete("/mcp", notAllowed);
}
