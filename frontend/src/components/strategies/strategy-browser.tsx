"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { SubjectKind } from "@/lib/assistant/insights";
import { strategyTitle } from "@/lib/assistant/strategies";
import { dayMonth } from "@/lib/format";
import { DocEditor } from "@/components/segments/doc-editor";
import type { SharedStrategy } from "@/components/segments/use-strategies";

export interface SubjectRef {
  kind: SubjectKind;
  slug: string;
  name: string;
}

type Filter = "all" | SubjectKind;
const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "All" },
  { key: "segment", label: "Segments" },
  { key: "category", label: "Categories" },
];
const GROUPS: { kind: SubjectKind; label: string }[] = [
  { kind: "segment", label: "Segments" },
  { kind: "category", label: "Categories" },
];

const HINT = "Click any line to edit it. Saves when you click away.";
const quietBtn = "rounded-full px-3 py-1.5 text-sm text-secondary hover:text-primary disabled:opacity-40";

// The open strategy lives in the URL (?id=…), so it survives a reload and can be shared.
const noop = () => () => {};
const idFromUrl = () => new URLSearchParams(window.location.search).get("id");

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Something went wrong. Try again.");
  return body as T;
}

/** Every shared strategy: grouped list on the left, the open one rendered on the right. */
export function StrategyBrowser({ subjects }: { subjects: SubjectRef[] }) {
  const [strategies, setStrategies] = useState<SharedStrategy[] | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [direction, setDirection] = useState<"left" | "right">("right");
  const urlId = useSyncExternalStore(noop, idFromUrl, () => null);

  useEffect(() => {
    api<{ strategies: SharedStrategy[] }>("/api/strategies")
      .then((d) => setStrategies(d.strategies))
      .catch(() => {
        setError("Couldn't load strategies. Try again in a moment.");
        setStrategies([]);
      });
  }, []);

  // Groups in a fixed order (segments, then categories A–Z); newest first inside each.
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const shown = (strategies ?? []).filter(
      (s) => (filter === "all" || s.kind === filter) && (!q || s.body.toLowerCase().includes(q)),
    );
    return GROUPS.filter((g) => filter === "all" || g.kind === filter).map((g) => ({
      ...g,
      subjects: subjects
        .filter((sub) => sub.kind === g.kind)
        .map((sub) => ({ ...sub, items: shown.filter((s) => s.kind === sub.kind && s.slug === sub.slug) }))
        .filter((sub) => sub.items.length > 0),
    }));
  }, [strategies, filter, query, subjects]);

  const flat = useMemo(() => groups.flatMap((g) => g.subjects.flatMap((sub) => sub.items)), [groups]);
  const index = Math.max(
    flat.findIndex((s) => s.id === (chosenId ?? urlId)),
    0,
  );
  const current = flat[index];
  const subject = current && subjects.find((sub) => sub.kind === current.kind && sub.slug === current.slug);

  const open = (id: string, dir?: "left" | "right") => {
    const to = flat.findIndex((s) => s.id === id);
    setDirection(dir ?? (to >= index ? "right" : "left"));
    setChosenId(id);
    window.history.replaceState(null, "", `/strategies?id=${id}`);
  };

  const save = async (body: string) => {
    if (!current || body === current.body) return;
    const id = current.id;
    setStrategies((list) => list?.map((s) => (s.id === id ? { ...s, body, check: [] } : s)) ?? list);
    try {
      const { strategy } = await api<{ strategy: SharedStrategy }>(`/api/strategies/${id}`, {
        method: "PUT",
        body: JSON.stringify({ body }),
      });
      setStrategies((list) => list?.map((s) => (s.id === id ? strategy : s)) ?? list);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save. Try again.");
    }
  };

  const remove = async () => {
    if (!current) return;
    const id = current.id;
    const next = flat[index + 1] ?? flat[index - 1];
    setStrategies((list) => list?.filter((s) => s.id !== id) ?? list);
    if (next) open(next.id);
    try {
      await api(`/api/strategies/${id}`, { method: "DELETE" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete. Try again.");
    }
  };

  const count = (f: Filter) => (strategies ?? []).filter((s) => f === "all" || s.kind === f).length;

  if (strategies === null) return <p className="mt-12 text-sm text-muted">Loading strategies…</p>;

  if (strategies.length === 0)
    return (
      <p className="mt-12 border-t border-white/[0.06] py-8 text-sm text-secondary">
        No strategies yet. Open a{" "}
        <Link href="/segments" className="text-primary underline underline-offset-2">
          segment
        </Link>{" "}
        or{" "}
        <Link href="/categories" className="text-primary underline underline-offset-2">
          category
        </Link>{" "}
        and use its Strategy tab, or ask your AI app to write one through the MCP connector.
      </p>
    );

  return (
    <section aria-label="Strategies" className="mt-10">
      <div role="tablist" aria-label="Show" className="inline-flex gap-1 text-sm">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            role="tab"
            aria-selected={filter === f.key}
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-4 py-1.5 transition-colors ${
              filter === f.key ? "bg-white/10 text-primary" : "text-muted hover:text-primary"
            }`}
          >
            {f.label}
            <span className="ml-1.5 text-muted tabular-nums">{count(f.key)}</span>
          </button>
        ))}
      </div>

      {error && <p className="mt-4 text-sm text-warning">{error}</p>}

      <div className="mt-6 grid items-start gap-8 lg:grid-cols-[18rem_1fr]">
        {/* Grouped list */}
        <nav aria-label="All strategies" className="lg:sticky lg:top-8">
          <label htmlFor="strategy-search" className="sr-only">
            Search strategies
          </label>
          <input
            id="strategy-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search strategies…"
            className="w-full rounded-full border border-white/10 bg-white/[0.03] px-4 py-2 text-sm text-primary placeholder:text-muted focus:border-white/30 focus:outline-none"
          />
          <div className="mt-5 max-h-[70vh] space-y-6 overflow-y-auto pr-1">
            {flat.length === 0 && <p className="text-sm text-muted">No strategies match.</p>}
            {groups.map(
              (g) =>
                g.subjects.length > 0 && (
                  <div key={g.kind}>
                    <h2 className="text-xs tracking-wide text-muted uppercase">{g.label}</h2>
                    <ul className="mt-2 space-y-3">
                      {g.subjects.map((sub) => (
                        <li key={sub.slug}>
                          <div className="flex items-baseline justify-between gap-2 text-sm font-medium">
                            <span className="truncate">{sub.name}</span>
                            <span className="text-xs text-muted tabular-nums">{sub.items.length}</span>
                          </div>
                          <ul className="mt-1 border-l border-white/10">
                            {sub.items.map((s) => {
                              const active = s.id === current?.id;
                              return (
                                <li key={s.id}>
                                  <button
                                    type="button"
                                    onClick={() => open(s.id)}
                                    aria-current={active ? "true" : undefined}
                                    className={`-ml-px block w-full truncate border-l py-1 pl-3 text-left text-sm transition-colors ${
                                      active
                                        ? "border-white text-primary"
                                        : "border-transparent text-secondary hover:text-primary"
                                    }`}
                                  >
                                    {strategyTitle(s.body)}
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        </li>
                      ))}
                    </ul>
                  </div>
                ),
            )}
          </div>
        </nav>

        {/* The open strategy */}
        {current && (
          <div className="relative min-w-0">
            <article
              key={current.id}
              className={`rounded-xl border border-white/[0.08] bg-[#1c1c1c] px-8 py-7 ${
                direction === "right" ? "animate-[page-from-right_220ms_ease-out]" : "animate-[page-from-left_220ms_ease-out]"
              }`}
            >
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
                <span className="flex items-center gap-2">
                  <span className="rounded-full border border-white/10 px-2 py-0.5">
                    {current.kind === "segment" ? "Segment" : "Category"}
                  </span>
                  <span className="text-sm text-secondary">{subject?.name ?? current.slug}</span>
                  {current.source === "mcp" && <span className="rounded-full bg-white/10 px-2 py-0.5">AI</span>}
                </span>
                <span className="tabular-nums">Edited {dayMonth(current.updatedAt, true)}</span>
              </div>

              {current.check && current.check.length > 0 && (
                <p className="mb-4 text-xs text-warning">
                  AI draft: check {current.check.join(", ")}, {current.check.length === 1 ? "it isn't" : "they aren't"} in
                  the data.
                </p>
              )}

              <DocEditor key={`${current.id}-${current.updatedAt}`} body={current.body} onSave={(b) => void save(b)} />
              <p className="mt-2 text-[11px] text-muted">{HINT}</p>
            </article>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => flat[index - 1] && open(flat[index - 1].id, "left")}
                  disabled={index === 0}
                  className={quietBtn}
                >
                  ← Previous
                </button>
                <span className="w-16 text-center text-muted tabular-nums" aria-live="polite">
                  {index + 1} of {flat.length}
                </span>
                <button
                  type="button"
                  onClick={() => flat[index + 1] && open(flat[index + 1].id, "right")}
                  disabled={index >= flat.length - 1}
                  className={quietBtn}
                >
                  Next →
                </button>
              </div>
              <div className="flex items-center gap-1">
                <Link
                  href={`/${current.kind === "segment" ? "segments" : "categories"}/${current.slug}?strategy=${current.id}`}
                  className={quietBtn}
                >
                  Open {subject?.name ?? current.slug} →
                </Link>
                <button type="button" onClick={() => void remove()} className={`${quietBtn} hover:!text-warning`}>
                  Delete
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
