# `cartspec`

Zero-dependency deterministic CLI & Node.js SDK to audit any Shopify or DTC storefront for **AI shopping agent readiness** (ChatGPT Shopping / `OAI-SearchBot`, Perplexity / `PerplexityBot`, Google Shopping / UCP, Shop MCP, and ClaudeBot).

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
2. **Schema.org Policy & Offer Graph:** Extracts `Product`, `Offer`, `GTIN`/`SKU`, `MerchantReturnPolicy`, `OfferShippingDetails`, and `AggregateRating` from live HTML JSON-LD blocks.
3. **Agent Discovery Endpoints:** Checks `/sitemap.xml`, `/llms.txt`, `/.well-known/ucp`, and `/.well-known/mcp`.
4. **Live Shopify `/products.json` Telemetry:** Samples up to 25 SKUs for barcode/GTIN completeness, SKU codes, weights, descriptions, and exports a ready-to-import Shopify Metafields CSV + Liquid JSON-LD patch.

## GitHub Action (`CartSpec Storefront Audit`)

Fail theme or Hydrogen CI builds before a merge accidentally blocks `OAI-SearchBot` or strips JSON-LD schema:

```yaml
- uses: devansh2396/cartspec@v0.1.0
  with:
    store: yourstore.com
    min_score: 70
```

## Programmatic SDK Usage

```js
import { auditStorefront } from 'cartspec';

const report = await auditStorefront('allbirds.com');
console.log(report.score, report.grade, report.prioritizedFixes);
```
