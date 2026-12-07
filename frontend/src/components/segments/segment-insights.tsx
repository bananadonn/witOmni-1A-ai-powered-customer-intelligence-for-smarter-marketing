"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import type { InsightSlot, InsightsResult, SubjectKind } from "@/lib/assistant/insights";
import { dayMonth } from "@/lib/format";

// Saved per segment in this browser: the current insights, plus a history of every
// generation (newest first, capped) so earlier versions can be viewed or restored.
// `id` is the segment slug (the original keys, so saved segment insights survive)
// or "category:<slug>".
const keyFor = (id: string) => `witomni-insights:v2:${id}`;
const historyKeyFor = (id: string) => `witomni-insights-history:v1:${id}`;
const storageId = (kind: SubjectKind, slug: string) => (kind === "category" ? `category:${slug}` : slug);
const HISTORY_MAX = 20;
const CHANGED = "witomni-insights-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

function readHistory(id: string): InsightsResult[] {
  try {
    return JSON.parse(localStorage.getItem(historyKeyFor(id)) ?? "[]") as InsightsResult[];
  } catch {
    return [];
  }
}

/** Make `result` the current insights; new generations are also added to the history. */
function save(id: string, result: InsightsResult, { addToHistory }: { addToHistory: boolean }) {
  if (addToHistory) {
    const history = readHistory(id);
    // Insights saved before history existed: keep them as the first history entry.
    const current = localStorage.getItem(keyFor(id));
    if (current && history.length === 0) history.push(JSON.parse(current) as InsightsResult);
    const next = [result, ...history.filter((h) => h.generatedAt !== result.generatedAt)].slice(0, HISTORY_MAX);
    localStorage.setItem(historyKeyFor(id), JSON.stringify(next));
  }
  localStorage.setItem(keyFor(id), JSON.stringify(result));
  window.dispatchEvent(new Event(CHANGED));
}

const when = (iso: string) => `${dayMonth(iso, true)}, ${iso.slice(11, 16)}`;

/**
 * Insights tab (005): two fixed sections whose data tables always show, from the
 * dashboard's files; generated insights are listed below them and saved until regenerated.
 */
export function SegmentInsights({
  slug,
  kind = "segment",
  name,
  dataVersion,
  slots,
}: {
  slug: string;
  kind?: SubjectKind;
  name: string;
  dataVersion: string;
  slots: InsightSlot[];
}) {
  const id = storageId(kind, slug);
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(keyFor(id)),
    () => null,
  );
  const saved = useMemo(() => {
    try {
      return raw ? (JSON.parse(raw) as InsightsResult) : null;
    } catch {
      return null;
    }
  }, [raw]);
  const rawHistory = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(historyKeyFor(id)),
    () => null,
  );
  const history = useMemo(() => {
    try {
      return rawHistory ? (JSON.parse(rawHistory) as InsightsResult[]) : [];
    } catch {
      return [];
    }
  }, [rawHistory]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showHistory, setShowHistory] = useState(false);
  const [openEntry, setOpenEntry] = useState<string | null>(null);

  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, slug }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't generate insights right now.");
      save(id, body as InsightsResult, { addToHistory: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't generate insights right now.");
    } finally {
      setBusy(false);
    }
  };

  const stale = saved && saved.dataVersion !== dataVersion;

  return (
    <div>
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
        {slots.map((slot) => (
            <section key={slot.key} aria-label={slot.title} className="border-t border-white/[0.08] pt-5">
              <h3 className="text-sm font-medium">{slot.title}</h3>

              <table className="mt-3 w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="pb-1.5 font-normal" />
                    {slot.columns.map((c) => (
                      <th key={c} className="pb-1.5 text-right font-normal">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {slot.rows.map((r) => (
                    <tr key={r.label} className="border-t border-white/[0.05]">
                      <td className="py-1.5 text-secondary">{r.label}</td>
                      {r.values.map((v, i) => (
                        <td key={i} className={`py-1.5 text-right tabular-nums ${i === 0 ? "text-primary" : "text-secondary"}`}>
                          {v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {slot.note && <p className="mt-2 text-xs text-secondary">{slot.note}</p>}
              <p className="mt-2 text-[11px] text-muted">From {slot.source}</p>
            </section>
        ))}
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-5">
        <p className="text-sm text-muted" aria-live="polite">
          {busy
            ? `Reading the ${name} data…`
            : saved
              ? `Insights generated ${when(saved.generatedAt)}`
              : "Generate written insights from the data above."}
        </p>
        <div className="flex items-center gap-2">
          {history.length > 0 && (
            <button
              type="button"
              aria-expanded={showHistory}
              onClick={() => setShowHistory((s) => !s)}
              className="rounded-full px-4 py-1.5 text-sm text-secondary hover:text-primary"
            >
              History ({history.length})
            </button>
          )}
          <button
            type="button"
            onClick={generate}
            disabled={busy}
            className="rounded-full bg-white px-4 py-1.5 text-sm font-medium text-black transition-opacity hover:opacity-85 disabled:opacity-50"
          >
            {busy ? "Generating…" : saved ? "Regenerate" : "Generate insights"}
          </button>
        </div>
      </div>

      {showHistory && (
        <ol aria-label="Previous generations" className="mt-4 rounded-xl border border-white/[0.08]">
          {history.map((h) => {
            const isCurrent = h.generatedAt === saved?.generatedAt;
            const open = openEntry === h.generatedAt;
            return (
              <li key={h.generatedAt} className="border-t border-white/[0.06] first:border-0">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => setOpenEntry(open ? null : h.generatedAt)}
                    className="text-left text-secondary hover:text-primary"
                  >
                    {open ? "▾" : "▸"} {when(h.generatedAt)}
                    {h.dataVersion !== dataVersion && <span className="ml-2 text-xs text-warning">older data</span>}
                  </button>
                  {isCurrent ? (
                    <span className="text-xs text-muted">Current</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => save(id, h, { addToHistory: false })}
                      className="text-xs text-secondary hover:text-primary"
                    >
                      Restore
                    </button>
                  )}
                </div>
                {open && (
                  <div className="space-y-3 px-4 pb-4">
                    {slots.map((slot) =>
                      h.insights[slot.key] ? (
                        <div key={slot.key}>
                          <div className="text-xs text-muted">{slot.title}</div>
                          <p className="text-sm font-medium">{h.insights[slot.key].headline}</p>
                          <p className="text-sm text-secondary">{h.insights[slot.key].detail}</p>
                        </div>
                      ) : null,
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {error && <p className="mt-4 text-sm text-warning">{error}</p>}
      {stale && (
        <p className="mt-4 text-sm text-warning">The data has changed since these were written. Regenerate to update them.</p>
      )}

      {saved && (
        <ol aria-label="Insights" className={`mt-10 ${busy ? "opacity-40" : ""}`}>
          {slots.map((slot) => {
            const insight = saved.insights[slot.key];
            if (!insight) return null;
            return (
              <li key={slot.key} className="border-t border-white/[0.06] py-5 first:border-0 first:pt-0">
                <div className="text-xs text-muted">{slot.title}</div>
                <h3 className="mt-1 text-lg font-semibold tracking-tight">{insight.headline}</h3>
                <p className="mt-1 max-w-2xl text-sm text-secondary">{insight.detail}</p>
                {insight.unmatched.length > 0 && (
                  <p className="mt-1 text-xs text-warning">
                    Check: {insight.unmatched.join(", ")} {insight.unmatched.length === 1 ? "isn't" : "aren't"} in the
                    data above
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
