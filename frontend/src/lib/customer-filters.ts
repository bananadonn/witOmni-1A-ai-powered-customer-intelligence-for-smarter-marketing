// Search and filters for the Customers page (spec 006 §2).
// Pure functions: the URL holds the state, these turn it into rows + words.
// Older links (?segment=x, ?chance=high,medium, ?last=30, ?q=123) still work.
import { money, num } from "./format";
import { getSegment, SEGMENTS } from "./segments";
import type { CustomerRow } from "./types";

export const SORTS = {
  likely: "Most likely to buy again",
  spend: "Biggest spenders",
  recent: "Most recent",
  lapsed: "Longest since last purchase",
  orders: "Most orders",
} as const;
export type SortKey = keyof typeof SORTS;

export const NO_CATEGORY = "none";

/**
 * Range filters. Sliders move between these stops (spend and orders are very
 * lopsided, so even steps would waste most of the slider). The last stop means "or more".
 */
export const RANGES = {
  chance: { label: "Chance of buying", stops: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], unit: "%" },
  days: { label: "Last bought", stops: [0, 7, 14, 30, 60, 90, 180, 270, 365, 400], unit: "days" },
  spend: { label: "Spend", stops: [0, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000], unit: "£" },
  orders: { label: "Orders", stops: [1, 2, 3, 5, 10, 20, 50, 100], unit: "orders" },
} as const;
export type RangeKey = keyof typeof RANGES;
/** Inclusive [min, max] in real units; null = no limit on that side. */
export type Range = [number | null, number | null];

export interface Filters {
  q: string;
  sort: SortKey;
  segments: string[];
  countries: string[];
  categories: string[];
  /** From a category page: its likely buyers, or its likely new buyers (category slug). */
  buyers: { slug: string; group: "likely" | "new" } | null;
  chance: Range;
  days: Range;
  spend: Range;
  orders: Range;
}

const ANY: Range = [null, null];

