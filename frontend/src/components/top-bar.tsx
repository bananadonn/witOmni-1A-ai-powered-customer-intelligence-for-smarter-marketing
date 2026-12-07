import Link from "next/link";
import { McpUrl } from "@/components/mcp-url";
import { getModelMetrics, getOverview } from "@/lib/data";
import { monthYear, pct } from "@/lib/format";

/** Top bar: home link, assistant, and a Settings panel with the essential model info. */
export async function TopBar() {
  const [overview, metrics] = await Promise.all([
    getOverview(),
    getModelMetrics(),
  ]);
  const rp = metrics.repeat_purchase;
  const scoring = rp.test_results.find((r) => r.model === rp.scoring_model);
  const mcpOn = Boolean(process.env.MCP_AUTH_ISSUER); // OAuth sign-in switched on

  return (
    <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between px-4 pt-8 md:px-8">
      <Link href="/" className="text-base font-semibold tracking-tight">
        Witomni
      </Link>
      <div className="flex items-center gap-1">
        <Link
          href="/assistant"
          className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-black transition-opacity hover:opacity-85"
        >
          Ask assistant
        </Link>
        <button
          type="button"
          popoverTarget="settings"
          className="rounded-full px-4 py-1.5 text-sm text-secondary hover:text-primary"
        >
          Settings
        </button>
      </div>

      {/* Native popover: opens and closes without any JavaScript. */}
      <div
        id="settings"
        popover="auto"
        className="m-0 ml-auto h-full max-h-none w-full max-w-sm overflow-y-auto border-l border-white/10 bg-[#0d0d0d]/95 p-8 text-sm text-primary backdrop-blur-xl backdrop:bg-black/50"
      >
        <h2 className="text-lg font-semibold">Settings</h2>

        <h3 className="mt-6 text-xs text-muted">Data</h3>
        <p className="mt-1">
          Purchases {monthYear(overview.data_range.start)} –{" "}
          {monthYear(overview.data_range.end)}. Predictions made as of{" "}
          {overview.scored_as_of} for the next 90 days.
        </p>

        {scoring?.precision != null && (
          <>
            <h3 className="mt-6 text-xs text-muted">Accuracy</h3>
            <p className="mt-1">
              When we say a customer is likely to buy again, we&apos;re right{" "}
              {pct(scoring.precision)} of the time. Use scores to rank
              customers, not as exact chances.
            </p>
          </>
        )}

        <h3 className="mt-6 text-xs text-muted">Limitations</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-secondary">
          {metrics.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>

        <h3 className="mt-6 text-xs text-muted">Connect your own AI (MCP)</h3>
        <p className="mt-1 text-secondary">
          Let Claude or another AI app look up this dashboard&apos;s data
          itself. It can only read, and it runs on your AI app&apos;s account.
        </p>
        <McpUrl />
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-secondary">
          <li>
            <span className="text-primary">Claude:</span> Settings → Connectors
            → Add custom connector. Paste the URL above{mcpOn ? ", then sign in with your team account" : ""}.
          </li>
          <li>
            <span className="text-primary">Claude Code:</span>{" "}
            <code className="text-xs text-primary">
              claude mcp add --transport http witomni &lt;URL&gt;
            </code>
            {mcpOn ? (
              <>
                , then run <code className="text-xs text-primary">/mcp</code> to sign in.
              </>
            ) : (
              "."
            )}
          </li>
          <li>
            <span className="text-primary">Other apps:</span> add it as a remote
            MCP server (HTTP){mcpOn ? " with OAuth sign-in" : ""}.
          </li>
        </ol>
        <p className="mt-3 text-xs text-muted">
          {mcpOn
            ? "Only team members on the sign-in allowlist can connect."
            : "No sign-in needed: like this dashboard, the connector is public and read-only."}
        </p>
      </div>
    </header>
  );
}
