"use client";

import { useEffect, useRef } from "react";
import { SEGMENTS } from "@/lib/segments";

/** One customer: x = recency, y = orders, z = spend, all scaled 0–1; s = segment index. */
export interface CloudData {
  x: number[];
  y: number[];
  z: number[];
  s: number[];
  /** Real values at the ends of each axis, for tick labels. */
  maxDays: number;
  maxOrders: number;
  minSpend: number;
  maxSpend: number;
}

const GREY: [number, number, number] = [70, 70, 70];
const COLORS = SEGMENTS.map((s) => hexToRgb(s.color.dark));
const FADE_SPEED = 0.12; // per frame, toward the target highlight

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function moneyTick(v: number) {
  return v >= 1000 ? `£${v / 1000}K` : `£${v}`;
}

/**
 * 3D dot cloud of every customer from one fixed angle (005). `selected` = segment
 * index to highlight, or null for all. Unselected segments fade to grey.
 */
export function SegmentCloud({ data, selected }: { data: CloudData; selected: number | null }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The draw loop reads the latest selection from this ref, so it isn't restarted on every change.
  const selectedRef = useRef(selected);
  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const n = data.x.length;
    const order = new Uint32Array(n).map((_, i) => i);
    const depth = new Float32Array(n);
    const px = new Float32Array(n);
    const py = new Float32Array(n);
    const pf = new Float32Array(n);
    // Highlight level per segment, 0 = grey, 1 = full colour; eases toward the target.
    const level = SEGMENTS.map(() => 1);

    // Wide camera: turned a little more to face the front, original height.
    const yaw = -0.62;
    const pitch = 0.42;
    let width = 0;
    let height = 0;
    let frame = 0;
    let dirty = true; // redraw needed even if the fade has settled

    /** World point (each axis −0.5…0.5, z up) → screen x, y, depth, perspective factor. */
    const project = (wx: number, wy: number, wz: number) => {
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const x1 = wx * cy - wy * sy;
      const d1 = wx * sy + wy * cy;
      const up = wz * Math.cos(pitch) + d1 * Math.sin(pitch);
      const dz = d1 * Math.cos(pitch) - wz * Math.sin(pitch);
      const f = 4 / (4 + dz); // weaker perspective: flatter, less distorted
      const scale = Math.min(width * 0.55, height * 0.56);
      return { x: width / 2 + x1 * scale * f, y: height / 2 - 34 - up * scale * f, d: dz, f };
    };

    const resize = () => {
      const dpr = window.devicePixelRatio || 1;
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // Fixed view: project and depth-sort once per size, not every frame.
      for (let i = 0; i < n; i++) {
        const p = project(data.x[i] - 0.5, data.y[i] - 0.5, data.z[i] - 0.5);
        px[i] = p.x;
        py[i] = p.y;
        pf[i] = p.f;
        depth[i] = p.d;
      }
      order.sort((a, b) => depth[b] - depth[a]); // far first
      dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    resize();

    const line = (a: number[], b: number[], alpha: number) => {
      const p = project(a[0], a[1], a[2]);
      const q = project(b[0], b[1], b[2]);
      ctx.strokeStyle = `rgba(255,255,255,${alpha})`;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(q.x, q.y);
      ctx.stroke();
    };

    const label = (w: number[], text: string, color = "#6b6b6b", size = 11) => {
      const p = project(w[0], w[1], w[2]);
      ctx.fillStyle = color;
      ctx.font = `${size}px Inter, system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText(text, p.x, p.y);
    };

    const drawAxes = () => {
      const h = 0.5;
      // Faint floor grid instead of a full box: grounds the dots without boxing them in.
      ctx.lineWidth = 1;
      for (let k = 1; k < 4; k++) {
        const v = -h + k * 0.25;
        line([v, -h, -h], [v, h, -h], 0.07);
        line([-h, v, -h], [h, v, -h], 0.07);
      }
      ctx.lineWidth = 1.5;
      line([-h, h, -h], [h, h, -h], 0.1); // far floor edges close the grid
      line([-h, -h, -h], [-h, h, -h], 0.1);
      // Back walls only (the far corner is x = −h, y = +h at this fixed angle); the front stays open.
      line([-h, h, -h], [-h, h, h], 0.14);
      line([h, h, -h], [h, h, h], 0.14);
      line([-h, -h, h], [-h, h, h], 0.14);
      line([-h, h, h], [h, h, h], 0.14);
      // The three labelled axes.
      ctx.lineWidth = 2;
      line([-h, -h, -h], [h, -h, -h], 0.45);
      line([h, -h, -h], [h, h, -h], 0.45);
      line([-h, -h, -h], [-h, -h, h], 0.45);

      // Three quiet ticks per axis; each axis title sits at the far end of its axis.
      const tick = "#555555";
      const title = "#8a8a8a";
      for (const d of [0, 180, 360].filter((d) => d <= data.maxDays))
        label([d / data.maxDays - h, -h - 0.06, -h - 0.04], String(d), tick, 10);
      label([h + 0.1, -h - 0.1, -h - 0.04], "Days since last purchase", title, 11);

      for (const o of [1, 10, 100].filter((o) => o <= data.maxOrders))
        label([h + 0.07, Math.log(o) / Math.log(data.maxOrders) - h, -h - 0.04], String(o), tick, 10);
      label([h + 0.1, h + 0.12, -h - 0.04], "Orders", title, 11);

      const lo = Math.log(data.minSpend);
      const span = Math.log(data.maxSpend) - lo;
      for (const v of [10, 1000, 100000].filter((v) => v >= data.minSpend && v <= data.maxSpend))
        label([-h - 0.08, -h - 0.04, (Math.log(v) - lo) / span - h], moneyTick(v), tick, 10);
      label([-h, -h, h + 0.09], "Spend", title, 11);
    };

    const draw = () => {
      frame = requestAnimationFrame(draw);
      const sel = selectedRef.current;
      let moving = false;
      SEGMENTS.forEach((_, i) => {
        const target = sel === null || sel === i ? 1 : 0;
        const next = Math.abs(target - level[i]) < 0.002 ? target : level[i] + (target - level[i]) * (reduce ? 1 : FADE_SPEED);
        if (next !== level[i]) moving = true;
        level[i] = next;
      });
      if (!moving && !dirty) return; // nothing changed: skip the frame
      dirty = false;

      ctx.clearRect(0, 0, width, height);
      drawAxes();

      for (const i of order) {
        const t = level[data.s[i]];
        const c = COLORS[data.s[i]];
        const r = Math.round(GREY[0] + (c[0] - GREY[0]) * t);
        const g = Math.round(GREY[1] + (c[1] - GREY[1]) * t);
        const b = Math.round(GREY[2] + (c[2] - GREY[2]) * t);
        ctx.fillStyle = `rgba(${r},${g},${b},${0.25 + 0.6 * t})`;
        ctx.beginPath();
        ctx.arc(px[i], py[i], (1.4 + 0.6 * t) * pf[i], 0, Math.PI * 2);
        ctx.fill();
      }
    };
    frame = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [data]);

  const name = selected === null ? "all segments" : SEGMENTS[selected].name;
  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={`3D chart of every customer by days since last purchase, orders and spend, highlighting ${name}.`}
      className="mx-auto h-[320px] w-full max-w-3xl md:h-[380px]"
      style={{ background: "radial-gradient(ellipse 55% 50% at 50% 50%, rgb(255 255 255 / 0.04), transparent 70%)" }}
    />
  );
}
