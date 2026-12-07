import { Suspense } from "react";
import type { CloudData } from "@/components/segments/segment-cloud";
import { SegmentExplorer } from "@/components/segments/segment-explorer";
import { getCustomers } from "@/lib/data";
import { SEGMENTS } from "@/lib/segments";

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Segments section: the slider + 3D cloud stay mounted while the segment below changes. */
export default async function SegmentsLayout({ children }: LayoutProps<"/segments">) {
  const customers = await getCustomers();
  const index = new Map(SEGMENTS.map((s, i) => [s.slug as string, i]));

  // Scale each axis 0–1 here so the client gets small numbers. Orders and spend are
  // log-spaced (a few huge customers would squash everyone else); ticks show real values.
  const maxDays = Math.max(...customers.map((c) => c.recency_days));
  const maxOrders = Math.max(...customers.map((c) => c.invoice_count));
  const spends = customers.map((c) => c.total_spend);
  const minSpend = Math.min(...spends);
  const maxSpend = Math.max(...spends);
  const lo = Math.log(minSpend);
  const span = Math.log(maxSpend) - lo;

  const data: CloudData = {
    x: customers.map((c) => r3(c.recency_days / maxDays)),
    y: customers.map((c) => r3(Math.log(c.invoice_count) / Math.log(maxOrders))),
    z: customers.map((c) => r3((Math.log(c.total_spend) - lo) / span)),
    s: customers.map((c) => index.get(c.segment) ?? 0),
    maxDays,
    maxOrders,
    minSpend,
    maxSpend,
  };
  const counts = SEGMENTS.map((_, i) => data.s.filter((s) => s === i).length);

  return (
    <>
      <h1 className="mb-8 text-5xl font-semibold tracking-[-0.04em] md:text-7xl">Segments</h1>
      {/* The segment picker reads the selected segment from the URL. */}
      <Suspense fallback={<div className="mb-12 h-[400px] md:h-[460px]" />}>
        <SegmentExplorer data={data} counts={counts} />
      </Suspense>
      {children}
    </>
  );
}
