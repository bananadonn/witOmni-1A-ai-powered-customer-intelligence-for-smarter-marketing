"use client";

import type { Range } from "@/lib/customer-filters";

/** Nearest stop index for a value. */
function indexOf(stops: readonly number[], v: number) {
  let best = 0;
  stops.forEach((s, i) => {
    if (Math.abs(s - v) < Math.abs(stops[best] - v)) best = i;
  });
  return best;
}

/**
 * Two-handle slider over fixed stops. The first stop means "no minimum" and the
 * last means "no maximum", so dragging a handle to the end clears that side.
 * Two native range inputs on one track: keyboard and screen readers work as usual.
 */
export function RangeSlider({
  stops,
  value,
  onChange,
  label,
  format,
}: {
  stops: readonly number[];
  value: Range;
  onChange: (r: Range) => void;
  label: string;
  format: (v: number) => string;
}) {
  const last = stops.length - 1;
  const lo = value[0] === null ? 0 : indexOf(stops, value[0]);
  const hi = value[1] === null ? last : indexOf(stops, value[1]);
  const set = (a: number, b: number) => onChange([a === 0 ? null : stops[a], b === last ? null : stops[b]]);
  const pct = (i: number) => (i / last) * 100;

  return (
    <div>
      <div className="dual-range">
        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/10" />
        <div
          className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/70"
          style={{ left: `${pct(lo)}%`, right: `${100 - pct(hi)}%` }}
        />
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={lo}
          onChange={(e) => set(Math.min(Number(e.target.value), hi), hi)}
          aria-label={`${label}: minimum`}
          aria-valuetext={lo === 0 ? "No minimum" : format(stops[lo])}
        />
        <input
          type="range"
          min={0}
          max={last}
          step={1}
          value={hi}
          onChange={(e) => set(lo, Math.max(Number(e.target.value), lo))}
          aria-label={`${label}: maximum`}
          aria-valuetext={hi === last ? "No maximum" : format(stops[hi])}
        />
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted tabular-nums">
        <span>{format(stops[0])}</span>
        <span>{format(stops[last])}+</span>
      </div>
    </div>
  );
}
