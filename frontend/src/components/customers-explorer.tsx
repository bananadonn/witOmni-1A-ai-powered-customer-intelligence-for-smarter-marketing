"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  applyFilters,
  chips,
  emptyFilters,
  type Filters,
  isAny,
  NO_CATEGORY,
  parseFilters,
  RANGES,
  type RangeKey,
  rangeLabel,
  SORTS,
  type SortKey,
  type Suggestion,
  suggest,
  toSearch,
} from "@/lib/customer-filters";
import { money, num } from "@/lib/format";
import { SEGMENTS } from "@/lib/segments";
import type { CustomerRow } from "@/lib/types";
import { CustomerResults, downloadCsv } from "./customers/customer-results";
import { RangeSlider } from "./customers/range-slider";

type Panel = "segment" | RangeKey | "country" | "category";

const FORMAT: Record<RangeKey, (v: number) => string> = {
  chance: (v) => `${v}%`,
  days: (v) => `${num(v)}d`,
  spend: (v) => money(v),
  orders: (v) => num(v),
};

/** Checkbox list with an optional search box, for multi-select filters. */
function CheckList({
  options,
  selected,
  onChange,
  searchable,
}: {
  options: { value: string; label: ReactNode; text: string; count?: number }[];
  selected: string[];
  onChange: (v: string[]) => void;
  searchable?: boolean;
}) {
  const [q, setQ] = useState("");
  const shown = q ? options.filter((o) => o.text.toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <div>
      {searchable && (
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search…"
          aria-label="Search options"
          className="mb-2 w-full border-b border-white/15 bg-transparent py-1.5 text-sm outline-none placeholder:text-muted focus:border-white/40"
        />
      )}
      <ul className="max-h-64 space-y-0.5 overflow-y-auto">
        {shown.map((o) => (
          <li key={o.value}>
            <label className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-white/5">
              <input
                type="checkbox"
                checked={selected.includes(o.value)}
                onChange={(e) =>
                  onChange(e.target.checked ? [...selected, o.value] : selected.filter((s) => s !== o.value))
                }
                className="accent-white"
              />
              <span className="flex-1">{o.label}</span>
              {o.count !== undefined && <span className="text-xs text-muted tabular-nums">{num(o.count)}</span>}
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="px-1.5 py-1 text-sm text-muted">No matches</li>}
      </ul>
    </div>
  );
}

/** Customers page (spec 006 §2): search first, granular filters, results. All state lives in the URL. */
export function CustomersExplorer({
  customers,
  categories,
  categoryBySlug,
}: {
  customers: CustomerRow[];
  categories: string[];
  categoryBySlug: Record<string, string>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const f = useMemo(() => parseFilters(new URLSearchParams(params.toString())), [params]);
  const rows = useMemo(() => applyFilters(customers, f), [customers, f]);

  const [text, setText] = useState(f.q);
  const [focused, setFocused] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [open, setOpen] = useState<Panel | null>(null);
  const bar = useRef<HTMLDivElement>(null);

  const countries = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of customers) if (c.country) n.set(c.country, (n.get(c.country) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [customers]);
  const categoryCounts = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of customers) n.set(c.top_category ?? NO_CATEGORY, (n.get(c.top_category ?? NO_CATEGORY) ?? 0) + 1);
    return n;
  }, [customers]);
  const segmentCounts = useMemo(() => {
    const n = new Map<string, number>();
    for (const c of customers) n.set(c.segment, (n.get(c.segment) ?? 0) + 1);
    return n;
  }, [customers]);

  const suggestions = useMemo(
    () => suggest(text, customers, countries.map(([c]) => c), categories),
    [text, customers, countries, categories],
  );

  // Close an open filter panel when clicking anywhere else.
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const update = (patch: Partial<Filters>) =>
    router.replace(`${pathname}${toSearch({ ...f, ...patch })}`, { scroll: false });

  const choose = (s: Suggestion) => {
    setText("");
    setFocused(false);
    if (s.kind === "customer") router.push(`/customers/${s.id}`);
    else if (s.kind === "ids") {
      setText(s.prefix);
      update({ q: s.prefix });
    } else if (s.kind === "segment") update({ segments: [...new Set([...f.segments, s.value])] });
    else if (s.kind === "country") update({ countries: [...new Set([...f.countries, s.value])] });
    else update({ categories: [...new Set([...f.categories, s.value])] });
  };

  const active = chips(f, (slug) => categoryBySlug[slug] ?? slug);
  const showSuggestions = focused && suggestions.length > 0;

  const button = (panel: Panel, label: string, value: string | null) => (
    <button
      key={panel}
      type="button"
      aria-expanded={open === panel}
      onClick={() => setOpen(open === panel ? null : panel)}
      className={`rounded-full border px-4 py-2 text-sm transition-colors ${
        value ? "border-white/40 bg-white/10 text-primary" : "border-white/10 text-secondary hover:border-white/25 hover:text-primary"
      }`}
    >
      {label}
      {value && <span className="ml-1.5 text-muted">· {value}</span>}
      <span aria-hidden className="ml-1.5 text-muted">▾</span>
    </button>
  );

  const panelBody = (panel: Panel): ReactNode => {
    if (panel === "segment")
      return (
        <CheckList
          selected={f.segments}
          onChange={(v) => update({ segments: v })}
          options={SEGMENTS.map((s) => ({
            value: s.slug,
            text: s.name,
            count: segmentCounts.get(s.slug) ?? 0,
            label: (
              <span className="flex items-center gap-2">
                <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: `var(--seg-${s.slug})` }} />
                {s.name}
              </span>
            ),
          }))}
        />
      );
    if (panel === "country")
      return (
        <CheckList
          searchable
          selected={f.countries}
          onChange={(v) => update({ countries: v })}
          options={countries.map(([c, n]) => ({ value: c, text: c, label: c, count: n }))}
        />
      );
    if (panel === "category")
      return (
        <CheckList
          searchable
          selected={f.categories}
          onChange={(v) => update({ categories: v })}
          options={[
            ...categories.map((c) => ({ value: c, text: c, label: c, count: categoryCounts.get(c) ?? 0 })),
            { value: NO_CATEGORY, text: "No category prediction", label: "No category prediction", count: categoryCounts.get(NO_CATEGORY) ?? 0 },
          ]}
        />
      );
    const cfg = RANGES[panel];
    return (
      <div>
        <div className="mb-4 flex items-baseline justify-between">
          <span className="text-sm text-primary">{rangeLabel(panel, f[panel])}</span>
          {!isAny(f[panel]) && (
            <button type="button" onClick={() => update({ [panel]: [null, null] })} className="text-xs text-muted hover:text-primary">
              Reset
            </button>
          )}
        </div>
        <RangeSlider stops={cfg.stops} value={f[panel]} onChange={(r) => update({ [panel]: r })} label={cfg.label} format={FORMAT[panel]} />
        {panel === "days" && <p className="mt-3 text-xs text-muted">Days since their last purchase.</p>}
        {panel === "chance" && <p className="mt-3 text-xs text-muted">Chance of buying again in the next 90 days.</p>}
      </div>
    );
  };

  const multiValue = (v: string[]) => (v.length === 0 ? null : v.length === 1 ? "1" : String(v.length));

  return (
    <div>
      {/* Search: the centre of the page. */}
      <section aria-label="Find customers" className="mx-auto max-w-2xl pt-6 text-center">
        <h1 className="text-4xl font-semibold tracking-[-0.03em] md:text-5xl">Find customers</h1>
        <div className="relative mt-8 text-left">
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              const pick = suggestions[highlight];
              const digits = text.replace(/\D/g, "");
              if (digits && digits === text.trim() && customers.some((c) => String(c.id) === digits))
                router.push(`/customers/${digits}`);
              else if (pick) choose(pick);
              else if (digits) update({ q: digits });
            }}
          >
            <label htmlFor="customer-search" className="sr-only">
              Search customers by ID, segment, country or category
            </label>
            <input
              id="customer-search"
              role="combobox"
              aria-expanded={showSuggestions}
              aria-controls="customer-suggestions"
              aria-autocomplete="list"
              autoComplete="off"
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                setHighlight(0);
                if (!e.target.value) update({ q: "" });
              }}
              onFocus={() => setFocused(true)}
              onBlur={() => setTimeout(() => setFocused(false), 120)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHighlight((h) => Math.min(h + 1, suggestions.length - 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHighlight((h) => Math.max(h - 1, 0));
                } else if (e.key === "Escape") setFocused(false);
              }}
              placeholder='Try "12680", "Germany", "Christmas" or "Loyal"'
              className="glass w-full rounded-2xl px-6 py-5 text-lg text-primary outline-none placeholder:text-muted focus:border-white/30"
            />
          </form>
          {showSuggestions && (
            <ul
              id="customer-suggestions"
              role="listbox"
              className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-2xl border border-white/10 bg-[#141414] py-2 shadow-2xl"
            >
              {suggestions.map((s, i) => (
                <li
                  key={`${s.kind}-${s.label}`}
                  role="option"
                  aria-selected={i === highlight}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    choose(s);
                  }}
                  onMouseEnter={() => setHighlight(i)}
                  className={`flex cursor-pointer items-baseline justify-between gap-4 px-6 py-2.5 text-sm ${
                    i === highlight ? "bg-white/[0.06] text-primary" : "text-secondary"
                  }`}
                >
                  <span>{s.label}</span>
                  <span className="text-xs text-muted">
                    {s.kind === "customer" ? "Open profile" : s.kind === "ids" ? "Filter" : `Filter by ${s.kind}`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Filters: one button per field, each opens its own panel. */}
      <div ref={bar} className="relative mx-auto mt-6 flex max-w-4xl flex-wrap justify-center gap-2">
        {button("segment", "Segment", multiValue(f.segments))}
        {(Object.keys(RANGES) as RangeKey[]).map((k) =>
          button(k, RANGES[k].label, isAny(f[k]) ? null : rangeLabel(k, f[k])),
        )}
        {button("country", "Country", multiValue(f.countries))}
        {button("category", "Next category", multiValue(f.categories))}
        {open && (
          <div className="absolute top-full left-1/2 z-20 mt-2 w-80 -translate-x-1/2 rounded-2xl border border-white/10 bg-[#141414] p-4 text-left shadow-2xl">
            {panelBody(open)}
          </div>
        )}
      </div>

      {active.length > 0 && (
        <ul aria-label="Active filters" className="mx-auto mt-4 flex max-w-4xl flex-wrap justify-center gap-2">
          {active.map((c) => (
            <li key={c.label}>
              <button
                type="button"
                onClick={() => {
                  if ("q" in c.clear) setText("");
                  update(c.clear);
                }}
                aria-label={`Remove filter: ${c.label}`}
                className="rounded-full bg-white/[0.06] px-3 py-1 text-xs text-secondary hover:bg-white/10 hover:text-primary"
              >
                {c.label} ×
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => {
                setText("");
                router.replace(`${pathname}${toSearch({ ...emptyFilters(), sort: f.sort })}`, { scroll: false });
              }}
              className="px-2 py-1 text-xs text-muted hover:text-primary"
            >
              Clear all
            </button>
          </li>
        </ul>
      )}

      {/* Results */}
      <section aria-label="Results" className="mt-14">
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-4">
          <p className="text-sm text-secondary" aria-live="polite">
            <span className="text-2xl font-semibold tracking-tight text-primary tabular-nums">{num(rows.length)}</span>{" "}
            {rows.length === 1 ? "customer matches" : "customers match"}
          </p>
          <div className="flex items-center gap-3 text-sm">
            <label className="flex items-center gap-2 text-muted">
              Sort
              <select
                value={f.sort}
                onChange={(e) => update({ sort: e.target.value as SortKey })}
                className="rounded-full border border-white/10 bg-transparent px-3 py-1.5 text-sm text-primary"
              >
                {Object.entries(SORTS).map(([k, v]) => (
                  <option key={k} value={k} className="bg-[#141414]">
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={rows.length === 0}
              onClick={() => downloadCsv(rows, "customers")}
              className="rounded-full px-3 py-1.5 text-secondary hover:text-primary disabled:opacity-40"
            >
              Export
            </button>
          </div>
        </div>
        {rows.length === 0 ? (
          <p className="border-t border-white/[0.06] py-10 text-center text-sm text-secondary">
            No customers match these filters. Try widening a range or removing a filter.
          </p>
        ) : (
          <CustomerResults key={toSearch(f)} rows={rows} />
        )}
      </section>
    </div>
  );
}
