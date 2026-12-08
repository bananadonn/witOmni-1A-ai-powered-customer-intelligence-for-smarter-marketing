import Link from "next/link";
import type { ReactNode } from "react";

// Overview section cards: a title and a small picture of the page it opens,
// drawn in the same style (monochrome, thin lines, one orange accent).

const card = "group block rounded-2xl border border-white/[0.08] p-6 transition-colors hover:border-white/20";

function Card({ href, title, children }: { href: string; title: string; children: ReactNode }) {
  return (
    <Link href={href} className={card}>
      <div className="text-lg font-semibold tracking-tight">{title}</div>
      <div className="mt-5 opacity-80 transition-opacity group-hover:opacity-100">{children}</div>
    </Link>
  );
}

const W = 320;
const H = 180;
const r1 = (v: number) => Math.round(v * 10) / 10;

/** Small deterministic random generator, so server and browser draw the same picture. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

// Isometric projection shared by the segment and category pictures.
const iso = (x: number, y: number, z: number, ox: number, oy: number, k = 1) => ({
  x: r1(ox + (x - y) * 0.87 * k),
  y: r1(oy + ((x + y) * 0.5 - z) * k),
});

// ── Segments: the 3D customer cloud on its floor grid ──────────────────────

const CLUSTERS = [
  { cx: 25, cy: 30, cz: 44, n: 30, spread: 22, fill: "rgba(255,255,255,0.85)" },
  { cx: 80, cy: 70, cz: 34, n: 34, spread: 24, fill: "var(--signal)" },
  { cx: 100, cy: 18, cz: 16, n: 26, spread: 20, fill: "rgba(255,255,255,0.45)" },
  { cx: 35, cy: 100, cz: 10, n: 26, spread: 20, fill: "rgba(255,255,255,0.25)" },
];

const CLOUD = (() => {
  const rand = seeded(7);
  const g = () => (rand() + rand() + rand() - 1.5) / 1.5;
  return CLUSTERS.flatMap((c) =>
    Array.from({ length: c.n }, () => {
      const p = iso(c.cx + g() * c.spread, c.cy + g() * c.spread, Math.max(2, c.cz + g() * c.spread * 0.8), 160, 44, 1.1);
      return { ...p, fill: c.fill };
    }),
  ).sort((a, b) => a.y - b.y);
})();

function SegmentsPicture() {
  const lines = [0, 30, 60, 90, 120].flatMap((t) => [
    [iso(t, 0, 0, 160, 44, 1.1), iso(t, 120, 0, 160, 44, 1.1)],
    [iso(0, t, 0, 160, 44, 1.1), iso(120, t, 0, 160, 44, 1.1)],
  ]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden>
      {lines.map(([a, b], i) => (
        <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(255,255,255,0.08)" />
      ))}
      {CLOUD.map((p, i) => (
        <circle key={i} cx={p.x} cy={p.y} r={2.2} fill={p.fill} />
      ))}
    </svg>
  );
}

// ── Customers: the search box above a few result rows ──────────────────────

const ROWS = [
  { id: 58, seg: "rgba(255,255,255,0.85)", chance: 0.91 },
  { id: 46, seg: "var(--signal)", chance: 0.74 },
  { id: 52, seg: "rgba(255,255,255,0.85)", chance: 0.62 },
  { id: 40, seg: "rgba(255,255,255,0.45)", chance: 0.38 },
];

function CustomersPicture() {
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden>
      <rect x={50} y={6} width={220} height={28} rx={14} fill="rgba(255,255,255,0.04)" stroke="rgba(255,255,255,0.12)" />
      <circle cx={68} cy={20} r={5} fill="none" stroke="rgba(255,255,255,0.4)" strokeWidth={1.5} />
      <line x1={72} y1={24} x2={76} y2={28} stroke="rgba(255,255,255,0.4)" strokeWidth={1.5} />
      <rect x={84} y={17} width={70} height={6} rx={3} fill="rgba(255,255,255,0.15)" />
      {ROWS.map((r, i) => {
        const y = 58 + i * 30;
        return (
          <g key={i}>
            <line x1={0} y1={y - 12} x2={W} y2={y - 12} stroke="rgba(255,255,255,0.08)" />
            <rect x={4} y={y - 4} width={r.id} height={8} rx={4} fill="rgba(255,255,255,0.75)" />
            <circle cx={88} cy={y} r={3.5} fill={r.seg} />
            <rect x={98} y={y - 3} width={52} height={6} rx={3} fill="rgba(255,255,255,0.2)" />
            <rect x={176} y={y - 2} width={70} height={4} rx={2} fill="rgba(255,255,255,0.1)" />
            <rect x={176} y={y - 2} width={r1(70 * r.chance)} height={4} rx={2} fill="rgba(255,255,255,0.7)" />
            <rect x={276} y={y - 3} width={40} height={6} rx={3} fill="rgba(255,255,255,0.12)" />
          </g>
        );
      })}
    </svg>
  );
}

// ── Categories: the isometric block city ───────────────────────────────────

const BLOCKS: { x: number; y: number; w: number; d: number; h: number; hot?: boolean }[] = [
  { x: 0, y: 0, w: 46, d: 40, h: 62 },
  { x: 48, y: 0, w: 38, d: 40, h: 44, hot: true },
  { x: 88, y: 0, w: 30, d: 40, h: 34 },
  { x: 0, y: 42, w: 34, d: 34, h: 28 },
  { x: 36, y: 42, w: 30, d: 34, h: 22 },
  { x: 68, y: 42, w: 26, d: 34, h: 16 },
  { x: 96, y: 42, w: 22, d: 34, h: 12 },
  { x: 0, y: 78, w: 28, d: 30, h: 10 },
  { x: 30, y: 78, w: 26, d: 30, h: 8 },
  { x: 58, y: 78, w: 22, d: 30, h: 6 },
  { x: 82, y: 78, w: 18, d: 30, h: 5 },
  { x: 102, y: 78, w: 16, d: 30, h: 4 },
];

function CategoriesPicture() {
  const ox = 155;
  const oy = 64;
  const pts = (ps: { x: number; y: number }[]) => ps.map((p) => `${p.x},${p.y}`).join(" ");
  // Back to front: blocks further from the viewer are painted first.
  const order = [...BLOCKS].sort((a, b) => a.x + a.y - (b.x + b.y));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden>
      {order.map((b, i) => {
        const P = (x: number, y: number, z: number) => iso(x, y, z, ox, oy, 0.98);
        const top = [P(b.x, b.y, b.h), P(b.x + b.w, b.y, b.h), P(b.x + b.w, b.y + b.d, b.h), P(b.x, b.y + b.d, b.h)];
        const right = [P(b.x + b.w, b.y, b.h), P(b.x + b.w, b.y + b.d, b.h), P(b.x + b.w, b.y + b.d, 0), P(b.x + b.w, b.y, 0)];
        const left = [P(b.x, b.y + b.d, b.h), P(b.x + b.w, b.y + b.d, b.h), P(b.x + b.w, b.y + b.d, 0), P(b.x, b.y + b.d, 0)];
        const stroke = b.hot ? "var(--signal)" : "rgba(255,255,255,0.35)";
        return (
          <g key={i} stroke={stroke} strokeWidth={0.8} strokeLinejoin="round">
            <polygon points={pts(left)} fill="#141414" />
            <polygon points={pts(right)} fill="#101010" />
            <polygon points={pts(top)} fill={b.hot ? "rgba(255,106,61,0.22)" : "#1c1c1c"} />
          </g>
        );
      })}
    </svg>
  );
}

export function SegmentsCard() {
  return (
    <Card href="/segments" title="Segments">
      <SegmentsPicture />
    </Card>
  );
}

export function CustomersCard() {
  return (
    <Card href="/customers" title="Customers">
      <CustomersPicture />
    </Card>
  );
}

export function CategoriesCard() {
  return (
    <Card href="/categories" title="Categories">
      <CategoriesPicture />
    </Card>
  );
}

// ── Strategies: a stack of pages, like the Strategy tab ────────────────────

function StrategiesPicture() {
  const lines = [0.7, 0.9, 0.55, 0.8, 0.65];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-hidden>
      <rect x={96} y={34} width={150} height={140} rx={8} fill="#161616" stroke="rgba(255,255,255,0.06)" />
      <rect x={86} y={24} width={150} height={140} rx={8} fill="#1a1a1a" stroke="rgba(255,255,255,0.08)" />
      <rect x={76} y={14} width={150} height={140} rx={8} fill="#222" stroke="rgba(255,255,255,0.14)" />
      <rect x={92} y={32} width={84} height={8} rx={4} fill="rgba(255,255,255,0.8)" />
      <rect x={92} y={52} width={40} height={5} rx={2.5} fill="var(--signal)" />
      {lines.map((w, i) => (
        <g key={i}>
          <circle cx={95} cy={74 + i * 15} r={2} fill="rgba(255,255,255,0.35)" />
          <rect x={102} y={72 + i * 15} width={r1(106 * w)} height={4} rx={2} fill="rgba(255,255,255,0.18)" />
        </g>
      ))}
    </svg>
  );
}

export function StrategiesCard() {
  return (
    <Card href="/strategies" title="Strategies">
      <StrategiesPicture />
    </Card>
  );
}
