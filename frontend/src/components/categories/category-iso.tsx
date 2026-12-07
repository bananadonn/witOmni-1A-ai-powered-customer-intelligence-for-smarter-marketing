"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { money, moneyShort, num } from "@/lib/format";
import type { TreemapCategory } from "./category-treemap";

/*
 * 3D category view (007): a treemap built as rows on a tall, narrow floor, tilted
 * into an axonometric view. Each row is shifted sideways so its middle sits on one
 * centre line on screen: the rows stagger like bricks and the stack runs straight
 * down the page instead of drifting to one side. Blocks touch; footprint area is proportional to projected spend
 * and height grows with it, so big categories rise and small ones stay nearly flat.
 * Every name sits outside the blocks in a column on the left or right, joined to its
 * block by a thin leader line, so every block can be identified.
 */

const FW = 2500; // floor width: narrow, so there are few blocks across
const FD = 2640; // floor depth
const MIN_ROW = 150; // shallowest a row may be (layout units)
const TOP_ROW = 3; // blocks in the first row
const STAGGER = 0.6; // share of the full centring shift applied to each row
const GAP = 7; // hairline between blocks
const MAX_Z = 950;
const MIN_Z = 4;
const AX = (20 * Math.PI) / 180; // floor x axis: gently down to the right
const AY = (55 * Math.PI) / 180; // floor y axis: steeply down to the left
const FONT = 50; // every label, in layout units
const CHAR = 0.55; // average character width as a share of FONT
const LINE = FONT * 1.45; // minimum vertical gap between labels in a column
const COLUMN = 60; // distance from the blocks to each label column

const iso = (x: number, y: number, z: number): [number, number] => [
  x * Math.cos(AX) - y * Math.cos(AY),
  x * Math.sin(AX) + y * Math.sin(AY) - z,
];
const nearness = (x: number, y: number) => x * Math.sin(AX) + y * Math.sin(AY);
/**
 * Row ("strip") treemap: biggest first, each row filled while adding the next item
 * keeps blocks closer to square. Areas stay proportional to the values.
 * Returns rects in input order, before the sideways stagger.
 */
function stripTreemap(values: number[], width: number, depth: number) {
  const total = values.reduce((a, b) => a + b, 0);
  const order = values.map((v, i) => ({ i, area: (v / total) * width * depth })).sort((a, b) => b.area - a.area);
  const worst = (row: { area: number }[]) => {
    const h = row.reduce((s, r) => s + r.area, 0) / width;
    return Math.max(...row.map((r) => Math.max(r.area / h / h, h / (r.area / h))));
  };
  const rows: { i: number; area: number }[][] = [];
  let row: { i: number; area: number }[] = [];
  for (const it of order) {
    // The first row always takes TOP_ROW items; after that, add while blocks get squarer.
    const mustFill = rows.length === 0 && row.length < TOP_ROW;
    if (row.length && !mustFill && worst([...row, it]) > worst(row)) {
      rows.push(row);
      row = [];
    }
    row.push(it);
  }
  if (row.length) rows.push(row);

  const rects: { x: number; y: number; w: number; h: number; row: number }[] = new Array(values.length);
  let y = 0;
  rows.forEach((r, k) => {
    // A row of small items gets narrower (centred) rather than thinner, so it never
    // turns into slivers; areas stay the same.
    const sum = r.reduce((s, it) => s + it.area, 0);
    const h = Math.max(sum / width, MIN_ROW);
    let x = (width - sum / h) / 2;
    for (const it of r) {
      const w = it.area / h;
      rects[it.i] = { x, y, w, h, row: k };
      x += w;
    }
    y += h;
  });
  return rects;
}

const pts = (ps: [number, number, number][]) => ps.map((p) => iso(...p).map((v) => v.toFixed(1)).join(",")).join(" ");
/** Round coordinates to 0.1 so server and browser render identical numbers (no hydration mismatch). */
const r1 = (v: number) => Math.round(v * 10) / 10;

const ACCENT = "var(--signal)";
const pctChange = (c: number) => `${c >= 0 ? "+" : ""}${Math.round(c * 100)}%`;

/**
 * Roof shade: lighter = gaining share, darker = losing share. Solid greys, never
 * transparent, so nothing behind a block shows through it.
 */
function topFill(change: number) {
  const t = Math.max(-1, Math.min(1, change / 0.35));
  const g = Math.round(30 + (t + 1) * 16);
  return `rgb(${g} ${g} ${g})`;
}
// Solid wall and hover colours (the accent mixed into the dark background).
const WALL_RIGHT = "#0f0f0f";
const WALL_FRONT = "#161616";
const HOT = { top: "rgb(82 38 26)", front: "rgb(58 29 21)", right: "rgb(44 23 18)" };