function list(v: string | null): string[] {
  return (v ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

/** Names can contain commas ("Bags, Purses & Travel"), so these use one URL param per value. */
function values(p: URLSearchParams, key: string): string[] {
  return [...new Set(p.getAll(key).map((s) => s.trim()).filter(Boolean))];
}

function range(v: string | null): Range {
  const m = /^(\d*)-(\d*)$/.exec(v ?? "");
  if (!m) return ANY;
  return [m[1] ? Number(m[1]) : null, m[2] ? Number(m[2]) : null];
}

/** Old chance bands (high / medium / low) → one percent range covering them. */
function chanceFromBands(v: string): Range {
  const bands: Record<string, [number, number]> = { high: [70, 100], medium: [50, 70], low: [0, 50] };
  const picked = list(v).map((b) => bands[b]).filter(Boolean);
  if (!picked.length) return ANY;
  return [Math.min(...picked.map((p) => p[0])), Math.max(...picked.map((p) => p[1]))];
}

/** Old "last bought" buckets → a days range. */
const LAST: Record<string, Range> = { "30": [0, 30], "90": [31, 90], "180": [91, 180], older: [181, null] };

export function parseFilters(p: URLSearchParams): Filters {
  const sort = p.get("sort") ?? "";
  const chance = p.get("chance") ?? "";
  return {
    q: (p.get("q") ?? "").replace(/\D/g, ""),
    sort: (sort in SORTS ? sort : "likely") as SortKey,
    segments: list(p.get("segment")).filter((s) => getSegment(s)),
    countries: values(p, "country"),
    categories: values(p, "category"),
    buyers: p.get("likely") ? { slug: p.get("likely")!, group: "likely" } : p.get("new") ? { slug: p.get("new")!, group: "new" } : null,
    chance: /[a-z]/.test(chance) ? chanceFromBands(chance) : range(chance),
    days: p.get("days") ? range(p.get("days")) : (LAST[p.get("last") ?? ""] ?? ANY),
    spend: range(p.get("spend")),
    orders: range(p.get("orders")),
  };
}

export function toSearch(f: Filters): string {
  const p = new URLSearchParams();
  const r = (k: string, v: Range) => {
    if (v[0] !== null || v[1] !== null) p.set(k, `${v[0] ?? ""}-${v[1] ?? ""}`);
  };
  if (f.q) p.set("q", f.q);
  if (f.sort !== "likely") p.set("sort", f.sort);
  if (f.segments.length) p.set("segment", f.segments.join(","));
  for (const c of f.countries) p.append("country", c);
  for (const c of f.categories) p.append("category", c);
  if (f.buyers) p.set(f.buyers.group, f.buyers.slug);
  r("chance", f.chance);
  r("days", f.days);
  r("spend", f.spend);
  r("orders", f.orders);
  const s = p.toString();
  return s ? `?${s}` : "";
}

export const emptyFilters = (): Filters => ({
  q: "",
  sort: "likely",
  segments: [],
  countries: [],
  categories: [],
  buyers: null,
  chance: ANY,
  days: ANY,
  spend: ANY,
  orders: ANY,
});

export function isAny(r: Range) {
  return r[0] === null && r[1] === null;
}

const within = (v: number, [lo, hi]: Range) => (lo === null || v >= lo) && (hi === null || v <= hi);

const SORTERS: Record<SortKey, (a: CustomerRow, b: CustomerRow) => number> = {
  likely: (a, b) => b.probability - a.probability,
  spend: (a, b) => b.total_spend - a.total_spend,
  recent: (a, b) => a.recency_days - b.recency_days,
  lapsed: (a, b) => b.recency_days - a.recency_days,
  orders: (a, b) => b.invoice_count - a.invoice_count,
};

export function applyFilters(all: CustomerRow[], f: Filters): CustomerRow[] {
  const rows = all.filter((c) => {
    if (f.q && !String(c.id).startsWith(f.q)) return false;
    if (f.segments.length && !f.segments.includes(c.segment)) return false;
    if (f.countries.length && !(c.country && f.countries.includes(c.country))) return false;
    if (f.categories.length) {
      const cat = c.top_category ?? NO_CATEGORY;
      if (!f.categories.includes(cat)) return false;
    }
    if (f.buyers) {
      const list = f.buyers.group === "likely" ? c.likely_categories : c.new_categories;
      if (!list?.includes(f.buyers.slug)) return false;
    }
    if (!within(c.probability * 100, f.chance)) return false;
    if (!within(c.recency_days, f.days)) return false;
    if (!within(c.total_spend, f.spend)) return false;
    if (!within(c.invoice_count, f.orders)) return false;
    return true;
  });
  const by = SORTERS[f.sort];
  return rows.sort((a, b) => by(a, b) || a.id - b.id);
}

/** "£500–£5,000", "10+ orders", "Any". */
export function rangeLabel(key: RangeKey, [lo, hi]: Range): string {
  const unit = RANGES[key].unit;
  const top = RANGES[key].stops.at(-1)!;
  const fmt = (v: number) => (unit === "£" ? money(v) : unit === "%" ? `${v}%` : num(v));
  const tail = unit === "days" ? " days ago" : unit === "orders" ? " orders" : "";
  if (lo === null && hi === null) return "Any";
  if (hi === null || hi >= top) return key === "chance" ? `${fmt(lo ?? 0)}+` : `${fmt(lo ?? 0)}+${tail}`;
  if (lo === null || lo === RANGES[key].stops[0]) return `Up to ${fmt(hi)}${tail}`;
  return `${fmt(lo)}–${fmt(hi)}${tail}`;
}

/** Active filters as removable chips. */
export function chips(f: Filters, categoryName: (slug: string) => string = (s) => s): { label: string; clear: Partial<Filters> }[] {
  const out: { label: string; clear: Partial<Filters> }[] = [];
  if (f.buyers)
    out.push({
      label: `${f.buyers.group === "likely" ? "Likely to buy" : "Likely new to"} ${categoryName(f.buyers.slug)}`,
      clear: { buyers: null },
    });
  if (f.q) out.push({ label: `ID starts ${f.q}`, clear: { q: "" } });
  for (const s of f.segments)
    out.push({ label: getSegment(s)?.name ?? s, clear: { segments: f.segments.filter((x) => x !== s) } });
  for (const key of Object.keys(RANGES) as RangeKey[])
    if (!isAny(f[key])) out.push({ label: `${RANGES[key].label}: ${rangeLabel(key, f[key])}`, clear: { [key]: ANY } });
  for (const c of f.countries) out.push({ label: c, clear: { countries: f.countries.filter((x) => x !== c) } });
  for (const c of f.categories)
    out.push({
      label: c === NO_CATEGORY ? "No category prediction" : `Next: ${c}`,
      clear: { categories: f.categories.filter((x) => x !== c) },
    });
  return out;
}

/** Search suggestions for the typed text: customer IDs, segments, countries, categories. */
export type Suggestion =
  | { kind: "customer"; id: number; label: string }
  | { kind: "ids"; prefix: string; label: string }
  | { kind: "segment"; value: string; label: string }
  | { kind: "country"; value: string; label: string }
  | { kind: "category"; value: string; label: string };

export function suggest(text: string, all: CustomerRow[], countries: string[], categories: string[]): Suggestion[] {
  const t = text.trim().toLowerCase();
  if (!t) return [];
  const out: Suggestion[] = [];
  const digits = t.replace(/\D/g, "");
  if (digits && digits === t) {
    for (const c of all.filter((c) => String(c.id).startsWith(digits)).slice(0, 4))
      out.push({ kind: "customer", id: c.id, label: `Customer ${c.id}` });
    out.push({ kind: "ids", prefix: digits, label: `All customers with an ID starting ${digits}` });
    return out;
  }
  for (const s of SEGMENTS) if (s.name.toLowerCase().includes(t)) out.push({ kind: "segment", value: s.slug, label: s.name });
  for (const c of countries.filter((c) => c.toLowerCase().includes(t)).slice(0, 4))
    out.push({ kind: "country", value: c, label: c });
  for (const c of categories.filter((c) => c.toLowerCase().includes(t)).slice(0, 4))
    out.push({ kind: "category", value: c, label: c });
  return out.slice(0, 8);
}
