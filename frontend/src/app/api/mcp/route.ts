import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authConfig, authError, verifyRequest } from "@/lib/mcp/auth";
import { createMcpServer } from "@/lib/mcp/server";

// MCP connector endpoint (spec 010). Streamable HTTP, stateless: a fresh
// server per request, so it runs on serverless functions. Read-only.

async function handle(req: Request) {
  const origin = (process.env.MCP_PUBLIC_URL ?? new URL(req.url).origin).replace(/\/$/, "");
  // With MCP_AUTH_ISSUER set, OAuth is required. Without it the connector is open and
  // read-only, like the dashboard itself, which has no login either (spec 010 §5).
  const cfg = authConfig(origin);
  let authInfo;
  if (cfg) {
    const auth = await verifyRequest(req, cfg);
    if (!auth.ok) return authError(cfg, auth);
    authInfo = auth.info;
  }

  const server = createMcpServer(origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req, { authInfo });
  } finally {
    // JSON responses are complete once returned, so the per-request server can close.
    void server.close();
  }
}

export { handle as DELETE, handle as GET, handle as POST };
