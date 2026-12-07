import Link from "next/link";
import { Suspense } from "react";
import { MonthlyChart } from "@/components/charts/monthly-chart";
import { InfoTip } from "@/components/info-tip";
import { getCustomer, getOverview } from "@/lib/data";
import { chance, daysAgo, money, monthYear, num, pct } from "@/lib/format";
import { GLOSSARY } from "@/lib/glossary";
import { strategyHref } from "@/lib/links";
import { getSegment } from "@/lib/segments";
import type { CustomerDetail } from "@/lib/types";

export default function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  return (
    <>
      <Link href="/customers" className="text-sm text-muted transition-colors hover:text-primary">
        ← Back to customers
      </Link>
      {/* The ID is only known at request time (Cache Components). */}
      <Suspense fallback={<div className="mt-8 h-96" />}>
        {params.then(({ id }) => (
          <Profile id={id} />
        ))}
      </Suspense>
    </>
  );
}

// Customer profile (spec 006 §3).
async function Profile({ id }: { id: string }) {
  const customer = /^\d+$/.test(id) ? await getCustomer(Number(id)) : null;
  if (!customer) return <NotFound id={id} />;

  const overview = await getOverview();
  const segment = getSegment(customer.segment)!;
  const total = customer.monthly_spend.reduce((s, m) => s + m.spend, 0);
  const busiest = [...customer.monthly_spend].sort((a, b) => b.spend - a.spend)[0];

  const stats: { label: string; value: string; info?: string }[] = [
    { label: "Orders", value: num(customer.invoice_count) },
    { label: "Total spend", value: money(customer.total_spend) },
    { label: "Average order", value: money(customer.avg_order_value), info: GLOSSARY.aov },
    { label: "Last bought", value: daysAgo(customer.recency_days) },
  ];

  return (
    <div className="mt-8">
      <header className="grid items-start gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h1 className="text-5xl font-semibold tracking-[-0.04em] tabular-nums md:text-6xl">Customer {customer.id}</h1>
          <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-secondary">
            <Link href={`/segments/${segment.slug}`} className="inline-flex items-center gap-2 hover:text-primary">
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: `var(--seg-${segment.slug})` }} />
              {segment.name}
            </Link>
            {customer.country && (
              <>
                <span aria-hidden className="text-muted">·</span>
                <span>{customer.country}</span>
              </>
            )}
          </p>
          <Link
            href={strategyHref(`Give me a strategy for customer ${customer.id}`)}
            className="mt-6 inline-flex rounded-full bg-white px-5 py-2.5 text-sm font-medium text-black transition-opacity hover:opacity-85"
          >
            Generate strategy
          </Link>
        </div>

        {/* The one glass card: the number that matters most. */}
        <section aria-label="Chance of buying again" className="glass rounded-2xl px-6 py-5">
          <div className="flex items-center gap-1.5 text-sm text-secondary">
            Chance of buying again <InfoTip text={GLOSSARY.chance} label="chance of buying again" />
          </div>
          <div className="mt-2 text-5xl leading-none font-semibold tracking-[-0.03em]">{chance(customer.probability)}</div>
          <div aria-hidden className="mt-4 h-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-white/70" style={{ width: `${customer.probability * 100}%` }} />
          </div>
          <p className="mt-2 text-xs text-muted">in the next 90 days</p>
        </section>
      </header>

      <section aria-label="Key numbers" className="mt-12 grid grid-cols-2 border-y border-white/[0.08] md:grid-cols-4">
        {stats.map((s, i) => (
          <div key={s.label} className={`py-5 ${i > 0 ? "md:border-l md:border-white/[0.08] md:pl-6" : ""} ${i % 2 ? "border-l border-white/[0.08] pl-6 md:pl-6" : ""}`}>
            <div className="flex items-center gap-1.5 text-sm text-secondary">
              {s.label}
              {s.info && <InfoTip text={s.info} label={s.label} />}
            </div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{s.value}</div>
          </div>
        ))}
      </section>

      <section className="mt-14">
        <h2 className="text-lg font-semibold tracking-tight">What they&apos;re likely to buy next</h2>
        <LikelyNext customer={customer} />
      </section>

      <section className="mt-14">
        <h2 className="text-lg font-semibold tracking-tight">Purchase history</h2>
        <MonthlyChart
          data={customer.monthly_spend}
          ariaLabel={`Spent ${money(total)} in total; busiest month ${monthYear(`${busiest.month}-01`)} with ${money(busiest.spend)}.`}
        />
      </section>

      <section className="mt-14">
        <h2 className="text-lg font-semibold tracking-tight">More details</h2>
        <MoreDetails customer={customer} scoredAsOf={overview.scored_as_of} />
      </section>
    </div>
  );
}

