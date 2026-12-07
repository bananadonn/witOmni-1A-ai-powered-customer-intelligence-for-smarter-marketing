import Link from "next/link";
import { InfoTip } from "@/components/info-tip";
import { moneyShort, num, pct } from "@/lib/format";

const PROJECTION_TIP =
  "Each existing customer's chance of buying in the next 90 days × their usual number of orders × their average order, added up. New customers aren't included.";

/** Customers, likely to buy again, and projected revenue in one card (004 §3). */
export function CustomerSummary({
  customers,
  likelyPct,
  projected,
}: {
  customers: number;
  likelyPct: number;
  projected: number;
}) {
  const stats = [
    { label: "Customers", value: num(customers), href: "/customers" },
    {
      label: "Likely to buy again",
      value: pct(likelyPct),
      href: "/customers?chance=high,medium",
    },
    { label: "Projected next quarter", value: moneyShort(projected), info: PROJECTION_TIP },
  ];

  return (
    <section aria-label="Key numbers" className="glass rounded-2xl">
      {stats.map((s) => {
        const body = (
          <>
            <div className="flex items-center gap-1.5 text-sm text-secondary">
              {s.label} {"info" in s && s.info && <InfoTip text={s.info} label={s.label} />}
            </div>
            <div className="mt-2 text-4xl leading-none font-semibold tracking-[-0.03em]">{s.value}</div>
          </>
        );
        const cls = "block border-b border-white/5 px-6 py-5 first:rounded-t-2xl last:rounded-b-2xl last:border-0";
        return s.href ? (
          <Link key={s.label} href={s.href} className={`${cls} transition-colors hover:bg-white/[0.04]`}>
            {body}
          </Link>
        ) : (
          <div key={s.label} className={cls}>
            {body}
          </div>
        );
      })}
    </section>
  );
}
