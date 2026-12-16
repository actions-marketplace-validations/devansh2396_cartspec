/**
 * Pure deterministic parsers for AI shopping bots (robots.txt), Schema.org JSON-LD,
 * Shopify live /products.json catalogs, and 0-100 Agentic Storefront Readiness scoring.
 */

export const AI_SHOPPING_BOTS = [
  { agent: 'OAI-SearchBot', role: 'OpenAI ChatGPT Shopping & Search index' },
  { agent: 'ChatGPT-User', role: 'OpenAI live user browsing & product fetch' },
  { agent: 'GPTBot', role: 'OpenAI web corpus & model discovery' },
  { agent: 'PerplexityBot', role: 'Perplexity Shopping & answer engine index' },
  { agent: 'ClaudeBot', role: 'Anthropic web search & commerce retrieval' },
  { agent: 'Google-Extended', role: 'Google Gemini / AI Mode product grounding' },
  { agent: 'Applebot-Extended', role: 'Apple Intelligence discovery' },
];

const MATERIAL_KEYWORDS = [
  'merino', 'wool', 'cotton', 'organic cotton', 'linen', 'bamboo', 'eucalyptus',
  'leather', 'suede', 'canvas', 'nylon', 'polyester', 'recycled polyester',
  'silicone', 'stainless steel', 'titanium', 'aluminum', 'ceramic', 'glass', 'oak',
];

const USE_CASE_KEYWORDS = [
  'running', 'walking', 'travel', 'gym', 'training', 'hiking', 'office', 'everyday',
  'sleep', 'sensitive skin', 'waterproof', 'breathable', 'insulated', 'dishwasher safe',
];

/**
 * Strip HTML tags into clean single-spaced plain text.
 */
export function stripHtml(html) {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Evaluate robots.txt rules accurately for each AI shopping bot.
 */
export function parseRobotsTxt(raw) {
  const lines = String(raw || '').split(/\r?\n/);
  const groups = [];
  let current = null;

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const colon = line.indexOf(':');
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (key === 'user-agent') {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
    } else if ((key === 'disallow' || key === 'allow') && current) {
      current.rules.push({ type: key, path: value });
    }
  }

  function evaluateAgent(agentName) {
    const target = agentName.toLowerCase();
    const specificGroups = groups.filter((g) => g.agents.includes(target));
    const activeGroups = specificGroups.length > 0 ? specificGroups : groups.filter((g) => g.agents.includes('*'));

    if (activeGroups.length === 0) {
      return { agent: agentName, status: 'allowed', rule: 'no matching restriction', matchedScope: 'default' };
    }

    const matchedRules = activeGroups.flatMap((g) => g.rules);
    const rootDisallow = matchedRules.some((r) => r.type === 'disallow' && r.path === '/');
    const rootAllow = matchedRules.some((r) => r.type === 'allow' && r.path === '/');
    const productsDisallow = matchedRules.some(
      (r) => r.type === 'disallow' && (r.path === '/products' || r.path === '/products/' || r.path === '/products*'),
    );

    if (rootDisallow && !rootAllow) {
      return {
        agent: agentName,
        status: 'blocked',
        rule: 'Disallow: /',
        matchedScope: specificGroups.length > 0 ? agentName : '*',
      };
    }
    if (productsDisallow) {
      return {
        agent: agentName,
        status: 'restricted',
        rule: 'Disallow: /products',
        matchedScope: specificGroups.length > 0 ? agentName : '*',
      };
    }
    return {
      agent: agentName,
      status: 'allowed',
      rule: specificGroups.length > 0 ? 'explicitly permitted' : 'inherits * allow',
      matchedScope: specificGroups.length > 0 ? agentName : '*',
    };
  }

  const bots = AI_SHOPPING_BOTS.map((b) => ({
    ...b,
    ...evaluateAgent(b.agent),
  }));

  const blockedCount = bots.filter((b) => b.status === 'blocked').length;
  const restrictedCount = bots.filter((b) => b.status === 'restricted').length;
  const allowedCount = bots.filter((b) => b.status === 'allowed').length;

  return {
    present: String(raw || '').trim().length > 0,
    allowedCount,
    restrictedCount,
    blockedCount,
    bots,
  };
}

function flattenJsonLdNodes(input, out = []) {
  if (!input) return out;
  if (Array.isArray(input)) {
    for (const item of input) flattenJsonLdNodes(item, out);
    return out;
  }
  if (typeof input === 'object') {
    out.push(input);
    if (Array.isArray(input['@graph'])) flattenJsonLdNodes(input['@graph'], out);
  }
  return out;
}

