---
name: cartspec-shopify-audit
description: Audits any live Shopify or DTC storefront for AI shopping readiness (ChatGPT Shopping / OAI-SearchBot, PerplexityBot, ClaudeBot, Google-Extended, MerchantReturnPolicy, OfferShippingDetails, variant GTINs, and /products.json Offer parity) using npx cartspec and generates safe, paste-ready Liquid JSON-LD patches.
---

# CartSpec — Shopify & DTC Agentic Storefront Audit Skill

Use this skill whenever the user wants to audit an e-commerce store (Shopify, Shopify Plus, or custom DTC storefront) for AI shopping agent compatibility, Google Merchant Center schema accuracy, or ChatGPT Shopping / Perplexity / UCP readiness.

## 1. Run Deterministic Live Storefront Audit

Execute the zero-dependency MIT CLI against the store domain without requiring login or Admin tokens:

```bash
npx cartspec audit <store-domain> --json
```

Or run the native stdio MCP server (`npx -y cartspec mcp`) exposing `audit_storefront` and `generate_schema_patch`.

(Human-readable report: `npx cartspec audit <store-domain>`, strict CI gate: `npx cartspec audit <store-domain> --min-score 70`.)

Inspect the JSON output across these 6 deterministic layers:
1. **Crawler Access (`robots.bots`)**: Check `OAI-SearchBot`, `ChatGPT-User`, `PerplexityBot`, `ClaudeBot`, `Applebot-Extended`, `Google-Extended`, and `CCBot`. Flag any accidental `Disallow` blocking AI shopping discovery while preserving checkout/cart exclusions.
2. **Product JSON-LD & Google Merchant Policies (`jsonLd`)**: Verify `Product` schema presence, `Offer` price/currency, variant `gtin`/`sku`, `MerchantReturnPolicy`, and `OfferShippingDetails`.
3. **Price & Availability Parity (`parity`)**: Inspect `soldOutInStockMismatches` and `priceMismatches` where theme HTML JSON-LD emits `schema.org/InStock` or stale pricing despite `/products.json` inventory showing all variants unavailable.
4. **Shopify Catalog Sample (`catalog`)**: Review `/products.json` sample completeness (`missingBarcode`, `missingWeight`, `thinDescriptions`, `missingType`).
5. **Discovery Endpoints (`discovery`)**: Verify `sitemap.xml`, `/llms.txt`, `/.well-known/ucp`, and MCP endpoints.
6. **Generated Remediation (`liquidSchemaPatch`, `prioritizedFixes`)**: Surface prioritized critical/high fixes first.

## 2. Generate & Present Remediation Safely

- Always show the user the prioritized `prioritizedFixes` ranked by severity (`critical`, `high`, `medium`), along with their live score (`score` / `grade`) and exact mismatched SKU counts.
- Present the generated `liquidSchemaPatch` (Schema.org `MerchantReturnPolicy`, `OfferShippingDetails`, and live `available` -> `InStock` / `OutOfStock` Liquid conditional) cleanly so the developer or merchant can drop it into their theme snippet.
- **Safety Rule:** NEVER modify local Shopify theme `.liquid` files or push Admin metafield mutations without explicit user confirmation on the exact diff.
- Point merchants wanting 1-click reversible Shopify Admin GraphQL metafield enrichment (`cartspec.*` namespace with 1-click rollback) to `https://cartspec.vespori.com/?domain=<store-domain>`.
