// The MCP connector's tools (spec 010 §3). Read-only wrappers over the same
// lookups and filters the dashboard uses, so the numbers always match it.
import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { categoryLookup, customerLookup, findCategory, overviewLookup, segmentLookup } from "../assistant/lookups";
import { applyFilters, emptyFilters, type Filters, type Range, SORTS, toSearch } from "../customer-filters";
import { getCategories, getCustomers, getOverview, getSegments } from "../data";
import { EARLIER_WINDOW_NOTE, GLOSSARY } from "../glossary";
import { getSegment, SEGMENTS } from "../segments";
import { createStrategy, findSubject, StrategyError, titleOf, updateStrategy } from "../strategies-service";
import { deleteStrategy, getStrategy, listStrategies, MAX_BODY } from "../strategy-store";

const MAX_ROWS = 100;
const r2 = (n: number) => Math.round(n * 100) / 100;
const pct = (n: number) => `${Math.round(n * 100)}%`;

const PERIODS =
  "Past figures (orders, spend, revenue, buyers) cover Dec 2010 – Dec 2011. Predictions (chance of buying, expected spend, likely buyers) cover the next 90 days.";

const INSTRUCTIONS = `Witomni: customer intelligence for a small UK online gift retailer (UCI Online Retail data).
${PERIODS}
Every result has a "source" (what the data is and the dashboard page that shows it): cite it.
Copy money as exact pounds; don't round to thousands. Keep each number with its own time period.
Read "witomni://glossary" for what each measure means and the model's limitations.
Strategies are shared with everyone using the dashboard: save_strategy and update_strategy write to it.`;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

function json(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data) }] };
}

function errorResult(data: unknown) {
  return { ...json(data), isError: true };
}

const rangeInput = z
  .tuple([z.number().nullable(), z.number().nullable()])
  .optional()
  .describe("[min, max], inclusive; null for no limit on that side");

