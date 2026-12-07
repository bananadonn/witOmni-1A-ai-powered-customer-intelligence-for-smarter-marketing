import Link from "next/link";
import { num, pct } from "@/lib/format";
import { SEGMENTS, type SegmentSlug } from "@/lib/segments";

const card = "block rounded-2xl border border-white/[0.08] p-6 transition-colors hover:border-white/20";

/** The segment to act on is the page's one point of color (--signal). */
const ACT_ON: SegmentSlug = "occasional-regulars";

export function SegmentsCard({ shares }: { shares: { slug: SegmentSlug; customers: number; share: number }[] }) {
  const act = shares.find((s) => s.slug === ACT_ON)!;
  const actName = SEGMENTS.find((s) => s.slug === ACT_ON)!.name;
  return (
    <Link href="/segments" className={card}>
      <div className="text-lg font-semibold tracking-tight">Segments</div>
      <div className="mt-6 flex h-2 gap-0.5" aria-hidden>
        {shares.map((s, i) => (
          <span
            key={s.slug}
            className={`rounded-full ${s.slug === ACT_ON ? "bg-signal" : ["bg-white/70", "bg-white/40", "bg-white/20", "bg-white/10"][i]}`}
            style={{ width: `${s.share * 100}%` }}
          />
        ))}
      </div>
      <p className="mt-4 text-sm text-secondary">
        <span className="font-medium text-signal">{num(act.customers)}</span> {actName} could be nudged into buying
        again.
      </p>
    </Link>
  );
}

const DOTS = 50;

export function CustomersCard({ total, likelyPct }: { total: number; likelyPct: number }) {
  const lit = Math.round(likelyPct * DOTS);
  return (
    <Link href="/customers" className={card}>
      <div className="text-lg font-semibold tracking-tight">Customers</div>
      <div className="mt-6 grid grid-cols-[repeat(25,minmax(0,1fr))] gap-1" aria-hidden>
        {Array.from({ length: DOTS }, (_, i) => (
          <span key={i} className={`aspect-square rounded-full ${i < lit ? "bg-white/80" : "bg-white/10"}`} />
        ))}
      </div>
      <p className="mt-4 text-sm text-secondary">
        {pct(likelyPct)} of {num(total)} are likely to buy again.
      </p>
    </Link>
  );
}

export function CategoriesCard({ top }: { top: string[] }) {
  return (
    <Link href="/categories" className={card}>
      <div className="text-lg font-semibold tracking-tight">Categories</div>
      <ol className="mt-5 space-y-1">
        {top.map((name, i) => (
          <li key={name} className={`truncate text-xl tracking-tight ${["text-primary", "text-white/50", "text-white/25"][i]}`}>
            {name}
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-secondary">Most likely to sell next.</p>
    </Link>
  );
}
