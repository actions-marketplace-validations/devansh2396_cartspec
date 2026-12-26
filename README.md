# CartSpec

[![CartSpec Benchmark Example — Tecovas](https://cartspec.vespori.com/api/badge?store=tecovas.com)](https://cartspec.vespori.com/audit/tecovas.com)

**Agentic Storefront Protocol Auditor & Catalog Optimizer** for Shopify and modern e-commerce storefronts (`https://cartspec.vespori.com`).

Built by [ShipCraft Labs](https://vespori.com) (`devansh@vespori.com`), CartSpec audits live stores deterministically for compatibility with AI shopping agents (ChatGPT Shopping / `OAI-SearchBot`, Perplexity / `PerplexityBot`, Google AI Mode / UCP, Shop MCP, ClaudeBot) and applies 1-click reversible Shopify Admin GraphQL metafields.

## Quickstart (`npx` CLI & Zero-Dep MCP Server)

```bash
npx cartspec audit allbirds.com
npx cartspec audit tecovas.com --json
```

Or wire CartSpec directly into Claude Desktop, Cursor, or any stdio MCP client (`audit_storefront` + `generate_schema_patch`):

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

## Glama MCP Server

[![devansh2396/cartspec MCP server](https://glama.ai/mcp/servers/devansh2396/cartspec/badges/score.svg)](https://glama.ai/mcp/servers/devansh2396/cartspec)

CartSpec is indexed in the Glama MCP directory (`https://glama.ai/mcp/servers/devansh2396/cartspec`) and Official MCP Registry (`io.github.devansh2396/cartspec`), where you can:
- Browse the server's tools (`audit_storefront`, `generate_schema_patch`) and check its quality score
- Test the server online using [MCP Inspector](https://glama.ai/mcp/inspector)

## Install as an AI Agent Skill (`SKILL.md`)

Use [`skills/cartspec-shopify-audit/SKILL.md`](skills/cartspec-shopify-audit/SKILL.md) with Claude Code, Cursor, Codex, or Gemini CLI so your coding agent can audit live storefronts, catch `InStock`/`/products.json` Offer mismatches, and generate safe Liquid JSON-LD patches automatically.

## Video Walkthroughs

- Full 16:9 Product Walkthrough: https://www.youtube.com/watch?v=2KWYHt1HDRM
- 52-Brand DTC Readiness Short: https://www.youtube.com/shorts/ydCAGpSwzms
- Shopify `InStock` Parity Teardown Short: https://www.youtube.com/shorts/qaRCfGGMwG4

## Live 52-Brand DTC Benchmark & Playbooks

- Interactive 52-Brand Benchmark Study: https://cartspec.vespori.com/benchmark
- Canonical Medium Write-Up: https://medium.com/@futurewealth.ailab/we-audited-52-live-dtc-storefronts-for-ai-shopping-agent-readiness-here-is-what-broke-023d0775c5a1
- Duplicate JSON-LD & Variant Parity Deep Dive (`v0.1.9`): https://dev.to/shipcraftlabs/why-green-shopify-schema-badges-still-fail-google-merchant-center-and-ai-shopping-duplicate-19n1
- Public Storefront Auditor & 1-Click Shopify OAuth Sync: https://cartspec.vespori.com
- Engineering Guides: https://cartspec.vespori.com/guides

## Done-For-You Storefront Fixes & Ecosystem

- **24h Fixed-Scope Storefront Remediation (`$50` Escrow / `$49` Direct):** Need Google Merchant Center `MerchantReturnPolicy`, `OfferShippingDetails`, duplicate `Product` JSON-LD deduplication, or `/products.json` availability parity fixed in 24 hours? Order via [Fiverr Escrow (\$50)](https://www.fiverr.com/s/K3kjr14) or unlock your free patch / `$49` direct fix on [cartspec.vespori.com](https://cartspec.vespori.com).
- **Free Agent Skill on Agensi.io:** [CartSpec — Shopify JSON-LD & AI Shopping Parity Auditor](https://www.agensi.io/skills/cartspec-shopify-json-ld-ai-shopping-parity-auditor)
- **Official MCP Registry & Glama:** `io.github.devansh2396/cartspec` · [Glama Grade A (`4.3/5.0`)](https://glama.ai/mcp/servers/devansh2396/cartspec)

## GitHub Action (`CartSpec Storefront Audit`)

- **GitHub Marketplace:** https://github.com/marketplace/actions/cartspec-agentic-storefront-audit

Prevent theme changes or CDN rules from breaking AI shopping crawlers or Product JSON-LD:

```yaml
name: Storefront AI Readiness Check
on: [pull_request]
jobs:
  cartspec:
    runs-on: ubuntu-latest
    steps:
      - uses: devansh2396/cartspec@v0.1.5
        with:
          store: allbirds.com
          min_score: 70
```

## Architecture

- [`packages/auditor`](packages/auditor) — Zero-dependency deterministic Node.js CLI & SDK (`cartspec` on npm).
- [`apps/web`](apps/web) — Next.js 15 storefront workbench, 52 SSR `/audit/[slug]` brand pages, Shopify OAuth 2.0 (`expiring=1` + refresh rotation), `metafieldsSet`/`metafieldsDelete` 1-click write-back & rollback, GDPR/product webhooks, and Paddle Checkout.
- [`extensions/agentic-schema-embed`](extensions/agentic-schema-embed) — 1-toggle Shopify Theme App Embed for `MerchantReturnPolicy` and `OfferShippingDetails` JSON-LD.
