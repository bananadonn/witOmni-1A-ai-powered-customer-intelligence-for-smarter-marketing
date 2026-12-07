"use client";

import { useRouter, useSelectedLayoutSegment } from "next/navigation";
import { useState } from "react";
import { SEGMENTS } from "@/lib/segments";
import { useHoveredSegment } from "./hover-store";
import { type CloudData, SegmentCloud } from "./segment-cloud";

const STOPS = [{ name: "All", href: "/segments" }, ...SEGMENTS.map((s) => ({ name: s.name, href: `/segments/${s.slug}` }))];

/**
 * Segment picker + 3D cloud (005). Lives in the segments layout, so the chart
 * stays mounted and fades between segments as the URL changes.
 */
export function SegmentExplorer({ data, counts }: { data: CloudData; counts: number[] }) {
  const router = useRouter();
  const hovered = useHoveredSegment(); // a row in the segment list, if any
  const slug = useSelectedLayoutSegment();
  const fromUrl = Math.max(0, SEGMENTS.findIndex((s) => s.slug === slug) + 1);

  // Follow the URL, but switch instantly on click (before navigation finishes).
  const [stop, setStop] = useState(fromUrl);
  const [lastUrl, setLastUrl] = useState(fromUrl);
  if (fromUrl !== lastUrl) {
    setLastUrl(fromUrl);
    setStop(fromUrl);
  }

  const go = (i: number) => {
    setStop(i);
    router.push(STOPS[i].href, { scroll: false });
  };

  const total = counts.reduce((a, b) => a + b, 0);
  const count = stop === 0 ? total : counts[stop - 1];

  return (
    <section aria-label="Segment explorer" className="mb-12">
      <div className="flex flex-wrap items-end justify-between gap-6 border-b border-white/[0.08]">
        <nav aria-label="Segments" className="-mb-px flex flex-wrap gap-x-6">
          {STOPS.map((s, i) => (
            <button
              key={s.href}
              type="button"
              aria-current={i === stop ? "page" : undefined}
              onClick={() => go(i)}
              className={`border-b-2 pb-3 text-sm transition-colors ${
                i === stop ? "border-white text-primary" : "border-transparent text-muted hover:text-secondary"
              }`}
            >
              {s.name}
            </button>
          ))}
        </nav>
        <div className="pb-3 text-right" aria-live="polite">
          <span className="text-2xl font-semibold tracking-tight tabular-nums">{count.toLocaleString("en-GB")}</span>
          <span className="ml-2 text-sm text-muted">customers</span>
        </div>
      </div>
      <SegmentCloud data={data} selected={hovered ?? (stop === 0 ? null : stop - 1)} />
    </section>
  );
}
