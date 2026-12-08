import { RevenueChart } from "@/components/charts/revenue-chart";
import { CustomerSummary } from "@/components/customer-summary";
import { CategoriesCard, CustomersCard, SegmentsCard, StrategiesCard } from "@/components/section-cards";
import { getOverview, getRevenue } from "@/lib/data";

// Overview page (spec 004).
export default async function OverviewPage() {
  const [overview, revenue] = await Promise.all([getOverview(), getRevenue()]);

  return (
    <>
      <h1 className="mb-10 text-3xl font-semibold tracking-[-0.03em] md:text-4xl">Dashboard</h1>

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

      <div className="mt-16 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <SegmentsCard />
        <CustomersCard />
        <CategoriesCard />
        <StrategiesCard />
      </div>
    </>
  );
}
