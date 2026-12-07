"use client";

import { useId, useState } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { dayMonth, money, moneyShort, pct } from "@/lib/format";
import type { RevenueDay } from "@/lib/types";

const RANGES = { "1M": 30, "3M": 91, "6M": 182, "12M": Infinity } as const;
type Range = keyof typeof RANGES;
const WORDS: Record<Range, string> = {
  "1M": "the last 30 days",
  "3M": "the last 3 months",
  "6M": "the last 6 months",
  "12M": "all 12 months",
};

type Point = { date: string; revenue: number };

/** Weekly totals counted back from the last day; a partial first week is dropped so it doesn't look like a dip. */
function weekly(days: RevenueDay[]): Point[] {
  const out: Point[] = [];
  for (let end = days.length; end - 7 >= 0; end -= 7) {
    const week = days.slice(end - 7, end);
    out.unshift({ date: week[0].date, revenue: week.reduce((s, d) => s + d.revenue, 0) });
  }
  return out;
}

const axisTick = { fill: "var(--text-muted)", fontSize: 11 };

/** Actual revenue over time with a time-range switch (004 §3.3). */
export function RevenueChart({ daily }: { daily: RevenueDay[] }) {
  const [range, setRange] = useState<Range>("3M");
  const gid = useId().replace(/:/g, "");

  const span = RANGES[range];
  const history = Number.isFinite(span) ? daily.slice(-span) : daily;
  const byDay = range === "1M";
  // Daily view skips closed days so the line doesn't drop to zero every Saturday.
  const points = byDay ? history.filter((d) => d.revenue > 0) : weekly(history);
  const total = history.reduce((s, d) => s + d.revenue, 0);
  const prev = Number.isFinite(span) ? daily.slice(-2 * span, -span) : [];
  const prevTotal = prev.length === span ? prev.reduce((s, d) => s + d.revenue, 0) : null;
  const change = prevTotal ? total / prevTotal - 1 : null;

  return (
    <figure>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <figcaption className="text-sm text-secondary">Revenue, {WORDS[range]}</figcaption>
          <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-5xl leading-none font-semibold tracking-[-0.04em]">{money(total)}</span>
            {change !== null && (
              <span className={`text-xs ${change >= 0 ? "text-secondary" : "text-warning"}`}>
                {change >= 0 ? "▲" : "▼"} {pct(Math.abs(change))} vs previous period
              </span>
            )}
          </div>
        </div>
        <div role="group" aria-label="Time range" className="inline-flex gap-1 text-xs">
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`rounded-full px-3 py-1 transition-colors ${range === r ? "bg-white/10 text-primary" : "text-muted hover:text-primary"}`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      <div
        className="mt-8"
        role="img"
        aria-label={`Revenue in ${WORDS[range]} was ${money(total)}${change !== null ? `, ${change >= 0 ? "up" : "down"} ${pct(Math.abs(change))} on the previous period` : ""}.`}
      >
        <ResponsiveContainer width="100%" height={300}>
          <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <defs>
              <linearGradient id={`fill${gid}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity={0.14} />
                <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis dataKey="date" tickFormatter={(d: string) => dayMonth(d)} tickLine={false} axisLine={false} tick={axisTick} minTickGap={32} dy={8} />
            <YAxis tickFormatter={(v: number) => moneyShort(v)} tickLine={false} axisLine={false} width={52} tick={axisTick} />
            <Tooltip
              cursor={{ stroke: "rgb(255 255 255 / 0.25)" }}
              content={({ active, payload }) => {
                const pt = payload?.[0]?.payload as Point | undefined;
                if (!active || !pt) return null;
                return (
                  <div className="glass rounded-[8px] px-3 py-2 text-xs">
                    <div className="font-medium text-primary">{byDay ? dayMonth(pt.date, true) : `Week of ${dayMonth(pt.date, true)}`}</div>
                    <div className="text-secondary">{money(pt.revenue)}</div>
                  </div>
                );
              }}
            />
            <Area
              dataKey="revenue"
              stroke="#e5e5e5"
              strokeWidth={1.5}
              fill={`url(#fill${gid})`}
              activeDot={{ r: 4, fill: "#ffffff", stroke: "var(--surface-0)", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
