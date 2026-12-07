import Link from "next/link";
import { CategoryTreemap, type TreemapCategory } from "@/components/categories/category-treemap";
import { InfoTip } from "@/components/info-tip";
import { getCategories, getOverview } from "@/lib/data";
import { moneyShort, num } from "@/lib/format";
import { EARLIER_WINDOW_NOTE, GLOSSARY } from "@/lib/glossary";

const GROWTH_TIP =
  "Each category's share of projected next-quarter spend, compared with its share of actual spend in the last 90 days. Shares, not totals: the last 90 days include the Christmas peak and the projection only counts existing customers, so totals would make almost everything look like it's falling.";

// All categories page (spec 007): the few that need attention first, then all 27 as one treemap.
export default async function CategoriesPage() {
  const [categories, overview] = await Promise.all([getCategories(), getOverview()]);
  const tip = overview.category_scores_current
    ? GLOSSARY.categoryOpportunity
    : `${GLOSSARY.categoryOpportunity} ${EARLIER_WINDOW_NOTE}`;

  const totalExpected = categories.reduce((s, c) => s + c.expected_spend, 0);
  const totalRecent = categories.reduce((s, c) => s + c.revenue_last_90, 0);
  const rows: TreemapCategory[] = categories.map((c) => ({
    slug: c.slug,
    name: c.name,
    expected: c.expected_spend,
    change: c.revenue_last_90 > 0 ? c.expected_spend / totalExpected / (c.revenue_last_90 / totalRecent) - 1 : 0,
    likelyNew: c.likely_new_buyers,
    revenueLast90: c.revenue_last_90,
    revenue: c.revenue,
    buyers: c.buyers,
    likelyBuyers: c.likely_buyers,
  }));

  const byChange = [...rows].sort((a, b) => b.change - a.change);
  const lists: { title: string; tip?: string; items: { row: TreemapCategory; value: string }[] }[] = [
    { title: "Growing", tip: GROWTH_TIP, items: byChange.slice(0, 3).map((row) => ({ row, value: `▲ ${Math.round(row.change * 100)}%` })) },
    {
      title: "Slowing",
      tip: GROWTH_TIP,
      items: byChange.slice(-3).reverse().map((row) => ({ row, value: `▼ ${Math.abs(Math.round(row.change * 100))}%` })),
    },
    {
      title: "Most new buyers",
      tip: "Customers who have never bought the category but have at least a 30% chance of buying it next quarter.",
      items: [...rows].sort((a, b) => b.likelyNew - a.likelyNew).slice(0, 3).map((row) => ({ row, value: num(row.likelyNew) })),
    },
  ];

  return (
    <>
      <h1 className="text-5xl font-semibold tracking-[-0.04em] md:text-7xl">Categories</h1>
      <p className="mt-4 flex items-center gap-2 text-secondary">
        <span>
          <span className="font-medium text-primary">{moneyShort(totalExpected)}</span> projected across all{" "}
          {categories.length} categories next quarter
        </span>
        <InfoTip text={tip} label="projected spend" />
      </p>

      <section aria-label="Highlights" className="mt-12 grid gap-10 md:grid-cols-3">
        {lists.map((l) => (
          <div key={l.title}>
            <h2 className="flex items-center gap-1.5 text-sm text-secondary">
              {l.title} {l.tip && <InfoTip text={l.tip} label={l.title} />}
            </h2>
            <ol className="mt-3">
              {l.items.map(({ row, value }) => (
                <li key={row.slug} className="border-t border-white/[0.06]">
                  <Link
                    href={`/categories/${row.slug}`}
                    className="flex items-baseline justify-between gap-4 py-3 transition-colors hover:text-primary"
                  >
                    <span className="truncate text-lg font-semibold tracking-tight">{row.name}</span>
                    <span className="shrink-0 text-sm text-secondary tabular-nums">{value}</span>
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </section>

      <section aria-label="All categories" className="mt-16">
        <h2 className="mb-4 text-lg font-semibold tracking-tight">All {categories.length} categories</h2>
        <CategoryTreemap categories={rows} />
      </section>
    </>
  );
}
