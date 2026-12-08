// Create / update / list strategies with checks. Shared by /api/strategies and
// the MCP connector, so both follow the same rules.
import "server-only";

import type { SubjectKind } from "./assistant/insights";
import { getCategories } from "./data";
import { getSegment } from "./segments";
import {
  getStrategy,
  listStrategies,
  MAX_BODY,
  MAX_STRATEGIES,
  type SavedStrategy,
  writeStrategy,
} from "./strategy-store";

export class StrategyError extends Error {
  constructor(
    message: string,
    public status: 400 | 404 | 413 | 507 = 400,
  ) {
    super(message);
  }
}

export interface Subject {
  kind: SubjectKind;
  slug: string;
  name: string;
  /** Dashboard page that holds the Strategy tab. */
  href: string;
}

/** Resolves a segment or category from its slug or name. */
export async function findSubject(kind: SubjectKind, slugOrName: string): Promise<Subject | null> {
  if (kind === "segment") {
    const seg = getSegment(slugOrName.replace(/ customers?$/i, ""));
    return seg ? { kind, slug: seg.slug, name: seg.name, href: `/segments/${seg.slug}` } : null;
  }
  const key = slugOrName.trim().toLowerCase();
  const cat = (await getCategories()).find((c) => c.slug === key || c.name.toLowerCase() === key);
  return cat ? { kind, slug: cat.slug, name: cat.name, href: `/categories/${cat.slug}` } : null;
}

function cleanBody(body: unknown): string {
  if (typeof body !== "string" || !body.trim()) throw new StrategyError("The strategy is empty.");
  if (body.length > MAX_BODY) throw new StrategyError(`Too long: keep a strategy under ${MAX_BODY.toLocaleString()} characters.`, 413);
  return body;
}

export async function createStrategy(input: {
  kind: SubjectKind;
  slug: string;
  body: unknown;
  check?: string[];
  source: SavedStrategy["source"];
}): Promise<SavedStrategy> {
  const subject = await findSubject(input.kind, input.slug);
  if (!subject) throw new StrategyError(`Unknown ${input.kind}.`, 404);
  const body = cleanBody(input.body);
  if ((await listStrategies()).length >= MAX_STRATEGIES)
    throw new StrategyError(`The demo is full (${MAX_STRATEGIES} strategies). Delete some first.`, 507);
  const now = new Date().toISOString();
  const s: SavedStrategy = {
    id: crypto.randomUUID(),
    kind: subject.kind,
    slug: subject.slug,
    body,
    createdAt: now,
    updatedAt: now,
    check: Array.isArray(input.check) ? input.check.map(String).slice(0, 20) : [],
    source: input.source,
  };
  await writeStrategy(s);
  return s;
}

export async function updateStrategy(id: string, body: unknown): Promise<SavedStrategy> {
  const current = await getStrategy(id);
  if (!current) throw new StrategyError("No strategy with that id.", 404);
  const next: SavedStrategy = { ...current, body: cleanBody(body), updatedAt: new Date().toISOString(), check: [] };
  await writeStrategy(next);
  return next;
}

/** The doc's title: its first heading, or its first line. */
export function titleOf(body: string): string {
  const first = body.split("\n").find((l) => l.trim());
  return first ? first.replace(/^#+\s*/, "").trim() || "Untitled strategy" : "Untitled strategy";
}
