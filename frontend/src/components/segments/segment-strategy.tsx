"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import {
  draftToMarkdown,
  migrateStrategy,
  type Strategy,
  type StrategyDraft,
} from "@/lib/assistant/strategies";
import { dayMonth } from "@/lib/format";
import type { SubjectKind } from "@/lib/assistant/insights";
import { DocEditor } from "./doc-editor";

// Saved per segment in this browser, newest first.
// `id` is the segment slug (original keys, so saved segment strategies survive) or "category:<slug>".
const keyFor = (id: string) => `witomni-strategies:v1:${id}`;
const CHANGED = "witomni-strategies-changed";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("storage", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

function write(id: string, list: Strategy[]) {
  localStorage.setItem(keyFor(id), JSON.stringify(list));
  window.dispatchEvent(new Event(CHANGED));
}

const BLANK = "# Untitled strategy\n\n";
const HINT =
  "Markdown: # heading · - list · - [ ] task · **bold** · *italic* · ==highlight== · > quote · [[link]] · #tag. Saves when you click away.";

const primaryBtn =
  "rounded-full bg-white px-4 py-1.5 text-sm font-medium text-black transition-opacity hover:opacity-85 disabled:opacity-50";
const quietBtn = "rounded-full px-3 py-1.5 text-sm text-secondary hover:text-primary disabled:opacity-40";

/**
 * Strategy tab (005): each strategy is one markdown doc, a page in the folder.
 * Flip through pages with the arrows. Click any line to edit it in place (only that
 * line shows its markdown); saves when you click away. New pages start blank or from an AI draft.
 */
export function SegmentStrategy({ slug, name, kind = "segment" }: { slug: string; name: string; kind?: SubjectKind }) {
  const id = kind === "category" ? `category:${slug}` : slug;
  const raw = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(keyFor(id)),
    () => null,
  );
  const strategies = useMemo(() => {
    try {
      return raw ? (JSON.parse(raw) as Strategy[]).map(migrateStrategy) : [];
    } catch {
      return [];
    }
  }, [raw]);

  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState<"left" | "right">("right");
  // A page just created with Skip opens straight into editing.
  const [editNewId, setEditNewId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [focus, setFocus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const page = Math.min(index, Math.max(strategies.length - 1, 0));
  const current = strategies[page];

  const flip = (to: number) => {
    setDirection(to > page ? "right" : "left");
    setIndex(to);
  };

  const addPage = (body: string, check: string[] = [], edit = false) => {
    const s: Strategy = { id: crypto.randomUUID(), updatedAt: new Date().toISOString(), body, check };
    write(id, [s, ...strategies]);
    setDirection("right");
    setIndex(0);
    setCreating(false);
    setEditNewId(edit ? s.id : null);
    setFocus("");
    setError("");
  };

  const generate = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/strategy-draft", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, slug, focus }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't draft a strategy right now.");
      const draft = body as StrategyDraft;
      addPage(draftToMarkdown(draft.fields), draft.unmatched);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't draft a strategy right now.");
    } finally {
      setBusy(false);
    }
  };

  const saveBody = (body: string) => {
    setEditNewId(null);
    if (!current || body === current.body) return;
    const next: Strategy = { ...current, body, updatedAt: new Date().toISOString(), check: [] };
    write(
      id,
      strategies.map((s) => (s.id === current.id ? next : s)),
    );
  };

  const remove = () => {
    if (!current) return;
    write(
      id,
      strategies.filter((s) => s.id !== current.id),
    );
    setIndex(Math.max(page - 1, 0));
  };

  if (creating) {
    return (
      <div className="max-w-xl">
        <button type="button" onClick={() => setCreating(false)} className="text-sm text-muted hover:text-primary">
          ← Back
        </button>
        <h3 className="mt-4 text-lg font-semibold tracking-tight">New strategy</h3>
        <p className="mt-1 text-sm text-secondary">
          Generate a first draft from the {name} data, or skip and write it yourself. Either way, you edit it by hand.
        </p>
        <label className="mt-5 block text-xs text-muted" htmlFor="strategy-focus">
          Anything the draft should focus on? (optional)
        </label>
        <input
          id="strategy-focus"
          value={focus}
          maxLength={200}
          onChange={(e) => setFocus(e.target.value)}
          placeholder="e.g. Christmas, low budget, email only"
          className="mt-1 w-full border-b border-white/15 bg-transparent py-2 text-sm text-primary placeholder:text-muted focus:border-white/40 focus:outline-none"
        />
        {error && <p className="mt-3 text-sm text-warning">{error}</p>}
        <div className="mt-5 flex items-center gap-2">
          <button type="button" onClick={generate} disabled={busy} className={primaryBtn}>
            {busy ? "Drafting…" : "Generate with AI"}
          </button>
          <button type="button" onClick={() => addPage(BLANK, [], true)} disabled={busy} className={quietBtn}>
            Skip
          </button>
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1 text-sm" aria-label="Pages">
          <button type="button" onClick={() => flip(page - 1)} disabled={page === 0} aria-label="Previous strategy" className={quietBtn}>
            ←
          </button>
          <span className="w-16 text-center text-muted tabular-nums" aria-live="polite">
            {strategies.length ? `${page + 1} of ${strategies.length}` : "0 of 0"}
          </span>
          <button
            type="button"
            onClick={() => flip(page + 1)}
            disabled={page >= strategies.length - 1}
            aria-label="Next strategy"
            className={quietBtn}
          >
            →
          </button>
        </div>
        <button type="button" onClick={() => setCreating(true)} className={primaryBtn}>
          + New strategy
        </button>
      </div>

      {!current ? (
        <p className="mt-8 text-sm text-muted">No strategies yet for {name}.</p>
      ) : (
        // Stacked edges behind the page make it read as one sheet among several.
        <div className="relative mt-6">
          {strategies.length > 1 && (
            <>
              <div aria-hidden className="absolute inset-x-3 -bottom-2 h-full rounded-xl border border-white/[0.05] bg-[#191919]" />
              {strategies.length > 2 && (
                <div aria-hidden className="absolute inset-x-6 -bottom-4 h-full rounded-xl border border-white/[0.04] bg-[#161616]" />
              )}
            </>
          )}
          <article
            key={current.id}
            className={`relative rounded-xl border border-white/[0.08] bg-[#222] px-8 py-7 ${
              direction === "right" ? "animate-[page-from-right_220ms_ease-out]" : "animate-[page-from-left_220ms_ease-out]"
            }`}
          >
            <div className="mb-4 flex items-center justify-between gap-4 text-xs text-muted">
              <span className="tabular-nums">Edited {dayMonth(current.updatedAt, true)}</span>
              <button type="button" onClick={remove} className="hover:text-warning">
                Delete page
              </button>
            </div>

            {current.check && current.check.length > 0 && (
              <p className="mb-4 text-xs text-warning">
                AI draft: check {current.check.join(", ")}, {current.check.length === 1 ? "it isn't" : "they aren't"} in the{" "}
                {name} data.
              </p>
            )}

            <DocEditor
              key={`${current.id}-${current.updatedAt}`}
              body={current.body}
              onSave={saveBody}
              startEditing={current.id === editNewId}
            />
            <p className="mt-2 text-[11px] text-muted">{HINT}</p>
          </article>
        </div>
      )}
    </div>
  );
}
