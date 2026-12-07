import { generateText, Output } from "ai";
import { z } from "zod";
import { getOverview } from "@/lib/data";
import { resolveSubject } from "@/lib/assistant/insight-slots";
import { type InsightsResult, allowedNumbers, type SubjectKind, unmatchedNumbers } from "@/lib/assistant/insights";
import { checkLimits } from "@/lib/assistant/limits";
import { AssistantConfigError, assistantModel } from "@/lib/assistant/model";

// Insights endpoint for a segment (005) or a category (007). Always two sections
// in a fixed order. The model sees only each section's data table (the same one
// the page shows) and writes one headline + detail per section; every number it
// writes is checked against that section's data before it's returned.

const slotText = z.object({
  headline: z.string().describe("One short sentence, at most 12 words, stating the finding"),
  detail: z.string().describe("One or two sentences explaining it, using only this section's numbers"),
});

const INSTRUCTIONS = `You write a short insight for each of two sections about one customer segment or product category, for a marketer at a small UK gift retailer.

Rules:
- Each section has its own data table. Use ONLY that section's table for that section. Never invent numbers, categories, dates, or trends.
- Copy numbers from the table. Write money in whole pounds (e.g. £744 or £137,812, not £744.19 or £138,000): never round to thousands. Do not calculate new numbers such as ratios or differences.
- Keep each number with its own time period, exactly as its row label says. Don't pair a full-year number with a last-90-days number.
- Where a table has "This segment" and "All customers" columns, lead with the biggest gap between them. Ignore gaps under about 10%.
- Know what each number is: orders, spend, revenue and days since last purchase are PAST behaviour (Dec 2010 to Dec 2011). Chance of buying again, expected spend and likely buyers are predictions for the next 90 days.
- Write like a sharp analyst talking to a busy marketer: natural sentences, plain English, no field names.
- Say something a marketer could act on or should know. No generic advice.`;

function json(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

export async function POST(req: Request) {
  // `segment` is the older request shape (segments only); `kind` + `slug` cover both.
  let body: { kind?: SubjectKind; slug?: string; segment?: string };
  try {
    body = await req.json();
  } catch {
    return json(400, "Bad request.");
  }
  const kind: SubjectKind = body.kind === "category" ? "category" : "segment";
  const subject = await resolveSubject(kind, String(body.slug ?? body.segment ?? ""));
  if (!subject) return json(400, `Unknown ${kind}.`);

  const visitor = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const limit = checkLimits(visitor);
  if (!limit.ok) return json(429, limit.message);

  let model;
  try {
    model = assistantModel({ useCache: false });
  } catch (err) {
    if (err instanceof AssistantConfigError) {
      console.error("[insights]", err.message);
      return json(503, "Insights aren't set up yet. The rest of the dashboard still works.");
    }
    throw err;
  }

  const overview = await getOverview();
  const slots = subject.slots;
  const tables = slots.map(({ key, title, columns, rows, note }) => ({ section: key, title, columns, rows, note }));
  // One headline + detail per section, keyed by this subject's own section keys.
  const schema = z.object(Object.fromEntries(slots.map((s) => [s.key, slotText])) as Record<string, typeof slotText>);

  try {
    const { output } = await generateText({
      model,
      instructions: INSTRUCTIONS,
      prompt: `${subject.describe}\n\nSections (JSON):\n${JSON.stringify(tables)}`,
      output: Output.object({ schema }),
      maxOutputTokens: 1000,
      maxRetries: 1,
      timeout: { totalMs: 30_000 },
      abortSignal: req.signal,
    });

    const insights = Object.fromEntries(
      slots.map((slot) => {
        const text = output[slot.key];
        const allowed = allowedNumbers(slot);
        return [slot.key, { ...text, unmatched: unmatchedNumbers(`${text.headline} ${text.detail}`, allowed) }];
      }),
    ) as InsightsResult["insights"];

    const result: InsightsResult = {
      segment: subject.slug,
      insights,
      generatedAt: new Date().toISOString(),
      dataVersion: overview.scored_as_of,
    };
    return Response.json(result);
  } catch (err) {
    console.error("[insights]", err);
    const msg = String((err as Error)?.message ?? "");
    if (/timeout|timed out|abort/i.test(msg)) return json(504, "That took too long. Try again.");
    return json(502, "Couldn't generate insights right now. Try again in a moment.");
  }
}