export function createMcpServer(siteUrl: string) {
  const link = (path: string) => `${siteUrl}${path}`;
  const server = new McpServer({ name: "witomni", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool(
    "get_overview",
    {
      title: "Business overview",
      description: `Headline numbers: customers, share likely to buy again, revenue at risk, segment sizes, top categories by expected spend. ${PERIODS}`,
      annotations: READ_ONLY,
    },
    async () => {
      const [o, data] = await Promise.all([getOverview(), overviewLookup()]);
      return json({ ...data, as_of: o.scored_as_of, link: link("/") });
    },
  );

  server.registerTool(
    "list_segments",
    {
      title: "List segments",
      description: `The 4 customer segments with size, revenue and average chance of buying again in the next 90 days. Revenue is past (Dec 2010 – Dec 2011).`,
      annotations: READ_ONLY,
    },
    async () => {
      const stats = await getSegments();
      return json({
        source: { id: "segments", label: "Customer segments", link: link("/segments") },
        segments: stats.map((s) => ({
          slug: s.slug,
          name: getSegment(s.slug)?.name ?? s.slug,
          customers: s.customers,
          share_of_customers: pct(s.customer_share),
          revenue_gbp: r2(s.revenue),
          share_of_revenue: pct(s.revenue_share),
          average_chance_of_buying_again: pct(s.avg_probability),
        })),
      });
    },
  );

  server.registerTool(
    "get_segment",
    {
      title: "One segment",
      description: `One segment in depth: description, rule, recommended action, typical customer vs all customers, likely categories. ${PERIODS}`,
      inputSchema: {
        segment: z.string().describe(`Segment slug or name: ${SEGMENTS.map((s) => `${s.slug} (${s.name})`).join(", ")}`),
      },
      annotations: READ_ONLY,
    },
    async ({ segment }) => {
      const data = await segmentLookup(segment);
      if ("error" in data) return errorResult(data);
      const seg = getSegment(segment)!;
      return json({ ...data, link: link(`/segments/${seg.slug}`) });
    },
  );

  server.registerTool(
    "find_customers",
    {
      title: "Find customers",
      description: `Search customers with the same filters as the dashboard's Customers page. Returns the total that match and up to ${MAX_ROWS} rows, plus a dashboard link that opens the same list. "chance" is the chance of buying again (anything) in the next 90 days; spend and orders are past (Dec 2010 – Dec 2011); days = days since last purchase.`,
      inputSchema: {
        segments: z.array(z.string()).optional().describe("Segment slugs or names"),
        countries: z.array(z.string()).optional().describe('Exact country names, e.g. "United Kingdom"'),
        likely_buyer_of: z
          .string()
          .optional()
          .describe("Category name or slug: only customers with a 50%+ chance of buying it in the next 90 days"),
        likely_new_buyer_of: z
          .string()
          .optional()
          .describe("Category name or slug: only customers who never bought it but have a 30%+ chance of buying it"),
        chance_pct: rangeInput,
        days_since_last_purchase: rangeInput,
        spend_gbp: rangeInput,
        orders: rangeInput,
        sort: z.enum(Object.keys(SORTS) as [keyof typeof SORTS, ...(keyof typeof SORTS)[]]).optional(),
        limit: z.number().int().min(1).max(MAX_ROWS).optional().describe(`Rows to return (default 25, max ${MAX_ROWS})`),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      const f: Filters = emptyFilters();
      if (args.segments?.length) {
        const segs = args.segments.map((s) => getSegment(s));
        if (segs.some((s) => !s)) return errorResult({ error: "Unknown segment", valid_segments: SEGMENTS.map((s) => s.slug) });
        f.segments = segs.map((s) => s!.slug);
      }
      if (args.countries?.length) f.countries = args.countries;
      for (const [key, group] of [
        ["likely_buyer_of", "likely"],
        ["likely_new_buyer_of", "new"],
      ] as const) {
        const name = args[key];
        if (!name) continue;
        const cat = await findCategory(name);
        if (!cat) return errorResult({ error: "Unknown category", valid_categories: (await getCategories()).map((c) => c.slug) });
        f.buyers = { slug: cat.slug, group };
      }
      const range = (r?: [number | null, number | null]): Range => (r ? [r[0], r[1]] : [null, null]);
      f.chance = range(args.chance_pct);
      f.days = range(args.days_since_last_purchase);
      f.spend = range(args.spend_gbp);
      f.orders = range(args.orders);
      if (args.sort) f.sort = args.sort;

      const rows = applyFilters(await getCustomers(), f);
      const limit = args.limit ?? 25;
      return json({
        source: { id: "customers", label: "Customer list (filtered)", link: link(`/customers${toSearch(f)}`) },
        total_matching: rows.length,
        returned: Math.min(limit, rows.length),
        sorted_by: SORTS[f.sort],
        customers: rows.slice(0, limit).map((c) => ({
          customer_id: c.id,
          segment: getSegment(c.segment)?.name ?? c.segment,
          chance_of_buying_again: pct(c.probability),
          total_spend_gbp: c.total_spend,
          orders: c.invoice_count,
          days_since_last_purchase: c.recency_days,
          country: c.country,
          likely_next_category: c.top_category,
        })),
      });
    },
  );

  server.registerTool(
    "get_customer",
    {
      title: "One customer",
      description: `One customer's profile: chance of buying again, segment, past behaviour, likely next categories, recent months with orders. ${PERIODS}`,
      inputSchema: { customer_id: z.number().int().describe("Customer ID, e.g. 12347") },
      annotations: READ_ONLY,
    },
    async ({ customer_id }) => {
      const data = await customerLookup(customer_id);
      if ("error" in data) return errorResult(data);
      return json({ ...data, link: link(`/customers/${customer_id}`) });
    },
  );

  server.registerTool(
    "list_categories",
    {
      title: "List categories",
      description:
        "All 27 product categories. revenue and buyers: Dec 2010 – Dec 2011. revenue_last_90_days: the last 90 days of data. expected_spend and likely buyers: next 90 days. share_change: the category's share of all projected category spend vs its share of actual spend in the last 90 days. It is a change in share, NOT growth in its own spend.",
      inputSchema: {
        sort: z.enum(["projected", "revenue", "new_buyers", "share_change"]).optional().describe("Default: projected"),
      },
      annotations: READ_ONLY,
    },
    async ({ sort }) => {
      const cats = await getCategories();
      const totalExp = cats.reduce((s, c) => s + c.expected_spend, 0);
      const totalRecent = cats.reduce((s, c) => s + c.revenue_last_90, 0);
      const rows = cats.map((c) => {
        const change = c.revenue_last_90 > 0 ? c.expected_spend / totalExp / (c.revenue_last_90 / totalRecent) - 1 : 0;
        return {
          slug: c.slug,
          name: c.name,
          revenue_gbp: r2(c.revenue),
          buyers: c.buyers,
          revenue_last_90_days_gbp: r2(c.revenue_last_90),
          expected_spend_next_90_days_gbp: r2(c.expected_spend),
          likely_buyers_50pct_plus: c.likely_buyers,
          likely_new_buyers_30pct_plus: c.likely_new_buyers,
          share_change: `${change >= 0 ? "+" : ""}${Math.round(change * 100)}%`,
          _change: change,
        };
      });
      const key = sort ?? "projected";
      const by: Record<string, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
        projected: (a, b) => b.expected_spend_next_90_days_gbp - a.expected_spend_next_90_days_gbp,
        revenue: (a, b) => b.revenue_gbp - a.revenue_gbp,
        new_buyers: (a, b) => b.likely_new_buyers_30pct_plus - a.likely_new_buyers_30pct_plus,
        share_change: (a, b) => b._change - a._change,
      };
      return json({
        source: { id: "categories", label: "Product categories", link: link("/categories") },
        sorted_by: key,
        categories: rows.sort(by[key]).map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "_change"))),
      });
    },
  );

  server.registerTool(
    "get_category",
    {
      title: "One category",
      description: `One category's totals plus its top likely new buyers and existing buyers (ranked by expected spend), optionally for one segment. ${PERIODS}`,
      inputSchema: {
        category: z.string().describe("Category name or slug"),
        segment: z.string().optional().describe("Limit the buyer lists to one segment"),
        limit: z.number().int().min(1).max(20).optional().describe("Customers per list (default 10)"),
      },
      annotations: READ_ONLY,
    },
    async (args) => {
      const data = await categoryLookup(args);
      if ("error" in data) return errorResult(data);
      const cat = await findCategory(args.category);
      return json({
        ...data,
        link: link(`/categories/${cat!.slug}`),
        customer_lists: {
          likely_buyers: link(`/customers?likely=${cat!.slug}`),
          likely_new_buyers: link(`/customers?new=${cat!.slug}`),
        },
      });
    },
  );

  // ── Strategies (shared; written here show up on the dashboard straight away) ──

  const kindInput = z.enum(["segment", "category"]).describe("Who the strategy is for: a customer segment or a product category");
  const strategyLink = (kind: string, slug: string, id: string) =>
    link(`/${kind === "segment" ? "segments" : "categories"}/${slug}?strategy=${id}`);

  server.registerTool(
    "list_strategies",
    {
      title: "List strategies",
      description: "The marketing strategies saved on the dashboard, newest first, optionally for one segment or category. Returns titles; use get_strategy for the full text.",
      inputSchema: {
        kind: kindInput.optional(),
        subject: z.string().optional().describe("Segment or category slug or name (needs kind)"),
      },
      annotations: READ_ONLY,
    },
    async ({ kind, subject }) => {
      let slug: string | undefined;
      if (subject) {
        if (!kind) return errorResult({ error: "Give kind with subject." });
        const found = await findSubject(kind, subject);
        if (!found) return errorResult({ error: `Unknown ${kind}` });
        slug = found.slug;
      }
      const all = await listStrategies({ kind, slug });
      return json({
        source: { id: "strategies", label: "Saved strategies", link: link("/strategies") },
        count: all.length,
        strategies: all.map((x) => ({
          id: x.id,
          title: titleOf(x.body),
          for: `${x.kind}:${x.slug}`,
          updated_at: x.updatedAt,
          written_by: x.source === "mcp" ? "AI (MCP)" : "dashboard",
          link: strategyLink(x.kind, x.slug, x.id),
        })),
      });
    },
  );

  server.registerTool(
    "get_strategy",
    {
      title: "One strategy",
      description: "The full markdown of one saved strategy.",
      inputSchema: { id: z.string().describe("Strategy id from list_strategies") },
      annotations: READ_ONLY,
    },
    async ({ id }) => {
      const x = await getStrategy(id);
      if (!x) return errorResult({ error: "No strategy with that id" });
      return json({ ...x, title: titleOf(x.body), link: strategyLink(x.kind, x.slug, x.id) });
    },
  );

  const markdownInput = z
    .string()
    .max(MAX_BODY)
    .describe(
      "The strategy as markdown. Start with '# Title', then sections such as '## Goal', '## Plan', '## When', '## Measure'. Use '- [ ]' for tasks. Only use numbers you fetched with the other tools, with their time periods.",
    );

  server.registerTool(
    "save_strategy",
    {
      title: "Save a new strategy",
      description:
        "Save a new marketing strategy for a segment or category. It appears straight away on the dashboard (that segment or category's Strategy tab, and /strategies) for everyone. Fetch the data first (get_segment / get_category) and base the plan on it.",
      inputSchema: {
        kind: kindInput,
        subject: z.string().describe("Segment or category slug or name, e.g. occasional-regulars or Easter & Spring"),
        markdown: markdownInput,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async ({ kind, subject, markdown }) => {
      try {
        const x = await createStrategy({ kind, slug: subject, body: markdown, source: "mcp" });
        return json({ saved: true, id: x.id, title: titleOf(x.body), link: strategyLink(x.kind, x.slug, x.id) });
      } catch (err) {
        if (err instanceof StrategyError) return errorResult({ error: err.message });
        throw err;
      }
    },
  );

  server.registerTool(
    "update_strategy",
    {
      title: "Edit a strategy",
      description: "Replace the text of an existing strategy (get it first with get_strategy and send the whole edited markdown). Everyone sees the change.",
      inputSchema: { id: z.string().describe("Strategy id"), markdown: markdownInput },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async ({ id, markdown }) => {
      try {
        const x = await updateStrategy(id, markdown);
        return json({ saved: true, id: x.id, title: titleOf(x.body), link: strategyLink(x.kind, x.slug, x.id) });
      } catch (err) {
        if (err instanceof StrategyError) return errorResult({ error: err.message });
        throw err;
      }
    },
  );

  server.registerTool(
    "delete_strategy",
    {
      title: "Delete a strategy",
      description:
        "Permanently delete a saved strategy for everyone. It can't be undone: confirm with the user first, and say which strategy (title and who it's for).",
      inputSchema: { id: z.string().describe("Strategy id from list_strategies") },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    async ({ id }) => {
      const x = await getStrategy(id);
      if (!x) return errorResult({ error: "No strategy with that id" });
      await deleteStrategy(id);
      return json({ deleted: true, id, title: titleOf(x.body), was_for: `${x.kind}:${x.slug}` });
    },
  );

  server.registerResource(
    "glossary",
    "witomni://glossary",
    { title: "Glossary and limitations", description: "What each measure means, and the model's limitations", mimeType: "text/markdown" },
    async (uri) => {
      const o = await getOverview();
      const terms = Object.entries(GLOSSARY)
        .map(([k, v]) => `- **${k}**: ${v}`)
        .join("\n");
      const text = `# Witomni glossary\n\n${PERIODS}\n\n${terms}\n\n## Limitations\n\n${
        o.category_scores_current ? "" : `- Category predictions: ${EARLIER_WINDOW_NOTE}\n`
      }- Predictions come from 2010–2011 retail data; the last 90 days include the Christmas peak.\n- Category predictions only cover existing customers.`;
      return { contents: [{ uri: uri.href, mimeType: "text/markdown", text }] };
    },
  );

  return server;
}