function normalizeTypes(node) {
  const raw = node?.['@type'];
  if (!raw) return [];
  return (Array.isArray(raw) ? raw : [raw]).map((t) => String(t).split('/').pop());
}

/**
 * Extract all valid JSON-LD blocks from HTML and summarize Schema.org agentic commerce coverage.
 */
export function extractJsonLdSummary(html) {
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const nodes = [];
  let parseErrors = 0;

  let match;
  while ((match = regex.exec(String(html || ''))) !== null) {
    const rawJson = match[1].trim();
    if (!rawJson) continue;
    try {
      const parsed = JSON.parse(rawJson);
      flattenJsonLdNodes(parsed, nodes);
    } catch {
      parseErrors += 1;
    }
  }

  const productNodes = nodes.filter((n) => {
    const types = normalizeTypes(n);
    return types.includes('Product') || types.includes('ProductGroup');
  });

  const orgNodes = nodes.filter((n) => {
    const types = normalizeTypes(n);
    return types.includes('Organization') || types.includes('Store') || types.includes('OnlineStore');
  });

  const hasReturnPolicy = nodes.some(
    (n) => normalizeTypes(n).includes('MerchantReturnPolicy') || JSON.stringify(n).includes('hasMerchantReturnPolicy'),
  );
  const hasShippingDetails = nodes.some(
    (n) => normalizeTypes(n).includes('OfferShippingDetails') || JSON.stringify(n).includes('shippingDetails'),
  );
  const hasOfferPrice = productNodes.some((p) => {
    const offers = Array.isArray(p.offers) ? p.offers : [p.offers].filter(Boolean);
    return offers.some((o) => o && (o.price !== undefined || o.lowPrice !== undefined));
  });
  const hasGtinOrSku = productNodes.some(
    (p) => Boolean(p.gtin || p.gtin13 || p.gtin12 || p.gtin8 || p.mpn || p.sku),
  );
  const hasAggregateRating = productNodes.some((p) => Boolean(p.aggregateRating)) ||
    nodes.some((n) => normalizeTypes(n).includes('AggregateRating'));

  return {
    totalBlocks: nodes.length,
    parseErrors,
    productCount: productNodes.length,
    organizationCount: orgNodes.length,
    hasOfferPrice,
    hasGtinOrSku,
    hasReturnPolicy,
    hasShippingDetails,
    hasAggregateRating,
  };
}

/**
 * Extract deterministic catalog attribute gaps from Shopify /products.json payload and build Metafield CSV.
 */
export function analyzeShopifyCatalog(productsPayload, storeDomain = 'store.com') {
  const products = Array.isArray(productsPayload?.products) ? productsPayload.products : [];
  if (products.length === 0) {
    return {
      isShopifyProductsJson: false,
      sampledProducts: 0,
      summary: {
        thinDescriptions: 0,
        missingType: 0,
        missingBarcode: 0,
        missingWeight: 0,
        missingSku: 0,
        averageAttributeScore: 0,
      },
      items: [],
      csv: '',
    };
  }

  let thinDescriptions = 0;
  let missingType = 0;
  let missingBarcode = 0;
  let missingWeight = 0;
  let missingSku = 0;

  const items = products.slice(0, 25).map((p) => {
    const cleanBody = stripHtml(p.body_html || '');
    const variants = Array.isArray(p.variants) ? p.variants : [];
    const tags = Array.isArray(p.tags)
      ? p.tags
      : String(p.tags || '').split(',').map((t) => t.trim()).filter(Boolean);

    const searchHaystack = `${p.title || ''} ${cleanBody} ${tags.join(' ')}`.toLowerCase();
    const detectedMaterials = MATERIAL_KEYWORDS.filter((kw) => searchHaystack.includes(kw));
    const detectedUseCases = USE_CASE_KEYWORDS.filter((kw) => searchHaystack.includes(kw));

    const noBarcodeCount = variants.filter((v) => !String(v.barcode || '').trim()).length;
    const noWeightCount = variants.filter((v) => !Number(v.grams) || Number(v.grams) <= 0).length;
    const noSkuCount = variants.filter((v) => !String(v.sku || '').trim()).length;

    const missingFields = [];
    if (cleanBody.length < 140) {
      thinDescriptions += 1;
      missingFields.push('rich_product_specs');
    }
    if (!String(p.product_type || '').trim()) {
      missingType += 1;
      missingFields.push('product_type');
    }
    if (variants.length > 0 && noBarcodeCount === variants.length) {
      missingBarcode += 1;
      missingFields.push('gtin_barcode');
    }
    if (variants.length > 0 && noWeightCount === variants.length) {
      missingWeight += 1;
      missingFields.push('shipping_weight_grams');
    }
    if (variants.length > 0 && noSkuCount === variants.length) {
      missingSku += 1;
      missingFields.push('variant_sku');
    }
    if (detectedMaterials.length === 0) missingFields.push('material_metafield');
    if (detectedUseCases.length === 0) missingFields.push('use_case_metafield');

    const totalChecks = 7;
    const completenessPct = Math.round(((totalChecks - missingFields.length) / totalChecks) * 100);

    return {
      handle: p.handle,
      title: p.title,
      vendor: p.vendor || storeDomain,
      productType: p.product_type || '',
      variantCount: variants.length,
      price: variants[0]?.price || null,
      descriptionChars: cleanBody.length,
      detectedMaterials,
      detectedUseCases,
      missingBarcodeVariants: noBarcodeCount,
      missingWeightVariants: noWeightCount,
      missingFields,
      completenessPct,
      productUrl: `https://${storeDomain}/products/${p.handle}`,
      suggestedAgenticSummary: cleanBody.slice(0, 260),
    };
  });

  const avgScore = Math.round(items.reduce((acc, x) => acc + x.completenessPct, 0) / items.length);
  const csv = buildShopifyMetafieldCsv(items);

  return {
    isShopifyProductsJson: true,
    sampledProducts: items.length,
    summary: {
      thinDescriptions,
      missingType,
      missingBarcode,
      missingWeight,
      missingSku,
      averageAttributeScore: avgScore,
    },
    items,
    csv,
  };
}

