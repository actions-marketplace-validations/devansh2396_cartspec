# `cartspec`

[![Glama MCP Score](https://glama.ai/mcp/servers/devansh2396/cartspec/badges/score.svg)](https://glama.ai/mcp/servers/devansh2396/cartspec)

Zero-dependency deterministic CLI, MCP server (`io.github.devansh2396/cartspec`), & Node.js SDK to audit any Shopify or DTC storefront for **AI shopping agent readiness** (ChatGPT Shopping / `OAI-SearchBot`, Perplexity / `PerplexityBot`, Google Shopping / UCP, Shop MCP, and ClaudeBot).

- Live Web Auditor & 1-Click Shopify OAuth Sync: https://cartspec.vespori.com
- Live 52-Brand DTC Empirical Benchmark: https://cartspec.vespori.com/benchmark

## Quick CLI Usage

```bash
npx cartspec audit allbirds.com
npx cartspec audit tecovas.com --json
```

## MCP Server (Claude Desktop / Cursor / Windsurf)

CartSpec includes a zero-dependency stdio MCP server exposing `audit_storefront` and `generate_schema_patch`:

```json
{
  "mcpServers": {
    "cartspec": {
      "command": "npx",
      "args": ["-y", "cartspec", "mcp"]
    }
  }
}
```

## What It Audits Deterministically

1. **`robots.txt` AI Crawler Directives:** `OAI-SearchBot`, `GPTBot`, `PerplexityBot`, `Google-Extended`, `ClaudeBot`, `Anthropic-AI`, and wildcard rules.
2. **Schema.org Policy, Offer & Conflict Graph:** Extracts `Product`, `ProductGroup`, `Offer`, `GTIN`/`SKU`, `MerchantReturnPolicy`, `OfferShippingDetails`, and `AggregateRating` from live HTML JSON-LD blocks, and flags competing duplicate `Product` JSON-LD script tags colliding on the same product page.
3. **Agent Discovery Endpoints:** Checks `/sitemap.xml`, `/llms.txt`, `/.well-known/ucp`, and `/.well-known/mcp`.
4. **Live Shopify `/products.json` Telemetry:** Samples up to 25 SKUs for barcode/GTIN completeness, SKU codes, weights, descriptions, and exports a ready-to-import Shopify Metafields CSV + hardened Shopify Markets Liquid JSON-LD patch (zero-decimal currencies `JPY`/`KRW`/`VND`, numeric 8/12/13/14-digit GTIN check, and multi-variant `ProductGroup`/`hasVariant`).

## GitHub Action (`CartSpec Storefront Audit`)

Fail theme or Hydrogen CI builds before a merge accidentally blocks `OAI-SearchBot` or strips JSON-LD schema:

```yaml
- uses: devansh2396/cartspec@v0.1.9
  with:
    store: yourstore.com
    min_score: 70
```

## Hosted Monitoring, Agent Skill & Done-For-You 24h Shopify Fix

- **Free 5-Second Auditor & Email-Unlocked Liquid Patch:** https://cartspec.vespori.com
- **24h Fixed-Scope Storefront Fixes (from `$49` direct / `$50` Fiverr Escrow):**
  - Direct (`$49 / $149 / $249`): https://cartspec.vespori.com/#founding-sync
  - Fiverr Escrow (`$50 / $150 / $250`): https://www.fiverr.com/s/K3kjr14
- **Free Agent Skill on Agensi.io:** https://www.agensi.io/skills/cartspec-shopify-json-ld-ai-shopping-parity-auditor
- **Duplicate JSON-LD & Variant Parity Deep Dive (`v0.1.9`):** https://dev.to/shipcraftlabs/why-green-shopify-schema-badges-still-fail-google-merchant-center-and-ai-shopping-duplicate-19n1
- **Founding Pro ($29/mo):** Automated weekly AI readiness & `/products.json` parity drift monitoring (up to 500 SKUs).
- **Agency Scale ($79/mo):** Multi-store monitoring + client-ready schema & GMC parity scorecards (up to 5,000 SKUs).

## Programmatic SDK Usage

```js
import { auditStorefront } from 'cartspec';

const report = await auditStorefront('allbirds.com');
console.log(report.score, report.grade, report.prioritizedFixes);
```
