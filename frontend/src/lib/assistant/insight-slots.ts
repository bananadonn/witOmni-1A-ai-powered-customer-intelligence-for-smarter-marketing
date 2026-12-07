// The two Insights sections' data for a segment (005) or a category (007), built from the dashboard's own files.
// Used by the segment page (to show the tables) and by /api/insights (as the
// only data the model may write from), so both always show the same numbers.
import "server-only";

import { getCategories, getSegments } from "../data";
import { money, num, pct } from "../format";
import { getSegment } from "../segments";
import type { InsightSlot, SubjectKind } from "./insights";

const SCORES = "repeat_purchase_scores.csv (notebook 5)";
const RAW = "Online Retail.xlsx";
const CATEGORY_SCORES = "customer_per_category_scores.csv (notebook 4b)";

export async function getInsightSlots(slug: string): Promise<InsightSlot[] | null> {
  const seg = getSegment(slug);
  const segments = await getSegments();
  const stats = segments.find((s) => s.slug === seg?.slug);
  if (!seg || !stats) return null;

  const m = stats.medians;
  const a = stats.all_customers_medians;

  return [
    {
      key: "who",
      title: "Who they are",
      columns: ["This segment", "All customers"],
      rows: [
        { label: "Orders (typical)", values: [num(m.invoice_count), num(a.invoice_count)] },
        { label: "Total spend (typical)", values: [money(m.total_spend), money(a.total_spend)] },
        { label: "Average order (typical)", values: [money(m.avg_order_value), money(a.avg_order_value)] },
        { label: "Days since last purchase (typical)", values: [num(m.recency_days), num(a.recency_days)] },
      ],
      source: `segments.json ← ${SCORES}, ${RAW}`,
    },
    {
      key: "buy",
      title: "Projected next quarter",
      columns: ["Expected spend", "Likely buyers"],
      rows: stats.top_categories
        .slice(0, 3)
        .map((c) => ({ label: c.category, values: [money(c.expected_spend), num(c.likely_buyers)] })),
      note: stats.leans.length
        ? `Leans toward ${stats.leans.map((l) => `${l.category} (+${Math.round((l.lean - 1) * 100)}% vs. average)`).join(" and ")}.`
        : "No category stands out compared with other segments.",
      source: `segments.json ← ${CATEGORY_SCORES}, ${RAW}`,
    },
  ];
}

/** A category's two sections: how it has performed, and what's projected next quarter. */
export async function getCategoryInsightSlots(slug: string): Promise<InsightSlot[] | null> {
  const categories = await getCategories();
  const c = categories.find((x) => x.slug === slug);
  if (!c) return null;
  // Same share-of-spend comparison as the Categories page.
  const totalExpected = categories.reduce((s, x) => s + x.expected_spend, 0);
  const totalRecent = categories.reduce((s, x) => s + x.revenue_last_90, 0);
  const change = c.revenue_last_90 > 0 ? c.expected_spend / totalExpected / (c.revenue_last_90 / totalRecent) - 1 : 0;
  const n = categories.length;
  const rankRevenue = n + 1 - c.rank_by_revenue; // ranks are stored with 1 = weakest
  const rankBuyers = n + 1 - c.rank_by_buyers;
  return [
    {
      key: "performance",
      title: "Performance",
      columns: ["This category"],
      rows: [
        { label: "Revenue, Dec 2010 – Dec 2011", values: [`${money(c.revenue)} (#${rankRevenue} of ${n})`] },
        { label: "Revenue, last 90 days", values: [money(c.revenue_last_90)] },
        { label: "Customers who bought it, Dec 2010 – Dec 2011", values: [`${num(c.buyers)} (#${rankBuyers} of ${n})`] },
      ],
      source: `categories.json ← ${RAW}`,
    },
    {
      key: "projected",
      title: "Projected next quarter",
      columns: ["This category"],
      rows: [
        { label: "Expected spend", values: [money(c.expected_spend)] },
        {
          label: "Change in its share of all category spend (projected next quarter vs last 90 days; not a change in its own spend)",
          values: [`${change >= 0 ? "+" : ""}${pct(change)}`],
        },
        { label: "Likely buyers (50%+ chance)", values: [num(c.likely_buyers)] },
        { label: "Likely new buyers (never bought it, 30%+)", values: [num(c.likely_new_buyers)] },
      ],
      source: `categories.json ← ${CATEGORY_SCORES}`,
    },
  ];
}

/** Everything the Insights / Strategy endpoints need about a segment or category. */
export async function resolveSubject(kind: SubjectKind, slug: string) {
  if (kind === "category") {
    const c = (await getCategories()).find((x) => x.slug === slug);
    const slots = c ? await getCategoryInsightSlots(slug) : null;
    if (!c || !slots) return null;
    return { kind, slug, name: c.name, describe: `Product category: ${c.name}`, action: null as string | null, slots };
  }
  const seg = getSegment(slug);
  const slots = seg ? await getInsightSlots(seg.slug) : null;
  if (!seg || !slots) return null;
  return { kind, slug: seg.slug, name: seg.name, describe: `Customer segment: ${seg.name} (${seg.description})`, action: seg.action, slots };
}
