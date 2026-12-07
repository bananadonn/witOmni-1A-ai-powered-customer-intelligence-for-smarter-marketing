import { generateText, Output } from "ai";
import { z } from "zod";
import { resolveSubject } from "@/lib/assistant/insight-slots";
import { allowedNumbers, unmatchedNumbers } from "@/lib/assistant/insights";
import { checkLimits } from "@/lib/assistant/limits";
import { AssistantConfigError, assistantModel } from "@/lib/assistant/model";
import type { StrategyDraft } from "@/lib/assistant/strategies";
import type { SubjectKind } from "@/lib/assistant/insights";

// Drafts one strategy for a segment (005) or a category (007), Strategy tab,, from the same data
// tables the Insights tab shows. The user edits everything by hand afterwards.

const MAX_FOCUS = 200;

const schema = z.object({
  title: z.string().describe("Short name for the strategy, at most 6 words"),
  goal: z.string().describe("One sentence: what this strategy should achieve"),
  plan: z.string().describe("2 to 4 short sentences: channel, offer and message, concrete and doable by a small team"),
  when: z.string().describe("Timing in relative terms, e.g. 'Week 1: send email; week 3: reminder'. No calendar dates"),
  measure: z.string().describe("One measurable result to check after 90 days"),
});

const INSTRUCTIONS = `You draft a marketing strategy for one customer segment or product category of a small UK gift retailer. A marketer will edit it by hand.

Rules:
- Base it on the data tables (and the recommended action, when one is given). Never invent numbers, categories or facts.
- If you use a number, copy it from the tables. Money in whole pounds. Don't calculate new numbers.
- Past behaviour (orders, spend, days since purchase) is Dec 2010 to Dec 2011. "Projected next quarter" figures are predictions for the next 90 days.
- Keep it practical for a small team: one channel, one clear offer or message, simple timing.
- Plain English, no jargon, no field names.`;

function json(status: number, message: string) {
  return Response.json({ error: message }, { status });
}

export async function POST(req: Request) {
  let body: { kind?: SubjectKind; slug?: string; segment?: string; focus?: string };
  try {
    body = await req.json();
  } catch {
    return json(400, "Bad request.");
  }
  const kind: SubjectKind = body.kind === "category" ? "category" : "segment";
  const subject = await resolveSubject(kind, String(body.slug ?? body.segment ?? ""));
  if (!subject) return json(400, `Unknown ${kind}.`);
  const focus = String(body.focus ?? "").trim();
  if (focus.length > MAX_FOCUS) return json(400, "That note is too long. Try a shorter one.");

  const visitor = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const limit = checkLimits(visitor);
  if (!limit.ok) return json(429, limit.message);

  let model;
  try {
    model = assistantModel({ useCache: false });
  } catch (err) {
    if (err instanceof AssistantConfigError) {
      console.error("[strategy-draft]", err.message);
      return json(503, "AI drafting isn't set up yet. You can still write a strategy yourself.");
    }
    throw err;
  }

  const tables = subject.slots.map(({ title, columns, rows, note }) => ({ title, columns, rows, note }));

  try {
    const { output } = await generateText({
      model,
      instructions: INSTRUCTIONS,
      prompt: [
        subject.describe,
        subject.action ? `Recommended action: ${subject.action}` : "",
        focus ? `The marketer asks: ${focus}` : "",
        `Data tables (JSON):\n${JSON.stringify(tables)}`,
      ]
        .filter(Boolean)
        .join("\n\n"),
      output: Output.object({ schema }),
      maxOutputTokens: 800,
      maxRetries: 1,
      timeout: { totalMs: 30_000 },
      abortSignal: req.signal,
    });

    const allowed = allowedNumbers(tables);
    const draft: StrategyDraft = {
      fields: output,
      unmatched: unmatchedNumbers(Object.values(output).join(" "), allowed),
    };
    return Response.json(draft);
  } catch (err) {
    console.error("[strategy-draft]", err);
    const msg = String((err as Error)?.message ?? "");
    if (/timeout|timed out|abort/i.test(msg)) return json(504, "That took too long. Try again, or skip and write it yourself.");
    return json(502, "Couldn't draft a strategy right now. Try again, or skip and write it yourself.");
  }
}