/**
 * Draw order from the footprints themselves: a block is behind another if it lies
 * entirely behind it along x or along y (both axes point towards the viewer).
 * Topological sort, so staggered rows of different sizes still overlap correctly.
 */
function paintOrder<T extends { x: number; y: number; w: number; d: number }>(items: T[]): T[] {
  const eps = 0.01;
  const behind = (a: T, b: T) =>
    (a.y + a.d <= b.y + eps && !(b.x + b.w <= a.x + eps)) || (a.x + a.w <= b.x + eps && !(b.y + b.d <= a.y + eps));
  const n = items.length;
  const before = items.map(() => 0);
  const after: number[][] = items.map(() => []);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      if (i !== j && behind(items[i], items[j])) {
        after[i].push(j);
        before[j]++;
      }
  const near = (it: T) => nearness(it.x + it.w / 2, it.y + it.d / 2);
  const ready = items.map((_, i) => i).filter((i) => before[i] === 0);
  const out: T[] = [];
  while (ready.length) {
    ready.sort((a, b) => near(items[a]) - near(items[b]));
    const i = ready.shift()!;
    out.push(items[i]);
    for (const j of after[i]) if (--before[j] === 0) ready.push(j);
  }
  // Any cycle (shouldn't happen for non-overlapping footprints): fall back to centre depth.
  if (out.length < n) for (const it of [...items].sort((a, b) => near(a) - near(b))) if (!out.includes(it)) out.push(it);
  return out;
}

type Block = { c: TreemapCategory; i: number; x: number; y: number; w: number; d: number; z: number; inside: string[] | null };

/**
 * Chords through the centre of a roof (a parallelogram spanned by the floor's x edge
 * of length w and y edge of length d, as seen on screen): how wide a horizontal line
 * and how tall a vertical line can be before leaving the roof.
 */
function roofChords(w: number, d: number) {
  const u = [w * Math.cos(AX), w * Math.sin(AX)];
  const v = [-d * Math.cos(AY), d * Math.sin(AY)];
  const chord = (a: number, b: number) => {
    // Line through the centre along an axis: a = the component that must cancel.
    const s = Math.min(0.5, Math.abs(v[a]) / (2 * Math.abs(u[a]) || 1));
    return 2 * s * Math.abs(u[b] - (u[a] * v[b]) / v[a]);
  };
  return { width: chord(1, 0), height: chord(0, 1) };
}

/** Split a name onto two lines at the space closest to the middle. */
function twoLines(name: string): string[] {
  const spaces = [...name.matchAll(/ /g)].map((m) => m.index ?? 0);
  if (!spaces.length) return [name];
  const cut = spaces.reduce((best, s) => (Math.abs(s - name.length / 2) < Math.abs(best - name.length / 2) ? s : best));
  return [name.slice(0, cut), name.slice(cut + 1)];
}

