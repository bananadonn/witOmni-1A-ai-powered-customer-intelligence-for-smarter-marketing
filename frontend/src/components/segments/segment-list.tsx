"use client";

import Link from "next/link";
import { useEffect } from "react";
import { pct } from "@/lib/format";
import { SEGMENTS } from "@/lib/segments";
import { setHoveredSegment } from "./hover-store";

/** Editorial index of the segments (005): name, description, share of customers. */
export function SegmentList({ shares }: { shares: number[] }) {
  // Leaving the page shouldn't leave a segment lit in the chart.
  useEffect(() => () => setHoveredSegment(null), []);

  return (
    <ol aria-label="What each segment means" className="border-t border-white/[0.08]">
      {SEGMENTS.map((s, i) => (
        <li key={s.slug} className="border-b border-white/[0.08]">
          <Link
            href={`/segments/${s.slug}`}
            onMouseEnter={() => setHoveredSegment(i)}
            onMouseLeave={() => setHoveredSegment(null)}
            onFocus={() => setHoveredSegment(i)}
            onBlur={() => setHoveredSegment(null)}
            className="group grid items-baseline gap-x-10 gap-y-2 py-7 md:grid-cols-[16rem_1fr_auto]"
          >
            <span>
              <span className="text-2xl font-semibold tracking-tight">{s.name}</span>
              <span
                aria-hidden
                className="mt-2 block h-0.5 w-6 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                style={{ background: `var(--seg-${s.slug})` }}
              />
            </span>
            <span className="max-w-md text-secondary transition-colors group-hover:text-primary">{s.description}</span>
            <span className="text-4xl font-semibold tracking-[-0.03em] text-white/25 tabular-nums transition-colors group-hover:text-white/60">
              {pct(shares[i])}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}
