export interface GuideArticle {
  slug: string;
  title: string;
  summary: string;
  readTime: string;
  updatedAt: string;
  category: string;
  sections: Array<{
    heading: string;
    body: string[];
    codeTitle?: string;
    code?: string;
  }>;
  faqs: Array<{ q: string; a: string }>;
}

export const GUIDES: GuideArticle[] = [
  {
    slug: 'chatgpt-shopping-shopify-readiness-checklist',
    title: 'ChatGPT Shopping & Perplexity Readiness Checklist for Shopify Stores',
    summary:
      'What AI shopping agents actually check before recommending your SKUs — and the 5 machine-readability layers most Shopify themes miss.',
    readTime: '6 min read',
    updatedAt: '2026-12-05',
    category: 'Agentic Readiness',
    sections: [
      {
        heading: 'Why Beautiful Storefronts Still Get Skipped by Shopping Agents',
        body: [
          'Modern AI shopping workflows (ChatGPT Shopping via OAI-SearchBot, Perplexity Shopping, and Google AI Mode / Universal Commerce Protocol) do not browse visual carousels or hover menus. They parse structured responses first: robots.txt crawler allowances, Schema.org JSON-LD blocks, Shopify variant GTINs/barcodes, and explicit shipping + return SLA declarations.',
          'When a user asks an agent for a concrete constraint — for example, breathable merino sneakers under $140 with a 30-day free return policy — stores without structured MerchantReturnPolicy and material attributes are filtered out at the retrieval step.',
        ],
      },
      {
        heading: '1. Audit Your robots.txt for OAI-SearchBot vs. Training Bots',
        body: [
          'Many merchants installed generic anti-AI apps that blocked OAI-SearchBot, PerplexityBot, and ClaudeBot globally. Blocking search-and-shopping user-agents prevents live product discovery while leaving competitors visible.',
          'Keep checkout and cart paths private (/cart, /checkout, /account) while explicitly allowing commercial shopping crawlers on /products/ and /collections/.',
        ],
        codeTitle: 'robots.txt.liquid (Shopify Safe AI Shopping Rules)',
        code: `User-agent: OAI-SearchBot
Allow: /products/
Allow: /collections/
Disallow: /cart
Disallow: /checkout

User-agent: PerplexityBot
Allow: /products/
Allow: /collections/
Disallow: /cart
Disallow: /checkout`,
      },
      {
        heading: '2. Fix Variant GTINs, SKUs & Return Policy Schema',
        body: [
          'Human shoppers look at a footer link that says "Returns". AI agents need machine-readable MerchantReturnPolicy and OfferShippingDetails JSON-LD attached directly inside your Product Offer graph, plus clean barcodes (UPC/EAN/GTIN) on every variant.',
          'Run your store through the CartSpec live auditor to see your exact score and download the targeted Shopify Metafield CSV in 5 seconds.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Does enabling OAI-SearchBot expose customer checkout data?',
        a: 'No. Allowing OAI-SearchBot on public /products/ and /collections/ paths while keeping /cart, /checkout, and /account disallowed exposes only public catalog merchandising.',
      },
      {
        q: 'How long does it take to add structured product attributes on Shopify?',
        a: 'Using CartSpec’s deterministic OAuth metafield diff + 1-click write-back (or bulk Metafield CSV export), merchants typically enrich hundreds of active SKUs in under 5 minutes.',
      },
    ],
  },
  {
    slug: 'shopify-merchant-return-policy-shipping-json-ld-liquid',
    title: 'How to Add MerchantReturnPolicy & OfferShippingDetails JSON-LD in Shopify Liquid',
    summary:
      'Copy-paste Liquid schema snippet eliminating Google Shopping and AI agent policy warnings across every Shopify product page.',
    readTime: '5 min read',
    updatedAt: '2026-12-05',
    category: 'Liquid & Schema',
    sections: [
      {
        heading: 'The Missing Offer Policy Block in Default Shopify Themes',
        body: [
          'Even high-performing Shopify Plus themes typically output basic Product name, image, price, and availability inside JSON-LD — while omitting returnPolicyCountry, merchantReturnDays, returnFees, and shippingRate inside Offer.',
          'Adding a dedicated Liquid snippet right inside templates/product.liquid or snippets/meta-tags.liquid resolves policy ambiguity deterministically across your entire catalog.',
        ],
        codeTitle: 'snippets/cartspec-agentic-policy.liquid',
        code: `{%- assign zero_decimal_currencies = 'JPY,KRW,VND,CLP,ISK,TWD,HUF,UGX,RWF,PYG' | split: ',' -%}
{%- assign currency_code = cart.currency.iso_code | default: shop.currency -%}
{%- assign variant = product.selected_or_first_available_variant -%}
{%- if zero_decimal_currencies contains currency_code -%}
  {%- assign variant_price = variant.price | money_without_currency | remove: ',' | remove: '.' | remove: ' ' | strip -%}
{%- else -%}
  {%- assign variant_price = variant.price | divided_by: 100.0 -%}
{%- endif -%}
{%- assign clean_barcode = variant.barcode | strip -%}
{%- assign barcode_len = clean_barcode.size -%}
{%- assign barcode_non_digits = clean_barcode | remove: '0' | remove: '1' | remove: '2' | remove: '3' | remove: '4' | remove: '5' | remove: '6' | remove: '7' | remove: '8' | remove: '9' -%}
{%- assign is_valid_gtin_len = false -%}
{%- if barcode_len == 8 or barcode_len == 12 or barcode_len == 13 or barcode_len == 14 -%}
  {%- assign is_valid_gtin_len = true -%}
{%- endif -%}
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": {{ product.title | json }},
  "sku": {{ variant.sku | json }},
  {% if clean_barcode != blank and barcode_non_digits == blank and is_valid_gtin_len %}
  "gtin": {{ clean_barcode | json }},
  {% endif %}
  "offers": {
    "@type": "Offer",
    "url": {{ shop.url | append: variant.url | json }},
    "priceCurrency": {{ currency_code | json }},
    "price": {{ variant_price | json }},
    "availability": "https://schema.org/{% if variant.available %}InStock{% else %}OutOfStock{% endif %}",
    "hasMerchantReturnPolicy": {
      "@type": "MerchantReturnPolicy",
      "applicableCountry": "US",
      "returnPolicyCategory": "https://schema.org/MerchantReturnFiniteReturnWindow",
      "merchantReturnDays": 30,
      "returnMethod": "https://schema.org/ReturnByMail",
      "returnFees": "https://schema.org/FreeReturn"
    },
    "shippingDetails": {
      "@type": "OfferShippingDetails",
      "shippingRate": {
        "@type": "MonetaryAmount",
        "value": "0.00",
        "currency": {{ currency_code | json }}
      },
      "shippingDestination": {
        "@type": "DefinedRegion",
        "addressCountry": "US"
      },
      "deliveryTime": {
        "@type": "ShippingDeliveryTime",
        "handlingTime": { "@type": "QuantitativeValue", "minValue": 0, "maxValue": 1, "unitCode": "DAY" },
        "transitTime": { "@type": "QuantitativeValue", "minValue": 2, "maxValue": 5, "unitCode": "DAY" }
      }
    }
  }
}
</script>`,
      },
      {
        heading: 'Verify Live Rendering Instead of Assuming Theme App Blocks Work',
        body: [
          'Theme upgrades and third-party SEO apps frequently overwrite custom snippets silently. After pasting any Liquid JSON-LD block, verify the rendered HTML directly with CartSpec so hasReturnPolicy and hasShippingDetails both evaluate green in production.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Can I paste the exact Liquid snippet CartSpec generates for my domain?',
        a: 'Yes. Running your store URL through cartspec.vespori.com generates a custom JSON-LD snippet pre-filled with your real storefront origin and Organization name.',
      },
      {
        q: 'Does MerchantReturnPolicy conflict with Google & YouTube app structured data?',
        a: 'No — using a clean top-level @id reference works cleanly alongside existing theme Product JSON-LD blocks.',
      },
    ],
  },
  {
    slug: 'shopify-metafields-ucp-agentic-storefronts',
    title: 'Shopify Metafields Required for Agentic Storefronts, Shop MCP & UCP',
    summary:
      'Why fluffy marketing copy fails structured agent queries, and how deterministic metafield schemas turn product titles and tags into clean catalog attributes.',
    readTime: '7 min read',
    updatedAt: '2026-12-05',
    category: 'Catalog Engineering',
    sections: [
      {
        heading: 'Turn Unstructured Descriptions Into Structured Merchandising Facts',
        body: [
          'Shopify merchants often bury critical facts — fabric weight, waterproof ratings, allergen notes, compatible hardware sizes, or intended use-case — inside prose paragraphs that public /products.json feeds flatten or truncate.',
          'Extracting verified facts from your existing descriptions, tags, and variants into explicit metafields ensures both storefront filters and AI shopping protocols read identical product specifications.',
        ],
      },
      {
        heading: 'Reversible Enrichment Without Inventing Marketing Fluff',
        body: [
          'A major risk with naive AI catalog tools is hallucinating warranties, materials, or certifications you never approved. CartSpec parses only verifiable facts already present in your Shopify Admin catalog, writes strictly inside the isolated cartspec namespace, and provides 1-click rollback if anything looks off.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Does CartSpec overwrite my existing theme or Shopify Plus metafields?',
        a: 'Never. CartSpec writes strictly to the isolated cartspec namespace (cartspec.agent_summary, cartspec.detected_materials, cartspec.use_cases, cartspec.readiness_flags) and supports 1-click undo.',
      },
      {
        q: 'Do draft products get audited inside the Admin GraphQL sync?',
        a: 'Yes. Unlike public storefront scrapers, connecting Shopify OAuth inspects DRAFT and private-metafield SKUs before you publish a new drop.',
      },
    ],
  },
  {
    slug: 'shopify-catalog-requirements-chatgpt-shopping',
    title: 'Shopify Catalog Listing Requirements for ChatGPT Shopping (2026 Technical Checklist)',
    summary:
      'Exact technical requirements ChatGPT Shopping (OAI-SearchBot), Perplexity Shopping, and UCP check on Shopify product pages — backed by our 52-brand audit.',
    readTime: '6 min read',
    updatedAt: '2026-12-13',
    category: 'ChatGPT Shopping',
    sections: [
      {
        heading: 'What ChatGPT Shopping Actually Parses on a Shopify Product URL',
        body: [
          'ChatGPT Shopping (OAI-SearchBot) does not evaluate Shopify hero banners or slide-out cart upsells. It retrieves machine-readable product offers by checking robots.txt permissions, Product + Offer Schema.org JSON-LD graphs, live /products.json stock and pricing parity, variant GTIN/UPC identifiers, and structured return + shipping policy objects.',
          'Across the 45 live Shopify stores we audited in our 52-brand DTC benchmark, 83% omitted MerchantReturnPolicy, 88% omitted OfferShippingDetails transit and handling windows, and 87% had missing variant barcodes.',
        ],
      },
      {
        heading: '1. Allow OAI-SearchBot on Catalog Paths Without Opening Checkout',
        body: [
          'Audit templates/robots.txt.liquid so OAI-SearchBot and PerplexityBot can crawl /products/ and /collections/ cleanly while /cart, /checkout, and /account remain disallowed.',
          'If a third-party app blocked all AI user agents site-wide, ChatGPT Shopping drops your product URLs before comparing prices or reviews.',
        ],
        codeTitle: 'robots.txt.liquid (ChatGPT Shopping + Perplexity Safe Allowlist)',
        code: `User-agent: OAI-SearchBot
Allow: /products/
Allow: /collections/
Disallow: /cart
Disallow: /checkout
Disallow: /account

User-agent: PerplexityBot
Allow: /products/
Allow: /collections/
Disallow: /cart
Disallow: /checkout`,
      },
      {
        heading: '2. Required Product, Offer, GTIN & Policy Schema Fields',
        body: [
          'Ensure each render of a product URL outputs valid @type Product JSON-LD containing sku, gtin13/gtin12 (matching Shopify variant barcode), exact Offer price and priceCurrency, schema.org/InStock or OutOfStock availability matching selected_or_first_available_variant, hasMerchantReturnPolicy (merchantReturnDays, returnFees, returnPolicyCategory), and shippingDetails (handlingTime, transitTime, shippingRate).',
          'You can test any storefront URL free in 5 seconds at cartspec.vespori.com or gate theme pull requests in GitHub Actions using npx cartspec audit <domain> --min-score 70.',
        ],
      },
    ],
    faqs: [
      {
        q: 'Do Shopify stores need a separate feed app to show up in ChatGPT Shopping?',
        a: 'No third-party feed tax is required for foundational retrieval. Allowing OAI-SearchBot in robots.txt and publishing accurate Product + Offer + MerchantReturnPolicy + OfferShippingDetails JSON-LD alongside clean variant GTINs covers the core storefront signal layer.',
      },
      {
        q: 'How do I check whether my current Shopify theme passes?',
        a: 'Paste your domain at https://cartspec.vespori.com or run npx cartspec audit yourstore.com --min-score 70 in your terminal. CartSpec inspects robots.txt, JSON-LD, /products.json parity, and exports a copy-paste Liquid patch.',
      },
    ],
  },
  {
    slug: 'google-merchant-center-availability-mismatch-shopify',
    title: 'Fixing Google Merchant Center Availability & Price Mismatches in Shopify Liquid',
    summary:
      'Why Shopify themes still emit schema.org/InStock when every variant in /products.json is sold out, and the 4-line Liquid fix plus CI gate.',
    readTime: '5 min read',
    updatedAt: '2026-12-13',
    category: 'Merchant Center QA',
    sections: [
      {
        heading: 'The Silent Shopify Theme Bug Triggering Disapprovals',
        body: [
          'One of the highest-impact contradictions CartSpec uncovered in our 52-brand audit happens when a Shopify theme hardcodes "InStock" or reads a stale page-level flag while /products.json reports available: false across every variant.',
          'Google Merchant Center automated item updates compare your Merchant feed against live structured data on the landing page. An InStock JSON-LD tag on a sold-out product page triggers temporary item disapprovals, wasted ad spend, and trust-score drops.',
        ],
      },
      {
        heading: 'Fix Variant-Scoped Availability and Price in Liquid JSON-LD',
        body: [
          'Always bind both Product availability and Offer price inside JSON-LD to the exact variant state rendered in HTML (selected_or_first_available_variant for canonical variant pages, or explicit product.available guard for default templates) — never hardcode InStock.',
        ],
        codeTitle: 'snippets/cartspec-variant-parity.liquid',
        code: `{%- assign zero_decimal_currencies = 'JPY,KRW,VND,CLP,ISK,TWD,HUF,UGX,RWF,PYG' | split: ',' -%}
{%- assign currency_code = cart.currency.iso_code | default: shop.currency -%}
<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "ProductGroup",
  "productGroupID": {{ product.id | json }},
  "name": {{ product.title | json }},
  "url": {{ shop.url | append: product.url | json }},
  "hasVariant": [
    {%- for variant in product.variants -%}
      {%- if zero_decimal_currencies contains currency_code -%}
        {%- assign variant_price = variant.price | money_without_currency | remove: ',' | remove: '.' | remove: ' ' | strip -%}
      {%- else -%}
        {%- assign variant_price = variant.price | divided_by: 100.0 -%}
      {%- endif -%}
    {
      "@type": "Product",
      "name": {{ product.title | append: ' - ' | append: variant.title | json }},
      "sku": {{ variant.sku | json }},
      "offers": {
        "@type": "Offer",
        "url": {{ shop.url | append: variant.url | json }},
        "priceCurrency": {{ currency_code | json }},
        "price": {{ variant_price | json }},
        "availability": "https://schema.org/{% if variant.available %}InStock{% else %}OutOfStock{% endif %}"
      }
    }{% unless forloop.last %},{% endunless %}
    {%- endfor -%}
  ]
}
</script>`,
      },
      {
        heading: 'Catch Theme Regressions Before Merge With MIT CI Checks',
        body: [
          'Theme updates and merchandising app embeds regularly re-introduce conflicting JSON-LD scripts. Run npx cartspec audit yourstore.com --min-score 70 in GitHub Actions (devansh2396/cartspec@v0.1.3) to fail builds automatically whenever Offer availability or price contradicts live /products.json data.',
        ],
      },
    ],
    faqs: [
      {
        q: 'How does CartSpec detect JSON-LD vs /products.json contradictions?',
        a: 'CartSpec fetches rendered product HTML alongside the store’s live /products.json endpoint, comparing JSON-LD Offer price and schema.org availability against variant availability and pricing in production — penalizing contradictions explicitly under our 4-bucket Evidence Taxonomy.',
      },
      {
        q: 'Can CartSpec catch currency or price drift on variant-specific URLs?',
        a: 'Yes. Both the web auditor and CLI parse Offer price and priceCurrency against live Shopify variant data so currency or price formatting mismatches surface immediately.',
      },
    ],
  },
];
