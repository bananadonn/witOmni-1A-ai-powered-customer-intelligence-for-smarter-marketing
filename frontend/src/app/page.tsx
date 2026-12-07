import { RevenueChart } from "@/components/charts/revenue-chart";
import { CustomerSummary } from "@/components/customer-summary";
import { Greeting } from "@/components/greeting";
import { CategoriesCard, CustomersCard, SegmentsCard } from "@/components/section-cards";
import { getCategories, getOverview, getRevenue } from "@/lib/data";

// Overview page (spec 004).
export default async function OverviewPage() {
  const [overview, categories, revenue] = await Promise.all([
    getOverview(),
    getCategories(),
    getRevenue(),
  ]);
  const top3 = [...categories]
    .sort((a, b) => b.expected_spend - a.expected_spend)
    .slice(0, 3)
    .map((c) => c.name);

  return (
    <>
      <Greeting />

      <section aria-label="Revenue" className="grid items-start gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <RevenueChart daily={revenue.daily} />
        </div>
        <CustomerSummary
          customers={overview.total_customers}
          likelyPct={overview.likely_to_repeat_pct}
          projected={revenue.projection.total}
        />
      </section>

      <div className="mt-16 grid gap-4 md:grid-cols-3">
        <SegmentsCard
          shares={overview.segments.map((s) => ({ slug: s.slug, customers: s.customers, share: s.customer_share }))}
        />
        <CustomersCard total={overview.total_customers} likelyPct={overview.likely_to_repeat_pct} />
        <CategoriesCard top={top3} />
      </div>
    </>
  );
}
