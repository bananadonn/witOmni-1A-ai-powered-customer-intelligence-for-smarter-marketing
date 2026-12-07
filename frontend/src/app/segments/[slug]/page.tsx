import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { KpiTile } from "@/components/kpi-tile";
import { SegmentFolder } from "@/components/segments/segment-folder";
import { SegmentInsights } from "@/components/segments/segment-insights";
import { SegmentStrategy } from "@/components/segments/segment-strategy";
import { getInsightSlots } from "@/lib/assistant/insight-slots";
import { getOverview, getSegments } from "@/lib/data";
import { daysAgo, moneyShort, num, pct } from "@/lib/format";
import { GLOSSARY } from "@/lib/glossary";
import { getSegment, SEGMENTS } from "@/lib/segments";

export function generateStaticParams() {
  return SEGMENTS.map((s) => ({ slug: s.slug }));
}

// Segment page (spec 005). The slug is read inside Suspense so picker navigation stays instant.
export default function SegmentPage({ params }: PageProps<"/segments/[slug]">) {
  return (
    <Suspense fallback={<div className="h-96 animate-pulse rounded-[8px] bg-surface-1" />}>
      {params.then(({ slug }) => (
        <SegmentDetails slug={slug} />
      ))}
    </Suspense>
  );
}

async function SegmentDetails({ slug }: { slug: string }) {
  const segment = getSegment(slug);
  if (!segment || segment.slug !== slug) notFound();

  const [segments, overview, slots] = await Promise.all([getSegments(), getOverview(), getInsightSlots(slug)]);
  const stats = segments.find((s) => s.slug === segment.slug);
  if (!stats || !slots) notFound();

  return (
    <>
      <p className="mb-6 text-secondary">{segment.description}</p>

      <section aria-label="Key numbers" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiTile
          label={segment.slug === "at-risk-lapsed" ? "Revenue at risk" : "Revenue"}
          value={moneyShort(stats.revenue)}
          context={`${pct(stats.revenue_share)} of all revenue`}
        />
        <KpiTile
          label="Chance of buying again"
          value={pct(stats.avg_probability)}
          context="average in the next 90 days"
          info={GLOSSARY.chance}
        />
        <KpiTile label="Last bought" value={daysAgo(stats.medians.recency_days)} context="typical customer" />
      </section>

      <SegmentFolder
        insights={
          <SegmentInsights slug={segment.slug} name={segment.name} dataVersion={overview.scored_as_of} slots={slots} />
        }
        strategy={<SegmentStrategy slug={segment.slug} name={segment.name} />}
      />

      {/* The full, filterable list lives on the Customers page; this opens it filtered to the segment. */}
      <Link
        href={`/customers?segment=${segment.slug}`}
        className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-85"
      >
        Explore {num(stats.customers)} {segment.name} customers →
      </Link>
    </>
  );
}
