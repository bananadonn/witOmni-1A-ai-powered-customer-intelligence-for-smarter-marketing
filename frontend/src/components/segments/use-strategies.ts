"use client";

import { useCallback, useEffect, useState } from "react";
import { migrateStrategy, type Strategy } from "@/lib/assistant/strategies";
import type { SubjectKind } from "@/lib/assistant/insights";

/** A strategy as the shared API returns it. */
export interface SharedStrategy extends Strategy {
  kind: SubjectKind;
  slug: string;
  createdAt: string;
  source?: "dashboard" | "mcp";
}

// Strategies used to live in this browser only (key per segment / "category:<slug>").
const legacyKey = (kind: SubjectKind, slug: string) => `witomni-strategies:v1:${kind === "category" ? `category:${slug}` : slug}`;

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, cache: "no-store" });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "Something went wrong. Try again.");
  return body as T;
}

/** Moves strategies saved in this browser into the shared store, once. */
async function moveLegacy(kind: SubjectKind, slug: string) {
  const key = legacyKey(kind, slug);
  const raw = localStorage.getItem(key);
  if (!raw) return;
  let old: Strategy[] = [];
  try {
    old = (JSON.parse(raw) as Strategy[]).map(migrateStrategy);
  } catch {
    /* unreadable: drop it */
  }
  // Oldest first, so the newest ends up on top.
  for (const s of [...old].reverse())
    await api("/api/strategies", { method: "POST", body: JSON.stringify({ kind, slug, body: s.body, check: s.check }) });
  localStorage.removeItem(key);
}

/** Shared strategies for one segment or category: everyone sees the same ones. */
export function useStrategies(kind: SubjectKind, slug: string) {
  const [strategies, setStrategies] = useState<SharedStrategy[] | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      const { strategies } = await api<{ strategies: SharedStrategy[] }>(
        `/api/strategies?kind=${kind}&slug=${encodeURIComponent(slug)}`,
      );
      setStrategies(strategies);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load strategies.");
      setStrategies((s) => s ?? []);
    }
  }, [kind, slug]);

  useEffect(() => {
    let live = true;
    moveLegacy(kind, slug)
      .catch(() => {})
      .then(() => {
        if (live) void reload();
      });
    return () => {
      live = false;
    };
  }, [kind, slug, reload]);

  const create = async (body: string, check: string[] = []) => {
    const { strategy } = await api<{ strategy: SharedStrategy }>("/api/strategies", {
      method: "POST",
      body: JSON.stringify({ kind, slug, body, check }),
    });
    setStrategies((list) => [strategy, ...(list ?? [])]);
    return strategy;
  };

  const update = async (id: string, body: string) => {
    // Show the edit straight away; the server copy replaces it when saved.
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

  const remove = async (id: string) => {
    setStrategies((list) => list?.filter((s) => s.id !== id) ?? list);
    try {
      await api(`/api/strategies/${id}`, { method: "DELETE" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't delete. Try again.");
      void reload();
    }
  };

  return { strategies, error, create, update, remove, reload };
}
