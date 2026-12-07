// Segment strategies (005, Strategy tab). Each strategy is one free-form markdown
// document, written by hand; AI can draft one once, when it's created.
// Types shared by the tab and /api/strategy-draft.

/** The parts an AI draft is made of (turned into a markdown doc by `draftToMarkdown`). */
export interface DraftFields {
  title: string;
  goal: string;
  plan: string;
  when: string;
  measure: string;
}

/** What /api/strategy-draft returns. */
export interface StrategyDraft {
  fields: DraftFields;
  /** Numbers in the draft that weren't found in the segment's data (should be empty). */
  unmatched: string[];
}

export interface Strategy {
  id: string;
  /** The whole strategy, as markdown. */
  body: string;
  /** ISO time of the last save. */
  updatedAt: string;
  /** Numbers in an AI draft that weren't in the data; cleared once the doc is edited. */
  check?: string[];
}

/** A first AI draft as a markdown doc the user then rewrites freely. */
export function draftToMarkdown(d: DraftFields): string {
  return [`# ${d.title}`, "", "## Goal", d.goal, "", "## Plan", d.plan, "", "## When", d.when, "", "## Measure", d.measure, ""].join(
    "\n",
  );
}

/** The doc's title: its first heading, or its first line. */
export function strategyTitle(body: string): string {
  const first = body.split("\n").find((l) => l.trim());
  return first ? first.replace(/^#+\s*/, "").trim() || "Untitled strategy" : "Untitled strategy";
}

/** Strategies saved before docs existed had fixed fields; turn them into a doc. */
export function migrateStrategy(s: Strategy | (Partial<DraftFields> & { id: string; updatedAt: string; notes?: string; check?: string[] })): Strategy {
  if ("body" in s && typeof s.body === "string") return s;
  const old = s as Partial<DraftFields> & { id: string; updatedAt: string; notes?: string; check?: string[] };
  const parts = [`# ${old.title || "Untitled strategy"}`, ""];
  for (const [label, value] of [
    ["Goal", old.goal],
    ["Plan", old.plan],
    ["When", old.when],
    ["Measure", old.measure],
    ["Notes", old.notes],
  ] as const)
    if (value) parts.push(`## ${label}`, value, "");
  return { id: old.id, updatedAt: old.updatedAt, body: parts.join("\n"), check: old.check };
}
