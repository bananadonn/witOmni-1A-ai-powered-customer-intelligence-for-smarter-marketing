# 010 — MCP Connector

| | |
|---|---|
| **Status** | Built v0.1: open, no login |
| **Derives from** | [001](001-architecture.md), [002](002-data-layer.md), [008 §6](008-strategy-assistant.md) (sources) |
| **Route** | `/api/mcp` (Streamable HTTP) |
| **Last updated** | 2026-12-07 |

---

## 1. Job

Let any MCP client fetch Witomni's data itself: Claude (as a custom connector), Claude Code, Cursor, or a self-hosted model. It answers the same questions as the dashboard, in the same terms, with the same sources. It does not write, score or predict anything new.

Out of scope: writing data other than strategies (§3.0), running models, AI-written insights (those stay in the dashboard), user accounts.

---

## 2. Where it runs

- A route in the existing Next.js app, `src/app/api/mcp/route.ts`, built on the official MCP TypeScript SDK (`@modelcontextprotocol/sdk`) with the Streamable HTTP transport. It is **stateless**: no sessions, so it works on Vercel functions.
- It reads the same JSON files through `src/lib/data.ts`. There is no new data path, so the connector can never disagree with the dashboard.
- It deploys with the site. URL: `https://<site>/api/mcp`.

---

## 3. Tools

All tools are read-only (`readOnlyHint: true`). Every result is JSON with:

- `data`: the numbers
- `source`: `{ id, label, link }`, where `label` matches the source lines in the dashboard and `link` is the dashboard page that shows the same numbers
- `as_of`: `overview.scored_as_of`

| Tool | Input | Returns |
|---|---|---|
| `get_overview` | none | Customers, % likely to buy again, revenue at risk, segment sizes and revenue, top 5 categories by expected spend |
| `list_segments` | none | The 4 segments: name, slug, customers, share, avg spend, avg orders, avg days since last purchase, avg chance of buying again |
| `get_segment` | `segment` (slug or name) | One segment: description, rule, recommended action, typical customer vs all customers, likely categories |
| `find_customers` | Filters (§3.1), `sort`, `limit` (default 25, max 100) | `total` matching, then rows: id, segment, chance of buying again, spend, orders, days since last purchase, country, likely next category |
| `get_customer` | `id` | One profile: the row above plus monthly spend and top 5 categories (chance, expected spend, already buys) |
| `list_categories` | `sort` (`projected`, `revenue`, `new_buyers`, `share_change`) | The 27 categories: revenue, buyers, revenue last 90 days, projected next quarter, likely buyers, likely new buyers, share change |
| `get_category` | `category`, optional `segment`, `limit` (max 20) | One category's totals, its top likely new buyers and existing buyers, and links to both lists on the Customers page |

### 3.0 Strategies (shared)

Strategies are saved on the server (Vercel Blob in production, `.data/strategies/` locally; `src/lib/strategy-store.ts`), so the dashboard's Strategy tabs, the `/strategies` page and the connector all see the same ones. Open to everyone, for the demo: at most 500 strategies, each under 20,000 characters.

| Tool | Input | Returns |
|---|---|---|
| `list_strategies` | optional `kind`, `subject` | Titles, who each is for, last edit, link to open it on the dashboard |
| `get_strategy` | `id` | The full markdown |
| `save_strategy` | `kind`, `subject`, `markdown` | Saves a new strategy (marked as written by AI); returns its link |
| `update_strategy` | `id`, `markdown` | Replaces its text |
| `delete_strategy` | `id` | Deletes it for everyone (marked destructive; the description tells the AI to confirm with the user first) |

### 3.1 `find_customers` filters

These are the same filters as the Customers page (006 §2), so a filter can also be returned as a dashboard link (`/customers?...`) that opens the same list:

`segment[]`, `country[]`, `next_category[]`, `likely_buyer_of` (category slug, 50%+), `likely_new_buyer_of` (category slug, never bought, 30%+), `chance` / `days` / `spend` / `orders` as `[min, max]`.

The filter logic is shared with the dashboard: it reuses `applyFilters` from `src/lib/customer-filters.ts` and is not rewritten.

### 3.2 Descriptions

Tool and field descriptions are written to stop the misreadings already seen in the insights work (005, 007):

- Say the time period for every number: "Dec 2010 – Dec 2011" for past figures, "next 90 days" for predictions.
- Separate past behaviour (orders, spend, revenue) from predictions (chance, expected spend, likely buyers).
- Explain that "share change" is a category's change in its share of all category spend, not growth in its own spend.
- Give money as exact pounds and leave rounding to the client.

---

## 4. Resources and prompts

- **Resource** `witomni://glossary`: the glossary from `src/lib/glossary.ts`, plus the model limitations (009).
- **Prompt** `segment_strategy(slug)`: a ready-made prompt asking the client to fetch the segment and draft a plan. Not built yet (nice to have).

---

## 5. Access

No login. The dashboard itself is public, and the data is the public UCI Online Retail dataset, so a login on the connector would protect nothing the dashboard doesn't already show. The connector is read-only, and each call returns at most 100 rows.

**If the dashboard ever gets a login** (or real customer data is used), the connector needs one at the same time. Use OAuth 2.1 per the MCP authorization spec, with a hosted identity provider; credentials only ever in the `Authorization` header, never in the URL.

- Code: `src/lib/mcp/server.ts` (tools), `src/app/api/mcp/route.ts` (endpoint).
- Env: `MCP_PUBLIC_URL` (optional: the site's public URL for links in tool results, if it differs from the request origin).

---

## 6. Limits and errors

- Each response is under about 25 KB. `find_customers` caps rows at 100 and always reports `total`, so the client knows when results were cut.
- An unknown slug or id gets a tool error that lists the valid values (slugs) or says "no customer with that id".
- No PII beyond what the dashboard shows. Customer IDs are dataset IDs, with no names or emails.

---

## 7. Testing

- Unit tests: each tool against the built JSON; `find_customers` totals match the Customers page for the same filters.
- MCP Inspector (`npx @modelcontextprotocol/inspector`) against `localhost:3000/api/mcp`.
- End to end: add it as a Claude custom connector, then ask "Which segment should I focus on next quarter and who are the top 10 customers in it?" Check every number against the dashboard.

---

## 8. Setup (for the README)

1. **Claude:** Settings → Connectors → Add custom connector → `https://<site>/api/mcp`.
2. **Claude Code:** `claude mcp add --transport http witomni https://<site>/api/mcp`.
