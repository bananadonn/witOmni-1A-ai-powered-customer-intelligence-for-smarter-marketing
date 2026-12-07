"use client";

import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { money, moneyShort, num } from "@/lib/format";

type Month = { month: string; spend: number; orders: number };

function label(month: string, long = false) {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "short",
    year: long ? "numeric" : "2-digit",
    timeZone: "UTC",
  });
}

const tick = { fill: "var(--text-muted)", fontSize: 11 };

/** Monthly spend columns, zero months shown (006 §3.2). Open, monochrome, like the Overview chart. */
export function MonthlyChart({ data, ariaLabel }: { data: Month[]; ariaLabel: string }) {
  return (
    <figure className="mt-4">
      <figcaption className="text-sm text-secondary">
        Monthly spend, {label(data[0].month, true)} – {label(data[data.length - 1].month, true)}
      </figcaption>
      <div className="mt-6" role="img" aria-label={ariaLabel}>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barCategoryGap={4}>
            <XAxis dataKey="month" tickFormatter={(m: string) => label(m)} tickLine={false} axisLine={false} tick={tick} interval={0} dy={6} />
            <YAxis tickFormatter={(v: number) => moneyShort(v)} tickLine={false} axisLine={false} width={48} tick={tick} />
            <Tooltip
              cursor={{ fill: "rgb(255 255 255 / 0.04)" }}
              content={({ active, payload }) => {
                const m = payload?.[0]?.payload as Month | undefined;
                if (!active || !m) return null;
                return (
                  <div className="glass rounded-[8px] px-3 py-2 text-xs">
                    <div className="font-medium text-primary">{label(m.month, true)}</div>
                    <div className="text-secondary">{money(m.spend)}</div>
                    <div className="text-secondary">
                      {num(m.orders)} {m.orders === 1 ? "order" : "orders"}
                    </div>
                  </div>
                );
              }}
            />
            <Bar dataKey="spend" fill="rgb(255 255 255 / 0.7)" radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </figure>
  );
}
