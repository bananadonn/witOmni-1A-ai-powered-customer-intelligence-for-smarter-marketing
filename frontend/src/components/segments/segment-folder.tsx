"use client";

import { type ReactNode, useState, useSyncExternalStore } from "react";

type Tab = "insights" | "strategy";
const TABS: { key: Tab; label: string }[] = [
  { key: "insights", label: "Insights" },
  { key: "strategy", label: "Strategy" },
];

// A link with ?strategy=<id> (from /strategies) opens on the Strategy tab.
const noop = () => () => {};
const linkedToStrategy = () => new URLSearchParams(window.location.search).has("strategy");

const FOLDER_BG = "linear-gradient(180deg, #1d1d1d 0%, #141414 100%)";

/** The curved "shoulder" where a folder tab meets the folder body. */
function Shoulder({ side, active }: { side: "left" | "right"; active: boolean }) {
  return (
    <svg
      aria-hidden
      width="20"
      height="16"
      viewBox="0 0 20 16"
      className={`absolute bottom-0 ${side === "right" ? "-right-5" : "-left-5 -scale-x-100"}`}
    >
      <path d="M0 0 C 8 0, 10 16, 20 16 L 0 16 Z" fill={active ? "#1d1d1d" : "#151515"} />
      <path d="M0 0.5 C 8 0.5, 10 15.5, 20 15.5" fill="none" stroke="rgb(255 255 255 / 0.1)" />
    </svg>
  );
}

/**
 * Segment workspace shaped like a folder (005): an Insights tab and a Strategy tab.
 * The open tab joins the folder body; the other sits slightly behind it.
 */
export function SegmentFolder({ insights, strategy }: { insights: ReactNode; strategy: ReactNode }) {
  const [chosen, setTab] = useState<Tab | null>(null);
  const linked = useSyncExternalStore(noop, linkedToStrategy, () => false);
  const tab: Tab = chosen ?? (linked ? "strategy" : "insights");

  return (
    <section aria-label="Segment workspace" className="mt-10">
      <div role="tablist" aria-label="Workspace" className="relative z-10 flex gap-6 pl-6">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`folder-tab-${t.key}`}
              aria-selected={active}
              aria-controls={`folder-panel-${t.key}`}
              onClick={() => setTab(t.key)}
              className={`relative rounded-t-xl border border-b-0 px-6 pt-3 pb-3 text-sm transition-colors ${
                active
                  ? "-mb-px border-white/10 text-primary"
                  : "translate-y-1 border-white/[0.06] text-muted hover:text-secondary"
              }`}
              style={{ background: active ? "#1d1d1d" : "#151515" }}
            >
              {t.label}
              <Shoulder side="right" active={active} />
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`folder-panel-${tab}`}
        aria-labelledby={`folder-tab-${tab}`}
        className="min-h-64 rounded-2xl border border-white/10 p-8 shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_30px_60px_-30px_rgb(0_0_0/0.9)]"
        style={{ background: FOLDER_BG }}
      >
        {tab === "insights" ? insights : strategy}
      </div>
    </section>
  );
}
