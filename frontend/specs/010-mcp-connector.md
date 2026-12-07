# 010 — MCP Connector

| | |
|---|---|
| **Status** | Built v0.1: open (no login), OAuth ready to switch on |
| **Derives from** | [001](001-architecture.md), [002](002-data-layer.md), [008 §6](008-strategy-assistant.md) (sources) |
| **Route** | `/api/mcp` (Streamable HTTP) |
| **Last updated** | 2026-12-07 |

---

## 1. Job

Let any MCP client fetch Witomni's data itself: Claude (as a custom connector), Claude Code, Cursor, or a self-hosted model. It answers the same questions as the dashboard, in the same terms, with the same sources. It does not write, score or predict anything new.

Out of scope: writing data, running models, AI-written insights or strategies (those stay in the dashboard), user accounts.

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

**Now: no login.** The dashboard itself is public, and the data is the public UCI Online Retail dataset, so a login on the connector would protect nothing the dashboard doesn't already show. The connector is read-only, and each call returns at most 100 rows.

**Later: OAuth.** Switch it on by setting `MCP_AUTH_ISSUER`, at the same time the dashboard gets a login, and before any real customer data is used. Everything below describes that mode; it is built and tested.

Access uses **OAuth 2.1**, following the MCP authorization spec. Credentials never go in the URL.

| Client | How it connects |
|---|---|
| Claude (claude.ai custom connector) | The plain URL `https://<site>/api/mcp`. Claude finds the OAuth server through the endpoint's metadata, the user signs in, and Claude holds the token. |
| Claude Code, Cursor, self-hosted | The same OAuth flow where the client supports it. Otherwise an access token, sent only in the `Authorization: Bearer` header. |

- **Identity provider:** a hosted one (e.g. Auth0, WorkOS, Clerk or Stytch) rather than writing our own OAuth server. The endpoint only validates tokens: issuer, audience, expiry and scope `witomni:read`.
- The endpoint publishes OAuth Protected Resource Metadata (`/.well-known/oauth-protected-resource`). A request with no token or an invalid token gets `401` with a `WWW-Authenticate` header pointing to it.
- **Who can sign in:** an allowlist of team members, set in the provider.
- Env vars: `MCP_AUTH_ISSUER` (required: the provider's issuer URL; its signing keys are found through its published metadata), `MCP_AUTH_AUDIENCE` (optional: expected `aud`; default is the resource URL), `MCP_PUBLIC_URL` (optional: the site's public URL, if it differs from the request origin), `MCP_AUTH_SCOPE` (optional: default `witomni:read`).
- If `MCP_AUTH_ISSUER` is not set, the endpoint is open (no login), and the metadata route returns `404`.
- Code: `src/lib/mcp/auth.ts` (token checks), `src/lib/mcp/server.ts` (tools), `src/app/api/mcp/route.ts` (endpoint), `src/app/.well-known/oauth-protected-resource/` (metadata).
- No rate limit: tools only read static data and never call an AI model, so the connected client's AI usage costs us nothing. Sign-in (allowlist) and the 100-row cap per call are the guards; Vercel's own protections cover abusive traffic.
- Which provider to use is still open (§9).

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

**Now (no login):**

1. **Claude:** Settings → Connectors → Add custom connector → `https://<site>/api/mcp`.
2. **Claude Code:** `claude mcp add --transport http witomni https://<site>/api/mcp`.

**With OAuth switched on:** create the app in the identity provider, add team members to the allowlist, set `MCP_AUTH_ISSUER` in Vercel and redeploy. Then connect as above and sign in when prompted (in Claude Code, run `/mcp`).

---

## 9. Open questions

- Which identity provider to use. This depends on cost and on whether it supports dynamic client registration, which Claude uses to register itself.