function csvCell(val) {
  const s = String(val ?? '');
  return `"${s.replaceAll('"', '""')}"`;
}

/**
 * Generate RFC-4180 compliant Shopify Metafield bulk import CSV for immediate merchant remediation.
 */
export function buildShopifyMetafieldCsv(items) {
  const header = [
    'Handle',
    'Title',
    'Vendor',
    'Type',
    'Missing_Fields',
    'Metafield: custom.material [single_line_text_field]',
    'Metafield: custom.use_case [single_line_text_field]',
    'Metafield: agentic.summary [multi_line_text_field]',
    'Review_Action',
  ];
  const rows = [header.map(csvCell).join(',')];
  for (const item of items) {
    rows.push(
      [
        item.handle,
        item.title,
        item.vendor,
        item.productType || 'FILL_CATEGORY',
        item.missingFields.join('; '),
        item.detectedMaterials.join(', ') || 'ADD_EXACT_MATERIAL',
        item.detectedUseCases.join(', ') || 'ADD_TARGET_USE_CASE',
        item.suggestedAgenticSummary || 'ADD_STRUCTURED_SPECS',
        item.missingBarcodeVariants > 0 ? 'Add GTIN/UPC barcodes + shipping grams in Shopify Admin' : 'Verify & sync',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return rows.join('\n');
}

/**
 * Build a production Shopify Liquid Schema.org JSON-LD patch snippet covering Product, Offer, Shipping & Return Policy.
 */
export function buildLiquidSchemaPatch() {
  return `{% comment %}
  CartSpec Agentic Commerce Schema.org JSON-LD Patch (v0.1.7)
  - Branches on zero-decimal Shopify Markets currencies (JPY, KRW, VND, etc.)
  - Validates numeric 8/12/13/14-digit GTIN barcodes before emitting "gtin"
  - Emits multi-variant ProductGroup/hasVariant offers (with per-variant availability)
  Note: If your theme already outputs {{ product | structured_data }}, extend or replace it to avoid duplicate Product blocks.
{% endcomment %}
{%- assign zero_decimal_currencies = 'JPY,KRW,VND,CLP,ISK,TWD,HUF,UGX,RWF,PYG' | split: ',' -%}
{%- assign currency_code = cart.currency.iso_code | default: shop.currency -%}
<script type="application/ld+json">
{%- if product.variants.size > 1 -%}
{
  "@context": "https://schema.org",
  "@type": "ProductGroup",
  "productGroupID": {{ product.id | json }},
  "name": {{ product.title | json }},
  "description": {{ product.description | strip_html | strip_newlines | truncate: 500 | json }},
  "url": {{ shop.url | append: product.url | json }},
  "brand": { "@type": "Brand", "name": {{ product.vendor | json }} },
  {% if product.metafields.custom.material != blank %}
  "material": {{ product.metafields.custom.material.value | json }},
  {% endif %}
  "hasVariant": [
    {%- for variant in product.variants -%}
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
    {
      "@type": "Product",
      "name": {{ product.title | append: ' - ' | append: variant.title | json }},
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
          "merchantReturnDays": 30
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
            "handlingTime": {
              "@type": "QuantitativeValue",
              "minValue": 0,
              "maxValue": 1,
              "unitCode": "DAY"
            },
            "transitTime": {
              "@type": "QuantitativeValue",
              "minValue": 2,
              "maxValue": 5,
              "unitCode": "DAY"
            }
          }
        }
      }
    }{% unless forloop.last %},{% endunless %}
    {%- endfor -%}
  ]
}
{%- else -%}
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
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": {{ product.title | json }},
  "description": {{ product.description | strip_html | strip_newlines | truncate: 500 | json }},
  "sku": {{ variant.sku | json }},
  {% if clean_barcode != blank and barcode_non_digits == blank and is_valid_gtin_len %}
  "gtin": {{ clean_barcode | json }},
  {% endif %}
  "brand": { "@type": "Brand", "name": {{ product.vendor | json }} },
  {% if product.metafields.custom.material != blank %}
  "material": {{ product.metafields.custom.material.value | json }},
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
      "merchantReturnDays": 30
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
        "handlingTime": {
          "@type": "QuantitativeValue",
          "minValue": 0,
          "maxValue": 1,
          "unitCode": "DAY"
        },
        "transitTime": {
          "@type": "QuantitativeValue",
          "minValue": 2,
          "maxValue": 5,
          "unitCode": "DAY"
        }
      }
    }
  }
}
{%- endif -%}
</script>`;
}

/**
 * Cross-check rendered HTML JSON-LD Offer availability & prices against live Shopify /products.json variants.
 */
export function inspectVariantParity(productPages, products) {
  let checkedProducts = 0;
  let soldOutInStockMismatches = 0;
  let priceMismatches = 0;
  let duplicateProductSchemaPages = 0;
  const notes = [];

  for (const page of Array.isArray(productPages) ? productPages : []) {
    if (!page?.ok || !page?.text || !page?.url) continue;
    let handle = '';
    try {
      const parts = new URL(page.url).pathname.split('/products/');
      handle = (parts[1] || '').split('/')[0] || '';
    } catch {
      handle = '';
    }
    const product = (Array.isArray(products) ? products : []).find((p) => p?.handle && p.handle === handle) || null;
    if (!product || !Array.isArray(product.variants) || product.variants.length === 0) continue;

    const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    const nodes = [];
    let productScriptBlocks = 0;
    let match;
    while ((match = regex.exec(page.text)) !== null) {
      const rawJson = match[1].trim();
      if (!rawJson) continue;
      try {
        const blockNodes = [];
        flattenJsonLdNodes(JSON.parse(rawJson), blockNodes);
        if (
          blockNodes.some((n) => {
            const types = normalizeTypes(n);
            return types.includes('Product') || types.includes('ProductGroup');
          })
        ) {
          productScriptBlocks += 1;
        }
        nodes.push(...blockNodes);
      } catch {
        // skip invalid JSON-LD block
      }
    }

    const label = product.title || handle;
    if (productScriptBlocks > 1) {
      duplicateProductSchemaPages += 1;
      notes.push(
        `${label}: ${productScriptBlocks} competing Product JSON-LD script blocks on one page (theme + SEO/review app conflict causing Google Merchant Center warnings)`,
      );
    }

    const offerNodes = [];
    for (const node of nodes) {
      const types = normalizeTypes(node);
      if (types.includes('Product') || types.includes('ProductGroup')) {
        const rawOffers = Array.isArray(node.offers) ? node.offers : [node.offers].filter(Boolean);
        for (const o of rawOffers) {
          if (o && typeof o === 'object') offerNodes.push(o);
        }
      } else if (types.includes('Offer') || types.includes('AggregateOffer')) {
        offerNodes.push(node);
      }
    }
    if (offerNodes.length === 0) continue;

    checkedProducts += 1;

    const hasAvailabilityField = product.variants.some((v) => typeof v.available === 'boolean');
    const allSoldOut = hasAvailabilityField && product.variants.every((v) => v.available === false);
    const availabilities = offerNodes.map((o) => String(o.availability || '').toLowerCase()).filter(Boolean);
    if (
      allSoldOut &&
      availabilities.some((a) => a.includes('instock')) &&
      !availabilities.some((a) => a.includes('outofstock'))
    ) {
      soldOutInStockMismatches += 1;
      notes.push(`${label}: all /products.json variants are sold out while JSON-LD Offer declares InStock`);
    }

    const variantPrices = product.variants
      .map((v) => Number(String(v.price ?? '').replace(/[^0-9.]/g, '')))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (variantPrices.length > 0) {
      const offerPrices = offerNodes
        .flatMap((o) => [o.price, o.lowPrice])
        .map((val) => Number(String(val ?? '').replace(/[^0-9.]/g, '')))
        .filter((n) => Number.isFinite(n) && n > 0);
      const mismatchedPrice = offerPrices.find((op) => variantPrices.every((vp) => Math.abs(op - vp) > 0.05));
      if (mismatchedPrice !== undefined) {
        priceMismatches += 1;
        notes.push(
          `${label}: rendered JSON-LD Offer price (${mismatchedPrice}) differs from /products.json variant prices (${variantPrices.slice(0, 3).join(', ')})`,
        );
      }
    }
  }

  return { checkedProducts, soldOutInStockMismatches, priceMismatches, duplicateProductSchemaPages, notes };
}

/**
 * Classify audit evidence into 4 explicit agent states (Tim Urista / agent reconciliation model):
 *   1. verifiedFacts: machine-readable data verified consistent with checkout/catalog truth
 *   2. contradictions: machine-readable schema disagrees with live /products.json state (reconcile!)
 *   3. humanPolicyFallbacks: structured JSON-LD policy absent, human-readable policy exists (fallback/unknown)
 *   4. missingFields: neither structured markup nor human fallback exists
 */
export function classifyEvidenceTaxonomy({ jsonLd, htmlSignals, parity, catalog }) {
  const verifiedFacts = [];
  const contradictions = [];
  const humanPolicyFallbacks = [];
  const missingFields = [];

  const safeParity = parity || { checkedProducts: 0, soldOutInStockMismatches: 0, priceMismatches: 0, duplicateProductSchemaPages: 0, notes: [] };
  const safeHtml = htmlSignals || {};

  if (jsonLd?.productCount > 0) {
    if (safeParity.checkedProducts > 0 && safeParity.soldOutInStockMismatches === 0 && safeParity.priceMismatches === 0) {
      verifiedFacts.push(`Offer price & availability match live /products.json (${safeParity.checkedProducts} PDP(s) verified)`);
    } else if (jsonLd.hasOfferPrice && safeParity.priceMismatches === 0) {
      verifiedFacts.push('Product & Offer price present in JSON-LD');
    }
  } else {
    missingFields.push('Product / Offer JSON-LD schema');
  }

  if (safeParity.soldOutInStockMismatches > 0) {
    contradictions.push(
      `Sold-out InStock mismatch (${safeParity.soldOutInStockMismatches}): JSON-LD declares InStock while /products.json variants are sold out`,
    );
  }
  if (safeParity.priceMismatches > 0) {
    contradictions.push(
      `Offer price drift (${safeParity.priceMismatches}): JSON-LD price disagrees with live /products.json variant price`,
    );
  }
  if (safeParity.duplicateProductSchemaPages > 0) {
    contradictions.push(
      `Duplicate Product JSON-LD blocks (${safeParity.duplicateProductSchemaPages} page(s)): multiple competing Product script tags collide on the same product page`,
    );
  }

  if (jsonLd?.hasReturnPolicy) {
    verifiedFacts.push('MerchantReturnPolicy JSON-LD present');
  } else if (safeHtml.hasPolicyLinks) {
    humanPolicyFallbacks.push('Return policy HTML link present, but MerchantReturnPolicy JSON-LD is absent (explicit unknown until parsed)');
  } else {
    missingFields.push('MerchantReturnPolicy (no JSON-LD or HTML policy link detected)');
  }

  if (jsonLd?.hasShippingDetails) {
    verifiedFacts.push('OfferShippingDetails JSON-LD present');
  } else if (safeHtml.hasPolicyLinks) {
    humanPolicyFallbacks.push('Shipping/policy HTML reference present, but OfferShippingDetails JSON-LD is absent (fallback required)');
  } else {
    missingFields.push('OfferShippingDetails (no JSON-LD or HTML shipping reference detected)');
  }

  if (jsonLd?.hasGtinOrSku) {
    verifiedFacts.push('Product SKU / GTIN identifier present in JSON-LD');
  } else if (catalog?.isShopifyProductsJson && catalog?.summary?.missingBarcode > 0) {
    missingFields.push(`GTIN / UPC barcodes missing on ${catalog.summary.missingBarcode} sampled SKU(s)`);
  } else {
    missingFields.push('Product SKU / GTIN identifier');
  }

  return {
    verifiedFacts,
    contradictions,
    humanPolicyFallbacks,
    missingFields,
    summary: {
      verifiedCount: verifiedFacts.length,
      contradictionCount: contradictions.length,
      fallbackCount: humanPolicyFallbacks.length,
      missingCount: missingFields.length,
    },
  };
}

/**
 * Compute weighted 0-100 Agentic Storefront Readiness score with concrete layer diagnostics.
 */
export function computeAgenticScore({ robots, jsonLd, catalog, discovery, htmlSignals, parity }) {
  // 1. AI Shopping Bot Access (20 pts)
  const coreBots = robots.bots.filter((b) =>
    ['OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Google-Extended'].includes(b.agent),
  );
  const coreAllowed = coreBots.filter((b) => b.status === 'allowed').length;
  const botPoints = Math.round((coreAllowed / Math.max(1, coreBots.length)) * 20);

  // 2. Schema.org Product + Offer + GTIN Depth (25 pts)
  let schemaPoints = 0;
  if (jsonLd.organizationCount > 0) schemaPoints += 5;
  if (jsonLd.productCount > 0) schemaPoints += 8;
  if (jsonLd.hasOfferPrice) schemaPoints += 5;
  if (jsonLd.hasGtinOrSku) schemaPoints += 4;
  if (jsonLd.hasAggregateRating) schemaPoints += 3;

  // 3. Return & Shipping Machine Readability (15 pts)
  let policyPoints = 0;
  if (jsonLd.hasReturnPolicy) policyPoints += 6;
  if (jsonLd.hasShippingDetails) policyPoints += 5;
  if (htmlSignals.hasPolicyLinks) policyPoints += 4;

  // 4. Structured Catalog Metafields & Attributes (25 pts)
  let catalogPoints = 0;
  if (catalog.isShopifyProductsJson && catalog.sampledProducts > 0) {
    catalogPoints = Math.round((catalog.summary.averageAttributeScore / 100) * 25);
  } else if (jsonLd.productCount > 0) {
    catalogPoints = 12;
  }

  // 5. Agent Discovery Protocols (10 pts)
  let discoveryPoints = 0;
  if (discovery.sitemapPresent) discoveryPoints += 4;
  if (discovery.llmsTxtPresent) discoveryPoints += 3;
  if (discovery.ucpPresent || discovery.mcpPresent) discoveryPoints += 3;

  // 6. Base Storefront Semantics (5 pts)
  let storefrontPoints = 0;
  if (htmlSignals.hasCanonical) storefrontPoints += 3;
  if (htmlSignals.hasMetaDescription) storefrontPoints += 2;

  const contradictionPenalty = Math.min(
    15,
    (parity?.soldOutInStockMismatches > 0 ? 8 : 0) + (parity?.priceMismatches > 0 ? 7 : 0),
  );

  const rawScore = botPoints + schemaPoints + policyPoints + catalogPoints + discoveryPoints + storefrontPoints;
  const totalScore = Math.max(0, Math.min(100, rawScore - contradictionPenalty));

  const grade =
    totalScore >= 85 ? 'A' : totalScore >= 70 ? 'B' : totalScore >= 55 ? 'C' : totalScore >= 40 ? 'D' : 'F';

  return {
    totalScore,
    grade,
    contradictionPenalty,
    breakdown: [
      { key: 'bots', label: 'AI Shopping Bot Access (robots.txt)', score: botPoints, max: 20 },
      { key: 'schema', label: 'Product & Offer Schema (JSON-LD + GTIN)', score: schemaPoints, max: 25 },
      { key: 'policies', label: 'Machine-Readable Return & Shipping Policy', score: policyPoints, max: 15 },
      { key: 'catalog', label: 'SKU Attribute & Metafield Completeness', score: catalogPoints, max: 25 },
      { key: 'discovery', label: 'Discovery Endpoints (sitemap / llms.txt / UCP)', score: discoveryPoints, max: 10 },
      { key: 'semantics', label: 'Canonical & Storefront Grounding', score: storefrontPoints, max: 5 },
    ],
  };
}
