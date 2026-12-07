"use client";

import Link from "next/link";
import { useState } from "react";
import { chance, daysAgo, money, num } from "@/lib/format";
import { getSegment } from "@/lib/segments";
import type { CustomerRow } from "@/lib/types";

const PAGE = 25;

function csvCell(v: string | number | null): string {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV of every matching customer, not just the ones shown. */
function downloadCsv(rows: CustomerRow[], name: string) {
  const header = [
    "customer_id",
    "segment",
    "chance_of_buying_again_pct",
    "orders",
    "total_spend_gbp",
    "average_order_value_gbp",
    "days_since_last_purchase",
    "country",
    "top_category",
  ];
  const lines = rows.map((c) =>
    [
      c.id,
      getSegment(c.segment)?.name ?? c.segment,
      Math.round(c.probability * 100),
      c.invoice_count,
      c.total_spend,
      c.avg_order_value,
      c.recency_days,
      c.country,
      c.top_category ?? "Not enough history",
    ]
      .map(csvCell)
      .join(","),
  );
  const url = URL.createObjectURL(new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

/** Matching customers as rows (006 §2): the key facts at a glance, click to open the profile. */
export function CustomerResults({ rows }: { rows: CustomerRow[] }) {
  const [shown, setShown] = useState(PAGE);
  const visible = rows.slice(0, shown);

  return (
    <div>
      <ol>
        {visible.map((c) => {
          const seg = getSegment(c.segment);
          return (
            <li key={c.id} className="border-t border-white/[0.06]">
              <Link
                href={`/customers/${c.id}`}
                className="grid grid-cols-[5rem_1fr] items-center gap-x-6 gap-y-1 py-4 transition-colors hover:bg-white/[0.02] md:grid-cols-[5rem_11rem_9rem_1fr_auto]"
              >
                <span className="text-base font-semibold tabular-nums">{c.id}</span>
                <span className="flex items-center gap-2 text-sm text-secondary">
                  {seg && <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: `var(--seg-${seg.slug})` }} />}
                  {seg?.name ?? c.segment}
                </span>
                <span className="col-start-2 flex items-center gap-2 md:col-start-auto" title="Chance of buying again in the next 90 days">
                  <span className="w-9 text-sm tabular-nums">{chance(c.probability)}</span>
                  <span aria-hidden className="h-1 w-16 overflow-hidden rounded-full bg-white/10">
                    <span className="block h-full rounded-full bg-white/70" style={{ width: `${c.probability * 100}%` }} />
                  </span>
                </span>
                <span className="col-start-2 text-sm text-secondary tabular-nums md:col-start-auto">
                  {money(c.total_spend)} · {num(c.invoice_count)} {c.invoice_count === 1 ? "order" : "orders"} · {daysAgo(c.recency_days)}
                </span>
                <span className="col-start-2 truncate text-sm text-muted md:col-start-auto md:text-right">
                  {c.country ?? "Unknown"}
                  {c.top_category && ` · Next: ${c.top_category}`}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
      {shown < rows.length && (
        <div className="border-t border-white/[0.06] pt-6 text-center">
          <button
            type="button"
            onClick={() => setShown((s) => s + PAGE)}
            className="rounded-full px-4 py-1.5 text-sm text-secondary hover:text-primary"
          >
            Show {Math.min(PAGE, rows.length - shown)} more
          </button>
        </div>
      )}
    </div>
  );
}

export { downloadCsv };
