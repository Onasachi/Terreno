import type { NextConfig } from "next";
import path from "node:path";

// In development the gateway runs on its own port, so the same-origin paths are
// proxied to it here. In production Caddy routes these paths straight to the
// gateway and these rewrites are never reached.
const gateway = process.env.GATEWAY_URL ?? "http://localhost:8787";

const config: NextConfig = {
  output: "standalone",
  // The app lives in an npm workspace; trace from the repo root so the standalone build is complete.
  outputFileTracingRoot: path.join(__dirname, ".."),
  async rewrites() {
    return [
      { source: "/v1/:path*", destination: `${gateway}/v1/:path*` },
      { source: "/dash/:path*", destination: `${gateway}/dash/:path*` },
      { source: "/webhooks/:path*", destination: `${gateway}/webhooks/:path*` },
      { source: "/mcp", destination: `${gateway}/mcp` },
    ];
  },
};

export default config;
