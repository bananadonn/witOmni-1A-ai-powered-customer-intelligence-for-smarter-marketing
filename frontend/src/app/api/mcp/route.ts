import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createMcpServer } from "@/lib/mcp/server";

// MCP connector endpoint (spec 010). Streamable HTTP, stateless: a fresh server
// per request, so it runs on serverless functions. Read-only and open, like the
// dashboard itself, which has no login either.

async function handle(req: Request) {
  const origin = (process.env.MCP_PUBLIC_URL ?? new URL(req.url).origin).replace(/\/$/, "");
  const server = createMcpServer(origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    // JSON responses are complete once returned, so the per-request server can close.
    void server.close();
  }
}

export { handle as DELETE, handle as GET, handle as POST };
