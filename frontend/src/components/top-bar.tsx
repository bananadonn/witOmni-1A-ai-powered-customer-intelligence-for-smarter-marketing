import Link from "next/link";
import { getModelMetrics, getOverview } from "@/lib/data";
import { monthYear, pct } from "@/lib/format";

/** Top bar: home link, assistant, and a Settings panel with the essential model info. */
export async function TopBar() {
  const [overview, metrics] = await Promise.all([getOverview(), getModelMetrics()]);
  const rp = metrics.repeat_purchase;
  const scoring = rp.test_results.find((r) => r.model === rp.scoring_model);

  return (
    <header className="mx-auto flex w-full max-w-[1200px] items-center justify-between px-4 pt-8 md:px-8">
      <Link href="/" className="text-base font-semibold tracking-tight">
        Witomni
      </Link>
      <div className="flex items-center gap-1">
        <Link href="/assistant" className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-black transition-opacity hover:opacity-85">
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
        className="m-0 ml-auto h-full max-h-none w-full max-w-sm border-l border-white/10 bg-[#0d0d0d]/95 p-8 text-sm text-primary backdrop-blur-xl backdrop:bg-black/50"
      >
        <h2 className="text-lg font-semibold">Settings</h2>

        <h3 className="mt-6 text-xs text-muted">Data</h3>
        <p className="mt-1">
          Purchases {monthYear(overview.data_range.start)} – {monthYear(overview.data_range.end)}. Predictions
          made as of {overview.scored_as_of} for the next 90 days.
        </p>

        {scoring?.precision != null && (
          <>
            <h3 className="mt-6 text-xs text-muted">Accuracy</h3>
            <p className="mt-1">
              When we say a customer is likely to buy again, we&apos;re right {pct(scoring.precision)} of the time.
              Use scores to rank customers, not as exact chances.
            </p>
          </>
        )}

        <h3 className="mt-6 text-xs text-muted">Limitations</h3>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-secondary">
          {metrics.limitations.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </div>
    </header>
  );
}
