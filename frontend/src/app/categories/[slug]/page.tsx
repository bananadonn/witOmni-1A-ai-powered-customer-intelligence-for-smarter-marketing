import Link from "next/link";
import { notFound } from "next/navigation";
import { InfoTip } from "@/components/info-tip";
import { SegmentFolder } from "@/components/segments/segment-folder";
import { SegmentInsights } from "@/components/segments/segment-insights";
import { SegmentStrategy } from "@/components/segments/segment-strategy";
import { getCategoryInsightSlots } from "@/lib/assistant/insight-slots";
import { getCategories, getCategory, getOverview } from "@/lib/data";
import { money, num } from "@/lib/format";
import { EARLIER_WINDOW_NOTE, GLOSSARY } from "@/lib/glossary";

export async function generateStaticParams() {
  const categories = await getCategories();
  return categories.map((c) => ({ slug: c.slug }));
}

// One category page (spec 007 §3): key numbers, the Insights / Strategy workspace, then who to target.
export default async function CategoryPage({
  params,
}: PageProps<"/categories/[slug]">) {
  const { slug } = await params;
  const [categories, detail, overview, slots] = await Promise.all([
    getCategories(),
    getCategory(slug),
    getOverview(),
    getCategoryInsightSlots(slug),
  ]);
  const summary = categories.find((c) => c.slug === slug);
  if (!summary || !detail || !slots) notFound();

  const spendTip = overview.category_scores_current
    ? GLOSSARY.expectedSpend
    : `${GLOSSARY.expectedSpend} ${EARLIER_WINDOW_NOTE}`;

  const stats: { label: string; value: string; info?: string }[] = [
    { label: "Customers who bought it", value: num(summary.buyers) },
    { label: "Past revenue", value: money(summary.revenue) },
    { label: "Likely buyers next quarter", value: num(summary.likely_buyers) },
    {
      label: "Projected next quarter",
      value: money(summary.expected_spend),
      info: spendTip,
    },
  ];

  return (
    <>
      <Link
        href="/categories"
        className="text-sm text-muted transition-colors hover:text-primary"
      >
        ← All categories
      </Link>
      <h1 className="mt-8 text-5xl font-semibold tracking-[-0.04em] md:text-7xl">
        {summary.name}
      </h1>

      <section
        aria-label="Key numbers"
        className="mt-12 grid grid-cols-2 border-y border-white/[0.08] md:grid-cols-4"
      >
        {stats.map((s, i) => (
          <div
            key={s.label}
            className={`py-5 ${i > 0 ? "md:border-l md:border-white/[0.08] md:pl-6" : ""} ${i % 2 ? "border-l border-white/[0.08] pl-6" : ""}`}
          >
            <div className="flex items-center gap-1.5 text-sm text-secondary">
              {s.label}
              {s.info && <InfoTip text={s.info} label={s.label} />}
            </div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
              {s.value}
            </div>
          </div>
        ))}
      </section>

      <SegmentFolder
        insights={
          <SegmentInsights
            kind="category"
            slug={summary.slug}
            name={summary.name}
            dataVersion={overview.scored_as_of}
            slots={slots}
          />
        }
        strategy={
          <SegmentStrategy
            kind="category"
            slug={summary.slug}
            name={summary.name}
          />
        }
      />

      {/* The full, filterable lists live on the Customers page; these open it filtered to this category. */}
      <div className="mt-8 flex flex-wrap gap-3">
        {summary.likely_buyers > 0 && (
          <Link
            href={`/customers?likely=${summary.slug}`}
            className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-85"
          >
            Explore {num(summary.likely_buyers)} likely buyers →
          </Link>
        )}
        {summary.likely_new_buyers > 0 && (
          <Link
            href={`/customers?new=${summary.slug}`}
            className="inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-sm font-medium text-primary transition-colors hover:bg-white/5"
          >
            {num(summary.likely_new_buyers)} likely new buyers →
          </Link>
        )}
      </div>
    </>
  );
}
