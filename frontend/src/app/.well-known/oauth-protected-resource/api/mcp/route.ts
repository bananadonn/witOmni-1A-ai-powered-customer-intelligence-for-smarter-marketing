import { authConfig, resourceMetadata } from "@/lib/mcp/auth";

// RFC 9728 Protected Resource Metadata for /api/mcp (spec 010 §5).
export async function GET(req: Request) {
  const cfg = authConfig(new URL(req.url).origin);
  if (!cfg) return new Response("Not found", { status: 404 });
  return Response.json(resourceMetadata(cfg), { headers: { "Access-Control-Allow-Origin": "*" } });
}
