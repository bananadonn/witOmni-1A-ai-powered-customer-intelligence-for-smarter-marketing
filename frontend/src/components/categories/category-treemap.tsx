"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { money, moneyShort, num } from "@/lib/format";
import { squarify } from "@/lib/treemap";
import { CategoryIso } from "./category-iso";

export interface TreemapCategory {
  slug: string;
  name: string;
  expected: number;
  /** Change in share of spend, next quarter vs last 90 days (0.24 = +24%). */
  change: number;
  likelyNew: number;
  /** Past revenue: last 90 days, and the whole data period. */
  revenueLast90: number;
  revenue: number;
  buyers: number;
  likelyBuyers: number;
}

// Layout box: about the page's width in px, and tall enough that even the smallest
// category's block fits its name (Floral & Botanical gets ~70 × 58 px). Rendered as
// percentages so it scales with the page.
const W = 1136;
const H = 900;

/** Lighter = gaining share, darker = losing share. Monochrome, like the rest of the site. */
function shade(change: number) {
  const t = Math.max(-1, Math.min(1, change / 0.35)); // ±35% and beyond = full shade
  return `rgb(255 255 255 / ${(0.1 + (t + 1) * 0.11).toFixed(3)})`;
}

const pctChange = (c: number) => `${c >= 0 ? "+" : ""}${Math.round(c * 100)}%`;

/** All 27 categories as one treemap (007): size = projected spend, shade = momentum. */
export function CategoryTreemap({
  categories,
}: {
  categories: TreemapCategory[];
}) {
  const [q, setQ] = useState("");
  const [active, setActive] = useState<number | null>(null);
  const [view, setView] = useState<"3d" | "2d">("3d");
  const rects = useMemo(
    () =>
      squarify(
        categories.map((c) => c.expected),
        W,
        H,
      ),
    [categories],
  );
  const match = (name: string) =>
    !q.trim() || name.toLowerCase().includes(q.trim().toLowerCase());
  const matches = q.trim() ? categories.filter((c) => match(c.name)) : [];

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Find a category…"
          aria-label="Find a category"
          className="glass w-full max-w-sm rounded-full px-5 py-2.5 text-sm text-primary outline-none placeholder:text-muted"
        />
        <div className="flex items-center gap-4">
          <p className="text-xs text-muted">
            {view === "3d" ? "Size and height" : "Size"}: projected next-quarter
            spend · Shade: lighter = gaining share, darker = losing share
          </p>
          <div
            role="group"
            aria-label="View"
            className="inline-flex gap-1 text-xs"
          >
            {(["3d", "2d"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={`rounded-full px-3 py-1 transition-colors ${view === v ? "bg-white/10 text-primary" : "text-muted hover:text-primary"}`}
              >
                {v.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {matches.length > 0 && (
        <ul
          className="mt-3 flex flex-wrap gap-2"
          aria-label="Matching categories"
        >
          {matches.map((c) => (
            <li key={c.slug}>
              <Link
                href={`/categories/${c.slug}`}
                className="rounded-full bg-white/[0.06] px-3 py-1 text-xs text-secondary hover:bg-white/10 hover:text-primary"
              >
                {c.name} →
              </Link>
            </li>
          ))}
        </ul>
      )}

      {view === "3d" ? (
        <div className="mt-5">
          <CategoryIso categories={categories} match={match} />
        </div>
      ) : (
        <div
          className="relative mt-5 w-full overflow-hidden rounded-2xl"
          style={{ aspectRatio: `${W} / ${H}` }}
        >
          {categories.map((c, i) => {
            const r = rects[i];
            const big = r.w > 130 && r.h > 80;
            const on = active === i;
            return (
              <Link
                key={c.slug}
                href={`/categories/${c.slug}`}
                aria-label={`${c.name}: ${moneyShort(c.expected)} projected next quarter, ${pctChange(c.change)} share vs last quarter`}
                onMouseEnter={() => setActive(i)}
                onMouseLeave={() => setActive(null)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className={`absolute overflow-hidden border border-[#0a0a0a] ${big ? "p-2.5" : "p-1.5"} transition-[transform,opacity,box-shadow] duration-150 ${
                  on
                    ? "z-20 scale-[1.04] shadow-[0_12px_40px_rgb(0_0_0/0.7)] outline outline-1 outline-white/60"
                    : ""
                } ${match(c.name) ? "opacity-100" : "opacity-15"}`}
                style={{
                  left: `${(r.x / W) * 100}%`,
                  top: `${(r.y / H) * 100}%`,
                  width: `${(r.w / W) * 100}%`,
                  height: `${(r.h / H) * 100}%`,
                  background: shade(c.change),
                }}
              >
                <span
                  className={`block leading-tight break-words hyphens-auto text-primary ${big ? "text-sm font-medium" : "text-[11px]"}`}
                >
                  {c.name}
                </span>
                {big && (
                  <span className="mt-1 block text-xs text-secondary tabular-nums">
                    {moneyShort(c.expected)} · {pctChange(c.change)}
                  </span>
                )}
              </Link>
            );
          })}
          {active !== null && (
            <DetailCard c={categories[active]} r={rects[active]} />
          )}
        </div>
      )}
    </div>
  );
}

const CARD_W = 260; // layout units ≈ px at full width

/** The hovered category's numbers, beside its block; flips sides near the edges. */
function DetailCard({
  c,
  r,
}: {
  c: TreemapCategory;
  r: { x: number; y: number; w: number; h: number };
}) {
  const right = r.x + r.w + 12 + CARD_W <= W;
  const left = right ? r.x + r.w + 12 : Math.max(r.x - 12 - CARD_W, 0);
  const below = r.y + 230 <= H;
  const rows: [string, string][] = [
    ["Projected next quarter", money(c.expected)],
    ["Share vs last 90 days", pctChange(c.change)],
    ["Revenue, last 90 days", money(c.revenueLast90)],
    ["Revenue, Dec 2010 – Dec 2011", money(c.revenue)],
    ["Current buyers", num(c.buyers)],
    ["Likely buyers (50%+)", num(c.likelyBuyers)],
    ["Likely new buyers (30%+)", num(c.likelyNew)],
  ];
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-30 rounded-xl border border-white/10 bg-[#141414]/95 p-4 shadow-2xl backdrop-blur"
      style={{
        left: `${(left / W) * 100}%`,
        width: `${(CARD_W / W) * 100}%`,
        minWidth: 220,
        ...(below
          ? { top: `${(r.y / H) * 100}%` }
          : { bottom: `${((H - r.y - r.h) / H) * 100}%` }),
      }}
    >
      <div className="text-base font-semibold tracking-tight">{c.name}</div>
      <dl className="mt-3 space-y-1.5 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="text-muted">{k}</dt>
            <dd
              className={`tabular-nums ${k.startsWith("Share") ? (c.change >= 0 ? "text-primary" : "text-secondary") : "text-primary"}`}
            >
              {v}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11px] text-muted">Click to see who to target</p>
    </div>
  );
}
