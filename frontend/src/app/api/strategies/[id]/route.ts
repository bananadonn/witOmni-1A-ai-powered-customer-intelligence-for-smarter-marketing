import { StrategyError, updateStrategy } from "@/lib/strategies-service";
import { deleteStrategy, getStrategy } from "@/lib/strategy-store";

// One shared strategy: read, edit, delete. Open for the demo.

function fail(err: unknown) {
  if (err instanceof StrategyError) return Response.json({ error: err.message }, { status: err.status });
  console.error("[strategies]", err);
  return Response.json({ error: "Couldn't save the strategy. Try again." }, { status: 500 });
}

export async function GET(_req: Request, { params }: RouteContext<"/api/strategies/[id]">) {
  const strategy = await getStrategy((await params).id);
  if (!strategy) return Response.json({ error: "No strategy with that id." }, { status: 404 });
  return Response.json({ strategy }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request, { params }: RouteContext<"/api/strategies/[id]">) {
  try {
    const { body } = await req.json();
    return Response.json({ strategy: await updateStrategy((await params).id, body) });
  } catch (err) {
    return fail(err);
  }
}

export async function DELETE(_req: Request, { params }: RouteContext<"/api/strategies/[id]">) {
  try {
    await deleteStrategy((await params).id);
    return new Response(null, { status: 204 });
  } catch (err) {
    return fail(err);
  }
}
