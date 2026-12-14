# CartSpec — Show HN Launch Kit (`$0`)

**Title (`76/80` chars):**
`Show HN: CartSpec – Audit Shopify stores for AI shopping readiness in CI`

**Target URL:**
`https://cartspec.vespori.com` *(or `https://github.com/devansh2396/cartspec`)*

**Timing Window:**
Locked slot: `2026-12-14 07:00 AM PT` / `20:30 IST` via `task-14600` under verified HN account `devansh2396` (strictly respecting Hacker News rules: zero upvote asks, honest engineering breakdown in Comment #1).

---

## Maker First Comment (Plain Technical Prose — Zero Hype)

Hi HN, I built CartSpec to check why live DTC storefronts break when parsed by ChatGPT Shopping (`OAI-SearchBot`), PerplexityBot, and Google Merchant Center.

Over the past few days I ran a deterministic pass across 52 public DTC stores (45 on Shopify, source + full dataset in `packages/auditor` and `/benchmark` on the site). The pattern was consistent even on large brands:

- **Theme Offer parity drift:** Shopify product pages frequently emit `schema.org/InStock` in rendered JSON-LD while every variant in `/products.json` has `available: false`, or display stale cached variant prices. Google Merchant Center flags those mismatches silently, and agent crawlers drop or misprice the SKU.
- **Missing policy schema (`83%` / `88%`):** Most themes print "30-day free returns" and shipping windows in visible HTML text, yet `MerchantReturnPolicy` (`83%`) and `OfferShippingDetails` (`88%`) are omitted from Product JSON-LD.
- **Unindexed variant barcodes (`87%`):** Most sampled Shopify catalogs have blank `barcode` fields on variants in `/products.json`.

CartSpec has two parts, both runnable without creating an account:

1. **Zero-dependency MIT CLI, GitHub Action & stdio MCP server (`npx cartspec audit <domain> --min-score 70` or `npx -y cartspec mcp`, `v0.1.4`):** Checks 7 AI crawler rules in `robots.txt`, detects HTTP 403/WAF bot-challenge blocks explicitly instead of misreporting missing schema, parses `@graph` JSON-LD, compares live product page Offers against `/products.json` price/availability, separates findings into a 4-bucket Evidence Taxonomy (`Verified Checkout Facts`, `Contradictions` with a score reconciliation penalty, `Human Policy Fallbacks`, and `Missing Fields`), and outputs ready-to-paste Shopify Liquid fixes or platform-agnostic HTML `<script type="application/ld+json">` patches for non-Shopify storefronts (also exposed as `audit_storefront` and `generate_schema_patch` MCP tools for Claude Desktop / Cursor). Plus 5 live engineering guides documenting Merchant Center and AI crawler behavior at `/guides`.
2. **Scoped Shopify OAuth enricher (`cartspec.*` metafields):** For merchants who want an automated catalog pass, it requests expiring OAuth tokens, extracts verifiable attributes (materials, care instructions, use cases) into an isolated `cartspec` metafield namespace via `metafieldsSet`, and supports 1-click full rollback via `metafieldsDelete` without touching theme files.

Repo + MIT auditor: https://github.com/devansh2396/cartspec
Live 52-brand leaderboard: https://cartspec.vespori.com/benchmark

Happy to run an audit on any live domain in the comments or hear where storefront parsers break on non-Shopify stacks.

---

## Live Comment Audit Command

For any domain shared in HN comments, generate a verified technical audit reply with `--ref hn` (routes visitors to `?ref=hn` instead of `?ref=producthunt`):

```bash
node studio/scripts/ph_live_audit_reply.mjs <store-url> --ref hn
```
