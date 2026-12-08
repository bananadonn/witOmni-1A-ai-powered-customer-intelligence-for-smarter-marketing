import { StrategyBrowser, type SubjectRef } from "@/components/strategies/strategy-browser";
import { getCategories } from "@/lib/data";
import { SEGMENTS } from "@/lib/segments";

// All strategies in one place (spec 005/007 Strategy tab, shared): a grouped list
// on the left, the selected strategy rendered in full on the right.
export default async function StrategiesPage() {
  const categories = await getCategories();
  const subjects: SubjectRef[] = [
    ...SEGMENTS.map((s) => ({ kind: "segment" as const, slug: s.slug, name: s.name })),
    ...[...categories]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((c) => ({ kind: "category" as const, slug: c.slug, name: c.name })),
  ];
  return (
    <>
      <h1 className="text-5xl font-semibold tracking-[-0.04em] md:text-7xl">Strategies</h1>
      <p className="mt-4 text-secondary">Every strategy, and who it&apos;s for. Shared with everyone using this dashboard.</p>
      <StrategyBrowser subjects={subjects} />
    </>
  );
}