function LikelyNext({ customer }: { customer: CustomerDetail }) {
  const tops = customer.top_categories;
  if (!tops || tops.length === 0) {
    return <p className="mt-4 text-sm text-secondary">Not enough history for category predictions.</p>;
  }
  const max = Math.max(...tops.map((t) => t.expected_spend), 1);
  return (
    <ol className="mt-4">
      <li className="hidden grid-cols-[minmax(0,14rem)_1fr_4rem_6.5rem_6rem] gap-4 pb-2 text-xs text-muted sm:grid">
        <span>Category</span>
        <span />
        <span className="text-right">Chance</span>
        <span className="text-right">Expected spend</span>
        <span />
      </li>
      {tops.map((t) => (
        <li key={t.slug} className="border-t border-white/[0.06]">
          <Link
            href={`/categories/${t.slug}`}
            className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-4 py-3 text-sm transition-colors hover:bg-white/[0.02] sm:grid-cols-[minmax(0,14rem)_1fr_4rem_6.5rem_6rem]"
          >
            <span className="truncate">{t.category}</span>
            <span aria-hidden className="h-1 overflow-hidden rounded-full bg-white/10">
              <span className="block h-full rounded-full bg-white/70" style={{ width: `${Math.max((t.expected_spend / max) * 100, 2)}%` }} />
            </span>
            <span className="text-right tabular-nums" title="Chance to buy this category">
              {chance(t.buy_probability)}
            </span>
            <span className="hidden text-right text-secondary tabular-nums sm:inline" title={GLOSSARY.expectedSpend}>
              {money(t.expected_spend)}
            </span>
            <span className="hidden text-right text-xs text-muted sm:inline">{t.already_buys ? "Already buys" : "New"}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

function MoreDetails({ customer, scoredAsOf }: { customer: CustomerDetail; scoredAsOf: string }) {
  const f = customer.features;
  const since =
    f.customer_age_days != null
      ? monthYear(new Date(Date.parse(scoredAsOf) - f.customer_age_days * 86_400_000).toISOString())
      : "—";
  const gap =
    customer.invoice_count <= 1 || !f.mean_order_gap_days ? "Only one order" : `${num(f.mean_order_gap_days)} days`;
  const items: [string, string][] = [
    ["Customer since", since],
    ["Items bought", f.total_items != null ? num(f.total_items) : "—"],
    ["Different products", f.unique_products != null ? num(f.unique_products) : "—"],
    ["Average days between orders", gap],
    ["Products bought more than once", f.repeat_purchase_rate != null ? pct(f.repeat_purchase_rate) : "—"],
  ];
  return (
    <dl className="mt-4 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3">
      {items.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-4 border-t border-white/[0.06] py-3 text-sm">
          <dt className="text-secondary">{k}</dt>
          <dd className="font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function NotFound({ id }: { id: string }) {
  return (
    <div className="mx-auto mt-16 max-w-xl text-center">
      <h1 className="text-3xl font-semibold tracking-tight">No customer with ID {id}</h1>
      <form action="/customers" className="mt-6">
        <label htmlFor="nf-search" className="sr-only">
          Find a customer by ID
        </label>
        <input
          id="nf-search"
          name="q"
          inputMode="numeric"
          placeholder="Find a customer by ID…"
          className="glass w-full rounded-2xl px-5 py-4 text-primary outline-none placeholder:text-muted"
        />
      </form>
    </div>
  );
}
