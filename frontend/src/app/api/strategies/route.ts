import type { SubjectKind } from "@/lib/assistant/insights";
import { createStrategy, StrategyError } from "@/lib/strategies-service";
import { listStrategies } from "@/lib/strategy-store";

// Shared strategies: list (optionally for one segment / category) and create. Open for the demo.

const kindOf = (v: unknown): SubjectKind | undefined => (v === "segment" || v === "category" ? v : undefined);

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const strategies = await listStrategies({ kind: kindOf(q.get("kind")), slug: q.get("slug") ?? undefined });
  return Response.json({ strategies }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  let body: { kind?: unknown; slug?: unknown; body?: unknown; check?: string[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request." }, { status: 400 });
  }
  const kind = kindOf(body.kind);
  if (!kind || typeof body.slug !== "string") return Response.json({ error: "Say which segment or category." }, { status: 400 });
  try {
    const strategy = await createStrategy({ kind, slug: body.slug, body: body.body, check: body.check, source: "dashboard" });
    return Response.json({ strategy }, { status: 201 });
  } catch (err) {
    if (err instanceof StrategyError) return Response.json({ error: err.message }, { status: err.status });
    console.error("[strategies]", err);
    return Response.json({ error: "Couldn't save the strategy. Try again." }, { status: 500 });
  }
}