/** Wrap a name into lines no wider than `width`, breaking only at spaces. */
function wrapTo(name: string, width: number): string[] {
  const textW = (s: string) => s.length * FONT * CHAR;
  const out: string[] = [];
  let line = "";
  for (const word of name.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (textW(next) > width && line) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

/** The name's lines (up to four) if it fits on the roof at the shared label size, otherwise null. */
function fitOnRoof(name: string, w: number, d: number): string[] | null {
  const { width, height } = roofChords(w, d);
  const textW = (s: string) => s.length * FONT * CHAR;
  // Lines away from the centre have less room on a slanted roof, so more lines get a narrower measure.
  for (const [room, maxLines] of [[0.85, 1], [0.72, 2], [0.68, 3], [0.68, 4]] as const) {
    const lines = maxLines === 1 ? [name] : maxLines === 2 ? twoLines(name) : wrapTo(name, width * room);
    if (
      lines.length <= maxLines &&
      Math.max(...lines.map(textW)) <= width * room &&
      lines.length * FONT * 1.15 <= height * 0.62
    )
      return lines;
  }
  return null;
}
type Label = { i: number; name: string; side: -1 | 1; ax: number; ay: number; y: number };

export function CategoryIso({ categories, match }: { categories: TreemapCategory[]; match: (name: string) => boolean }) {
  const router = useRouter();
  const [active, setActive] = useState<number | null>(null);

  const { blocks, labels, leftX, rightX } = useMemo(() => {
    const rects = stripTreemap(categories.map((c) => c.expected), FW, FD).map((r) => {
      // Stagger: shift the row part of the way towards the first row's screen column,
      // so the stack stays mostly centred with gentle steps.
      const cy = r.y + r.h / 2;
      return { ...r, x: r.x + (STAGGER * cy * Math.cos(AY)) / Math.cos(AX) };
    });
    const max = Math.max(...categories.map((c) => c.expected));
    const all: Block[] = categories.map((c, i) => {
      const r = rects[i];
      const w = Math.max(r.w - GAP, 1);
      const d = Math.max(r.h - GAP, 1);
      return {
        c,
        i,
        x: r.x + GAP / 2,
        y: r.y + GAP / 2,
        w,
        d,
        z: MIN_Z + (MAX_Z - MIN_Z) * (c.expected / max),
        // Big enough roof: the name goes on it. Otherwise it goes outside with a leader line.
        inside: fitOnRoof(c.name, w, d),
      };
    });

    // Label columns just outside the blocks' left and right edges.
    const xsAll = all.flatMap((b) => [iso(b.x, b.y + b.d, 0)[0], iso(b.x + b.w, b.y, 0)[0], iso(b.x, b.y + b.d, b.z)[0], iso(b.x + b.w, b.y, b.z)[0]]);
    const left = Math.min(...xsAll) - COLUMN;
    const right = Math.max(...xsAll) + COLUMN;

    // Names that don't fit on their roof all go in one column on the right (so the chart
    // can sit further left); each is pushed down just enough not to overlap the one above.
    const raw: Label[] = all.filter((b) => !b.inside).map((b) => {
      const [ax, ay] = iso(b.x + b.w / 2, b.y + b.d / 2, b.z).map(r1);
      return { i: b.i, name: b.c.name, side: 1 as const, ax, ay, y: ay };
    });
    for (const side of [-1, 1] as const) {
      let last = -Infinity;
      for (const l of raw.filter((r) => r.side === side).sort((a, b) => a.ay - b.ay)) {
        l.y = r1(Math.max(l.ay, last + LINE));
        last = l.y;
      }
    }

    const ordered = paintOrder(all);
    return { blocks: ordered, labels: raw, leftX: r1(left), rightX: r1(right) };
  }, [categories]);

  // Bounds: the blocks plus both label columns.
  const textW = (s: string) => s.length * FONT * CHAR;
  const xs = [
    ...labels.map((l) => (l.side < 0 ? leftX - textW(l.name) - 10 : rightX + textW(l.name) + 10)),
    ...blocks.flatMap((b) => [iso(b.x, b.y + b.d, 0)[0], iso(b.x + b.w, b.y, 0)[0]]),
  ];
  const ys = [
    ...labels.map((l) => l.y),
    ...blocks.flatMap((b) => [iso(b.x, b.y, b.z)[1], iso(b.x + b.w, b.y, b.z)[1], iso(b.x + b.w, b.y + b.d, 0)[1], iso(b.x, b.y + b.d, 0)[1]]),
  ];
  const pad = 30;
  const minX = Math.min(...xs) - pad;
  const maxX = Math.max(...xs) + pad;
  const minY = Math.min(...ys) - pad;
  const maxY = Math.max(...ys) + pad;

  const total = categories.reduce((s, c) => s + c.expected, 0);
  const hovered = active === null ? null : categories[active];

  const handlers = (i: number, slug: string) => ({
    onMouseEnter: () => setActive(i),
    onMouseLeave: () => setActive(null),
    onClick: () => router.push(`/categories/${slug}`),
  });

  return (
    // Breaks out of the page's content width (up to 1600px): chart on the left, details on the right.
    <div className="relative left-1/2 grid w-[min(1600px,calc(100vw-3rem))] -translate-x-1/2 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_360px]">
      <svg
        viewBox={`${minX.toFixed(0)} ${minY.toFixed(0)} ${(maxX - minX).toFixed(0)} ${(maxY - minY).toFixed(0)}`}
        role="img"
        aria-label={`3D view of all ${categories.length} categories: block size and height show projected next-quarter spend.`}
        className="block h-auto w-full"
      >
        {blocks.map((b) => {
          const { c, i, x, y, w, d, z } = b;
          const on = active === i;
          const dim = !match(c.name);
          const stroke = on ? ACCENT : "rgb(255 255 255 / 0.6)";
          const top = pts([[x, y, z], [x + w, y, z], [x + w, y + d, z], [x, y + d, z]]);
          const right = pts([[x + w, y, 0], [x + w, y + d, 0], [x + w, y + d, z], [x + w, y, z]]);
          const front = pts([[x, y + d, 0], [x + w, y + d, 0], [x + w, y + d, z], [x, y + d, z]]);
          const floors: string[] = [];
          if (on)
            for (let h = 12; h < z; h += 12) {
              floors.push(pts([[x + w, y, h], [x + w, y + d, h]]));
              floors.push(pts([[x, y + d, h], [x + w, y + d, h]]));
            }
          return (
            <g
              key={c.slug}
              role="link"
              tabIndex={0}
              aria-label={`${c.name}: ${moneyShort(c.expected)} projected next quarter, ${pctChange(c.change)} share vs last quarter`}
              {...handlers(i, c.slug)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              onKeyDown={(e) => e.key === "Enter" && router.push(`/categories/${c.slug}`)}
              className="cursor-pointer outline-none"
              style={{ opacity: dim ? 0.12 : 1, transition: "opacity 150ms" }}
            >
              <polygon points={right} fill={on ? HOT.right : WALL_RIGHT} stroke={stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <polygon points={front} fill={on ? HOT.front : WALL_FRONT} stroke={stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              <polygon points={top} fill={on ? HOT.top : topFill(c.change)} stroke={stroke} strokeWidth={1} vectorEffect="non-scaling-stroke" />
              {floors.map((f, k) => (
                <polyline key={k} points={f} fill="none" stroke={ACCENT} strokeOpacity={0.45} strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
              ))}
              {b.inside && (
                <text
                  x={r1(iso(x + w / 2, y + d / 2, z)[0])}
                  y={r1(iso(x + w / 2, y + d / 2, z)[1] - ((b.inside.length - 1) * FONT * 1.15) / 2 + FONT * 0.35)}
                  textAnchor="middle"
                  fontSize={FONT}
                  fontWeight={500}
                  fill={on ? ACCENT : "var(--text-primary)"}
                  style={{ pointerEvents: "none" }}
                >
                  {b.inside.map((line, k) => (
                    <tspan key={k} x={r1(iso(x + w / 2, y + d / 2, z)[0])} dy={k === 0 ? 0 : FONT * 1.15}>
                      {line}
                    </tspan>
                  ))}
                </text>
              )}
            </g>
          );
        })}

        {/* Labels and leader lines, drawn over the blocks. */}
        {labels.map((l) => {
          const c = categories[l.i];
          const on = active === l.i;
          const dim = !match(c.name);
          const colX = l.side < 0 ? leftX : rightX;
          return (
            <g
              key={c.slug}
              {...handlers(l.i, c.slug)}
              className="cursor-pointer"
              style={{ opacity: dim ? 0.12 : 1, transition: "opacity 150ms" }}
            >
              <polyline
                points={`${l.ax.toFixed(1)},${l.ay.toFixed(1)} ${(colX - l.side * 20).toFixed(1)},${l.y.toFixed(1)} ${colX.toFixed(1)},${l.y.toFixed(1)}`}
                fill="none"
                stroke={on ? ACCENT : "rgb(255 255 255 / 0.3)"}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <circle cx={l.ax} cy={l.ay} r={3} fill={on ? ACCENT : "rgb(255 255 255 / 0.7)"} />
              <text
                x={colX + l.side * 10}
                y={l.y + FONT * 0.35}
                textAnchor={l.side < 0 ? "end" : "start"}
                fontSize={FONT}
                fontWeight={500}
                fill={on ? ACCENT : "var(--text-primary)"}
              >
                {c.name}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Details on the right, pinned while scrolling: the hovered category, or the total. */}
      <aside aria-live="polite" className="lg:sticky lg:top-8">
        <div className="text-base text-secondary">{hovered ? "Category" : "All categories"}</div>
        <div className="mt-1 text-5xl leading-[1.05] font-semibold tracking-[-0.03em]">{hovered ? hovered.name : categories.length}</div>
        {hovered ? (
          <dl className="mt-8 space-y-4">
            {(
              [
                ["Projected next quarter", money(hovered.expected)],
                ["Share vs last 90 days", pctChange(hovered.change)],
                ["Revenue, last 90 days", money(hovered.revenueLast90)],
                ["Revenue, full year", money(hovered.revenue)],
                ["Current buyers", num(hovered.buyers)],
                ["Likely buyers (50%+)", num(hovered.likelyBuyers)],
                ["Likely new buyers (30%+)", num(hovered.likelyNew)],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="border-t border-white/[0.08] pt-3">
                <dt className="text-sm text-muted">{k}</dt>
                <dd className="mt-0.5 text-2xl font-semibold tracking-tight text-primary tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="mt-5 text-base text-muted">
            {moneyShort(total)} projected next quarter.
            <br />
            Hover a block or a name for details, click to see who to target.
          </p>
        )}
      </aside>
    </div>
  );
}
