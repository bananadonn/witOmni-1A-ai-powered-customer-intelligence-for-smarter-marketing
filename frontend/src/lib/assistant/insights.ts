// Insights tab for segments (005) and categories (007). Each subject has the same
// two sections every time, in the same order. Each section's data table comes straight from the dashboard's
// files; the AI only writes a headline and a sentence or two under it.
// Types shared by the page, the route and the tab, plus the route's number check.

/** Section keys: segments use "who" / "buy"; categories use "performance" / "projected". */
export type SlotKey = string;

/** What the Insights and Strategy tabs are about. */
export type SubjectKind = "segment" | "category";

/** One section's data, shown as a small table whether or not insights were generated. */
export interface InsightSlot {
  key: SlotKey;
  title: string;
  /** Column headings after the first (label) column. */
  columns: string[];
  rows: { label: string; values: string[] }[];
  /** Extra data line under the table, e.g. category leanings. */
  note?: string;
  /** Where the numbers come from: dashboard file ← original model output / raw data. */
  source: string;
}

/** The AI-written part of one section. */
export interface SlotInsight {
  headline: string;
  detail: string;
  /** Numbers in the text that weren't found in the section's data (should be empty). */
  unmatched: string[];
}

export interface InsightsResult {
  /** Segment or category slug. */
  segment: string;
  insights: Record<SlotKey, SlotInsight>;
  /** ISO time the insights were generated. */
  generatedAt: string;
  /** The data's scoring date; insights from older data are flagged as stale. */
  dataVersion: string;
}

/** Every number that appears anywhere in the data, in the forms a sentence might use. */
export function allowedNumbers(data: unknown): Set<string> {
  // The prediction window ("next 90 days") is a fact about the model, not a data claim.
  const out = new Set<string>(["90"]);
  const add = (n: number) => {
    if (!Number.isFinite(n)) return;
    const forms = [n, Math.round(n), Math.round(n * 10) / 10, n / 1000, n / 1_000_000];
    for (const f of forms) {
      out.add(String(Math.round(f * 10) / 10));
      out.add(String(Math.round(f)));
    }
  };
  const walk = (v: unknown) => {
    if (typeof v === "number") add(v);
    else if (typeof v === "string") for (const m of v.matchAll(/\d[\d,]*(?:\.\d+)?/g)) add(Number(m[0].replace(/,/g, "")));
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(data);
  return out;
}

/** Numbers in `text` that aren't in `allowed` (ignoring small counting words like "1" or "2"). */
export function unmatchedNumbers(text: string, allowed: Set<string>): string[] {
  const misses: string[] = [];
  for (const m of text.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const n = Number(m[0].replace(/,/g, ""));
    if (n <= 3) continue; // "2 categories", "1 in 3": counting words, not data claims
    const forms = [String(Math.round(n * 10) / 10), String(Math.round(n))];
    if (!forms.some((f) => allowed.has(f))) misses.push(m[0]);
  }
  return misses;
}
