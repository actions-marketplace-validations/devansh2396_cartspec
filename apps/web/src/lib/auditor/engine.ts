import dns from 'node:dns/promises';
import net from 'node:net';
import type {
  BotAccessStatus,
  CatalogAudit,
  CatalogItemAudit,
  EvidenceTaxonomy,
  JsonLdSummary,
  PrioritizedFix,
  RobotsSummary,
  ScoreBreakdownItem,
  StoreAuditReport,
} from './types';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  '169.254.169.254',
]);

const AI_SHOPPING_BOTS = [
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

export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = String(ipRaw || '').trim().toLowerCase();
  const ver = net.isIP(ip);
  if (ver === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (ver === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) return true;
    if (ip.startsWith('::ffff:')) return isPrivateOrReservedIp(ip.slice(7));
    return false;
  }
  return true;
}

export function normalizeStoreUrl(rawInput: string): URL {
  let candidate = String(rawInput || '').trim();
  if (!candidate) throw new Error('Please enter a storefront domain (for example, allbirds.com).');
  if (!/^https?:\/\//i.test(candidate)) {
    candidate = `https://${candidate}`;
  }
  const parsed = new URL(candidate);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only http and https storefront URLs are supported.');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost') ||
    !hostname.includes('.') ||
    net.isIP(hostname) !== 0
  ) {
    throw new Error(`Blocked non-public or IP-literal target host "${hostname}".`);
  }
  return new URL(`https://${hostname}${parsed.port ? `:${parsed.port}` : ''}`);
}

async function assertPublicHostname(hostname: string): Promise<void> {
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!records || records.length === 0) {
    throw new Error(`Could not resolve DNS for "${hostname}".`);
  }
  for (const rec of records) {
    if (isPrivateOrReservedIp(rec.address)) {
      throw new Error(`Resolved address "${rec.address}" for "${hostname}" is not publicly routable.`);
    }
  }
}

async function safeFetchText(
  targetUrl: string,
  { timeoutMs = 7500, maxBytes = 1024 * 1024, accept = '*/*' } = {},
): Promise<{ ok: boolean; status: number; url: string; text: string; error?: string }> {
  let current = new URL(targetUrl);
  for (let hop = 0; hop <= 4; hop += 1) {
    const cleanOrigin = normalizeStoreUrl(current.toString());
    await assertPublicHostname(cleanOrigin.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      res = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'CartSpec-AgenticAuditor/0.1 (+https://cartspec.vespori.com)',
          Accept: accept,
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return { ok: false, status: res.status, url: current.toString(), text: '' };
      current = new URL(location, current);
      continue;
    }

    const reader = res.body?.getReader();
    if (!reader) {
      const text = await res.text();
      return { ok: res.ok, status: res.status, url: current.toString(), text: text.slice(0, maxBytes) };
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        const remaining = value.subarray(0, Math.max(0, value.byteLength - (total - maxBytes)));
        if (remaining.byteLength > 0) chunks.push(remaining);
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
    const text = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
    return { ok: res.ok, status: res.status, url: current.toString(), text };
  }
  throw new Error('Too many redirects while inspecting storefront URL.');
}

function stripHtml(html: string): string {
  return String(html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseRobotsTxt(raw: string): RobotsSummary {
  const lines = String(raw || '').split(/\r?\n/);
  const groups: Array<{ agents: string[]; rules: Array<{ type: string; path: string }> }> = [];
  let current: { agents: string[]; rules: Array<{ type: string; path: string }> } | null = null;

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

  const bots: BotAccessStatus[] = AI_SHOPPING_BOTS.map((b) => {
    const target = b.agent.toLowerCase();
    const specificGroups = groups.filter((g) => g.agents.includes(target));
    const activeGroups = specificGroups.length > 0 ? specificGroups : groups.filter((g) => g.agents.includes('*'));

    if (activeGroups.length === 0) {
      return { ...b, status: 'allowed', rule: 'no matching restriction', matchedScope: 'default' };
    }
    const matchedRules = activeGroups.flatMap((g) => g.rules);
    const rootDisallow = matchedRules.some((r) => r.type === 'disallow' && r.path === '/');
    const rootAllow = matchedRules.some((r) => r.type === 'allow' && r.path === '/');
    const productsDisallow = matchedRules.some(
      (r) => r.type === 'disallow' && (r.path === '/products' || r.path === '/products/' || r.path === '/products*'),
    );
    const scope = specificGroups.length > 0 ? b.agent : '*';
    if (rootDisallow && !rootAllow) {
      return { ...b, status: 'blocked', rule: 'Disallow: /', matchedScope: scope };
    }
    if (productsDisallow) {
      return { ...b, status: 'restricted', rule: 'Disallow: /products', matchedScope: scope };
    }
    return {
      ...b,
      status: 'allowed',
      rule: specificGroups.length > 0 ? 'explicitly permitted' : 'inherits * allow',
      matchedScope: scope,
    };
  });

  return {
    present: String(raw || '').trim().length > 0,
    allowedCount: bots.filter((b) => b.status === 'allowed').length,
    restrictedCount: bots.filter((b) => b.status === 'restricted').length,
    blockedCount: bots.filter((b) => b.status === 'blocked').length,
    bots,
  };
}

function flattenJsonLdNodes(input: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (!input) return out;
  if (Array.isArray(input)) {
    for (const item of input) flattenJsonLdNodes(item, out);
    return out;
  }
  if (typeof input === 'object') {
    const obj = input as Record<string, unknown>;
    out.push(obj);
    if (Array.isArray(obj['@graph'])) flattenJsonLdNodes(obj['@graph'], out);
  }
  return out;
}

function normalizeTypes(node: Record<string, unknown>): string[] {
  const raw = node['@type'];
  if (!raw) return [];
  return (Array.isArray(raw) ? raw : [raw]).map((t) => String(t).split('/').pop() || '');
}

function extractJsonLdSummary(html: string): JsonLdSummary {
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  const nodes: Record<string, unknown>[] = [];
  let parseErrors = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(String(html || ''))) !== null) {
    const rawJson = match[1].trim();
    if (!rawJson) continue;
    try {
      flattenJsonLdNodes(JSON.parse(rawJson), nodes);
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

  return {
    totalBlocks: nodes.length,
    parseErrors,
    productCount: productNodes.length,
    organizationCount: orgNodes.length,
    hasOfferPrice: productNodes.some((p) => {
      const offers = Array.isArray(p.offers) ? p.offers : [p.offers].filter(Boolean);
      return offers.some((o) => {
        const obj = o as Record<string, unknown>;
        return obj && (obj.price !== undefined || obj.lowPrice !== undefined);
      });
    }),
    hasGtinOrSku: productNodes.some((p) => Boolean(p.gtin || p.gtin13 || p.gtin12 || p.gtin8 || p.mpn || p.sku)),
    hasReturnPolicy: nodes.some(
      (n) => normalizeTypes(n).includes('MerchantReturnPolicy') || JSON.stringify(n).includes('hasMerchantReturnPolicy'),
    ),
    hasShippingDetails: nodes.some(
      (n) => normalizeTypes(n).includes('OfferShippingDetails') || JSON.stringify(n).includes('shippingDetails'),
    ),
    hasAggregateRating:
      productNodes.some((p) => Boolean(p.aggregateRating)) ||
      nodes.some((n) => normalizeTypes(n).includes('AggregateRating')),
  };
}

function csvCell(val: unknown): string {
  return `"${String(val ?? '').replaceAll('"', '""')}"`;
}

function buildShopifyMetafieldCsv(items: CatalogItemAudit[]): string {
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

interface RawShopifyProduct {
  handle?: string;
  title?: string;
  vendor?: string;
  product_type?: string;
  body_html?: string;
  tags?: string[] | string;
  variants?: Array<{ sku?: string; barcode?: string; grams?: number; price?: string; available?: boolean }>;
}

function analyzeShopifyCatalog(productsPayload: { products?: RawShopifyProduct[] } | null, storeDomain: string): CatalogAudit {
  const products = Array.isArray(productsPayload?.products) ? productsPayload.products : [];
  if (products.length === 0) {
    return {
      isShopifyProductsJson: false,
      sampledProducts: 0,
      summary: { thinDescriptions: 0, missingType: 0, missingBarcode: 0, missingWeight: 0, missingSku: 0, averageAttributeScore: 0 },
      items: [],
      csv: '',
    };
  }

  let thinDescriptions = 0;
  let missingType = 0;
  let missingBarcode = 0;
  let missingWeight = 0;
  let missingSku = 0;

  const items: CatalogItemAudit[] = products.slice(0, 25).map((p) => {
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

    const missingFields: string[] = [];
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
    return {
      handle: p.handle || '',
      title: p.title || 'Untitled SKU',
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
      completenessPct: Math.round(((totalChecks - missingFields.length) / totalChecks) * 100),
      productUrl: `https://${storeDomain}/products/${p.handle || ''}`,
      suggestedAgenticSummary: cleanBody.slice(0, 260),
    };
  });

  const avgScore = Math.round(items.reduce((acc, x) => acc + x.completenessPct, 0) / items.length);
  return {
    isShopifyProductsJson: true,
    sampledProducts: items.length,
    summary: { thinDescriptions, missingType, missingBarcode, missingWeight, missingSku, averageAttributeScore: avgScore },
    items,
    csv: buildShopifyMetafieldCsv(items),
  };
}

function buildLiquidSchemaPatch(): string {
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

function buildGenericJsonLdPatch(domain: string, origin: string): string {
  return `<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Product",
  "name": "Example Product Title",
  "sku": "SKU-001",
  "gtin13": "0000000000000",
  "brand": {
    "@type": "Brand",
    "name": "${domain}"
  },
  "offers": {
    "@type": "Offer",
    "url": "${origin}/products/example-product",
    "priceCurrency": "USD",
    "price": "49.00",
    "availability": "https://schema.org/InStock",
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
        "currency": "USD"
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
</script>`;
}

function inspectVariantParity(
  productPages: Array<{ ok: boolean; url: string; text: string }>,
  products: RawShopifyProduct[],
): NonNullable<StoreAuditReport['parity']> {
  let checkedProducts = 0;
  let soldOutInStockMismatches = 0;
  let priceMismatches = 0;
  let duplicateProductSchemaPages = 0;
  const notes: string[] = [];

  for (const page of productPages) {
    if (!page.ok || !page.text || !page.url) continue;
    let handle = '';
    try {
      const parts = new URL(page.url).pathname.split('/products/');
      handle = (parts[1] || '').split('/')[0] || '';
    } catch {
      handle = '';
    }
    const product = products.find((p) => p.handle && p.handle === handle) || null;
    if (!product || !Array.isArray(product.variants) || product.variants.length === 0) continue;

    const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
    const nodes: Record<string, unknown>[] = [];
    let productScriptBlocks = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(page.text)) !== null) {
      const rawJson = match[1].trim();
      if (!rawJson) continue;
      try {
        const blockNodes: Record<string, unknown>[] = [];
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

    const offerNodes: Record<string, unknown>[] = [];
    for (const node of nodes) {
      const types = normalizeTypes(node);
      if (types.includes('Product') || types.includes('ProductGroup')) {
        const rawOffers = Array.isArray(node.offers) ? node.offers : [node.offers].filter(Boolean);
        for (const o of rawOffers) {
          if (o && typeof o === 'object') offerNodes.push(o as Record<string, unknown>);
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
    if (allSoldOut && availabilities.some((a) => a.includes('instock')) && !availabilities.some((a) => a.includes('outofstock'))) {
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

export async function auditStorefront(rawStoreUrl: string): Promise<StoreAuditReport> {
  const originUrl = normalizeStoreUrl(rawStoreUrl);
  const origin = originUrl.origin;
  const domain = originUrl.hostname;
  const startedAt = Date.now();

  const [homeRes, robotsRes, productsRes, sitemapRes, llmsRes, ucpRes, mcpRes] = await Promise.all([
    safeFetchText(origin, { accept: 'text/html' }).catch((e) => ({
      ok: false,
      status: 0,
      url: origin,
      text: '',
      error: e instanceof Error ? e.message : String(e),
    })),
    safeFetchText(`${origin}/robots.txt`, { accept: 'text/plain' }).catch(() => ({ ok: false, status: 0, url: '', text: '' })),
    safeFetchText(`${origin}/products.json?limit=25`, { accept: 'application/json' }).catch(() => ({ ok: false, status: 0, url: '', text: '' })),
    safeFetchText(`${origin}/sitemap.xml`, { accept: 'application/xml,text/xml' }).catch(() => ({ ok: false, status: 0, url: '', text: '' })),
    safeFetchText(`${origin}/llms.txt`, { accept: 'text/plain' }).catch(() => ({ ok: false, status: 0, url: '', text: '' })),
    safeFetchText(`${origin}/.well-known/ucp`, { accept: 'application/json' }).catch(() => ({ ok: false, status: 0, url: '', text: '' })),
    safeFetchText(`${origin}/.well-known/mcp.json`, { accept: 'application/json' }).catch(() => ({ ok: false, status: 0, url: '', text: '' })),
  ]);

  if (!homeRes.ok && homeRes.status === 0) {
    throw new Error(`Unable to reach "${origin}": ${homeRes.error || 'network timeout or TLS failure'}`);
  }

  let parsedProductsJson: { products?: RawShopifyProduct[] } | null = null;
  if (productsRes.ok && productsRes.text) {
    try {
      parsedProductsJson = JSON.parse(productsRes.text) as { products?: RawShopifyProduct[] };
    } catch {
      parsedProductsJson = null;
    }
  }

  const productUrls: string[] = [];
  for (const p of (parsedProductsJson?.products || []).slice(0, 2)) {
    if (p?.handle) productUrls.push(`${origin}/products/${p.handle}`);
  }
  if (productUrls.length < 2) {
    const linkMatches = [...String(homeRes.text || '').matchAll(/href=["']([^"']*\/products\/[^"'?#]+)["']/gi)];
    for (const m of linkMatches) {
      try {
        const resolved = new URL(m[1], origin).toString();
        if (!productUrls.includes(resolved)) productUrls.push(resolved);
        if (productUrls.length >= 2) break;
      } catch {
        // ignore invalid href
      }
    }
  }

  const productPages = await Promise.all(
    productUrls.slice(0, 2).map((u) =>
      safeFetchText(u, { accept: 'text/html' }).catch(() => ({ ok: false, status: 0, url: u, text: '' })),
    ),
  );

  const robots = parseRobotsTxt(robotsRes.ok ? robotsRes.text : '');
  const jsonLd = extractJsonLdSummary([homeRes.text, ...productPages.map((p) => p.text)].join('\n'));
  const catalog = analyzeShopifyCatalog(parsedProductsJson, domain);
  const parity = inspectVariantParity(productPages, parsedProductsJson?.products || []);
  const lowerHome = String(homeRes.text || '').toLowerCase();
  const wafBlocked =
    [403, 429, 503].includes(homeRes.status) ||
    (!homeRes.ok &&
      /just a moment|attention required|access denied|enable javascript and cookies|captcha/i.test(lowerHome));
  const wafNote = wafBlocked
    ? `HTTP ${homeRes.status || 403} bot/WAF challenge blocked automated HTML inspection. AI shopping crawlers (OAI-SearchBot, PerplexityBot) also hit this gate unless allowlisted.`
    : undefined;
  const isShopify = catalog.isShopifyProductsJson || lowerHome.includes('cdn.shopify.com') || lowerHome.includes('shopify.theme');

  const htmlSignals = {
    isShopify,
    hasCanonical: /<link[^>]*rel=["']canonical["']/i.test(homeRes.text || ''),
    hasMetaDescription: /<meta[^>]*name=["']description["']/i.test(homeRes.text || ''),
    hasPolicyLinks: /return|refund|shipping/i.test(lowerHome),
    sampleProductUrlsAudited: productUrls.slice(0, 2),
  };

  const discovery = {
    sitemapPresent: sitemapRes.ok && sitemapRes.text.includes('<'),
    llmsTxtPresent: llmsRes.ok && llmsRes.text.trim().length > 10,
    ucpPresent: ucpRes.ok && ucpRes.text.trim().startsWith('{'),
    mcpPresent: mcpRes.ok && mcpRes.text.trim().startsWith('{'),
  };

  const coreBots = robots.bots.filter((b) =>
    ['OAI-SearchBot', 'ChatGPT-User', 'PerplexityBot', 'Google-Extended'].includes(b.agent),
  );
  const botPoints = Math.round((coreBots.filter((b) => b.status === 'allowed').length / Math.max(1, coreBots.length)) * 20);
  const schemaPoints =
    (jsonLd.organizationCount > 0 ? 5 : 0) +
    (jsonLd.productCount > 0 ? 8 : 0) +
    (jsonLd.hasOfferPrice ? 5 : 0) +
    (jsonLd.hasGtinOrSku ? 4 : 0) +
    (jsonLd.hasAggregateRating ? 3 : 0);
  const policyPoints =
    (jsonLd.hasReturnPolicy ? 6 : 0) + (jsonLd.hasShippingDetails ? 5 : 0) + (htmlSignals.hasPolicyLinks ? 4 : 0);
  const catalogPoints =
    catalog.isShopifyProductsJson && catalog.sampledProducts > 0
      ? Math.round((catalog.summary.averageAttributeScore / 100) * 25)
      : jsonLd.productCount > 0
        ? 12
        : 0;
  const discoveryPoints =
    (discovery.sitemapPresent ? 4 : 0) + (discovery.llmsTxtPresent ? 3 : 0) + (discovery.ucpPresent || discovery.mcpPresent ? 3 : 0);
  const storefrontPoints = (htmlSignals.hasCanonical ? 3 : 0) + (htmlSignals.hasMetaDescription ? 2 : 0);

  const contradictionPenalty = Math.min(
    15,
    (parity.soldOutInStockMismatches > 0 ? 8 : 0) + (parity.priceMismatches > 0 ? 7 : 0),
  );
  const rawScore = botPoints + schemaPoints + policyPoints + catalogPoints + discoveryPoints + storefrontPoints;
  const score = Math.max(0, Math.min(100, rawScore - contradictionPenalty));
  const grade: StoreAuditReport['grade'] =
    score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : score >= 40 ? 'D' : 'F';

  const verifiedFacts: string[] = [];
  const contradictions: string[] = [];
  const humanPolicyFallbacks: string[] = [];
  const missingFields: string[] = [];

  if (jsonLd.productCount > 0) {
    if (parity.checkedProducts > 0 && parity.soldOutInStockMismatches === 0 && parity.priceMismatches === 0) {
      verifiedFacts.push(`Offer price & availability match live /products.json (${parity.checkedProducts} PDP(s) verified)`);
    } else if (jsonLd.hasOfferPrice && parity.priceMismatches === 0) {
      verifiedFacts.push('Product & Offer price present in JSON-LD');
    }
  } else {
    missingFields.push('Product / Offer JSON-LD schema');
  }
  if (parity.soldOutInStockMismatches > 0) {
    contradictions.push(
      `Sold-out InStock mismatch (${parity.soldOutInStockMismatches}): JSON-LD declares InStock while /products.json variants are sold out`,
    );
  }
  if (parity.priceMismatches > 0) {
    contradictions.push(
      `Offer price drift (${parity.priceMismatches}): JSON-LD price disagrees with live /products.json variant price`,
    );
  }
  if ((parity.duplicateProductSchemaPages ?? 0) > 0) {
    contradictions.push(
      `Duplicate Product JSON-LD blocks (${parity.duplicateProductSchemaPages} page(s)): multiple competing Product script tags collide on the same product page`,
    );
  }
  if (jsonLd.hasReturnPolicy) {
    verifiedFacts.push('MerchantReturnPolicy JSON-LD present');
  } else if (htmlSignals.hasPolicyLinks) {
    humanPolicyFallbacks.push('Return policy HTML link present, but MerchantReturnPolicy JSON-LD is absent (explicit unknown until parsed)');
  } else {
    missingFields.push('MerchantReturnPolicy (no JSON-LD or HTML policy link detected)');
  }
  if (jsonLd.hasShippingDetails) {
    verifiedFacts.push('OfferShippingDetails JSON-LD present');
  } else if (htmlSignals.hasPolicyLinks) {
    humanPolicyFallbacks.push('Shipping/policy HTML reference present, but OfferShippingDetails JSON-LD is absent (fallback required)');
  } else {
    missingFields.push('OfferShippingDetails (no JSON-LD or HTML shipping reference detected)');
  }
  if (jsonLd.hasGtinOrSku) {
    verifiedFacts.push('Product SKU / GTIN identifier present in JSON-LD');
  } else if (catalog.isShopifyProductsJson && catalog.summary.missingBarcode > 0) {
    missingFields.push(`GTIN / UPC barcodes missing on ${catalog.summary.missingBarcode} sampled SKU(s)`);
  } else {
    missingFields.push('Product SKU / GTIN identifier');
  }

  const evidenceTaxonomy: EvidenceTaxonomy = {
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

  const breakdown: ScoreBreakdownItem[] = [
    { key: 'bots', label: 'AI Shopping Bot Access (robots.txt)', score: botPoints, max: 20 },
    { key: 'schema', label: 'Product & Offer Schema (JSON-LD + GTIN)', score: schemaPoints, max: 25 },
    { key: 'policies', label: 'Machine-Readable Return & Shipping Policy', score: policyPoints, max: 15 },
    { key: 'catalog', label: 'SKU Attribute & Metafield Completeness', score: catalogPoints, max: 25 },
    { key: 'discovery', label: 'Discovery Endpoints (sitemap / llms.txt / UCP)', score: discoveryPoints, max: 10 },
    { key: 'semantics', label: 'Canonical & Storefront Grounding', score: storefrontPoints, max: 5 },
  ];

  const prioritizedFixes: PrioritizedFix[] = [];
  if (wafBlocked && wafNote) {
    prioritizedFixes.push({
      severity: 'critical',
      title: `Storefront Blocked Automated Audit (HTTP ${homeRes.status || 403} WAF Challenge)`,
      detail: `${wafNote} Whitelist verified shopping agents or test a public product URL that does not return a Cloudflare/Akamai bot wall.`,
    });
  }
  if (parity.soldOutInStockMismatches > 0 || parity.priceMismatches > 0) {
    prioritizedFixes.push({
      severity: 'critical',
      title: `Fix ${parity.soldOutInStockMismatches + parity.priceMismatches} Variant Price/Availability Mismatch(es) in Product JSON-LD`,
      detail: `Rendered JSON-LD differs from live Shopify /products.json variant states (${parity.notes.slice(0, 2).join('; ')}), risking Google Merchant Center & ChatGPT Shopping disapprovals.`,
    });
  }
  if ((parity.duplicateProductSchemaPages ?? 0) > 0) {
    prioritizedFixes.push({
      severity: 'high',
      title: `Consolidate Duplicate Product JSON-LD Scripts (${parity.duplicateProductSchemaPages} Page(s))`,
      detail:
        'Multiple competing <script type="application/ld+json"> Product blocks exist on the same product page (usually Dawn/theme markup colliding with an SEO or review app). Remove the older app embed or switch CartSpec Theme Embed to policy-only mode so Google Merchant Center sees one authoritative ProductGroup.',
    });
  }
  if (robots.blockedCount > 0) {
    prioritizedFixes.push({
      severity: 'critical',
      title: `Unblock ${robots.blockedCount} AI Shopping Crawler(s) in robots.txt`,
      detail: `Blocked agents (${robots.bots
        .filter((b) => b.status === 'blocked')
        .map((b) => b.agent)
        .join(', ')}) cannot index products for ChatGPT Shopping or AI search recommendations.`,
    });
  }
  if (!jsonLd.hasReturnPolicy || !jsonLd.hasShippingDetails) {
    prioritizedFixes.push({
      severity: 'high',
      title: 'Add MerchantReturnPolicy & OfferShippingDetails JSON-LD',
      detail: htmlSignals.hasPolicyLinks
        ? 'Human-readable policy links exist on your storefront, but machine-readable JSON-LD policy fields are absent (marked as unknown fallback for agents). Paste the generated Liquid JSON-LD patch into your product template.'
        : 'Shopping agents filter strictly on delivery speeds and return windows before citing SKUs. Paste the generated Liquid JSON-LD patch into your product template.',
    });
  }
  if (catalog.isShopifyProductsJson && catalog.summary.missingBarcode > 0) {
    prioritizedFixes.push({
      severity: 'high',
      title: `Fill Missing GTIN/Barcodes on ${catalog.summary.missingBarcode} of ${catalog.sampledProducts} Sampled Products`,
      detail:
        'Missing GTIN/UPC identifiers prevent shopping agents from confidently matching SKUs with cross-store pricing and review feeds.',
    });
  }
  if (catalog.isShopifyProductsJson && (catalog.summary.missingType > 0 || catalog.summary.averageAttributeScore < 75)) {
    prioritizedFixes.push({
      severity: 'medium',
      title: `Enrich Structured Material, Use-Case & Category Fields (Avg ${catalog.summary.averageAttributeScore}% Complete)`,
      detail: 'Download the Shopify Metafield CSV below to backfill missing structured commerce attributes cleanly.',
    });
  }
  if (!discovery.ucpPresent && !discovery.llmsTxtPresent) {
    prioritizedFixes.push({
      severity: 'medium',
      title: 'Publish Agentic Discovery Files (/llms.txt & /.well-known/ucp)',
      detail: 'Provide clean machine-readable catalog summaries, shipping SLAs, and return rules at /llms.txt and UCP endpoints.',
    });
  }

  const patchType: 'shopify_liquid' | 'html_jsonld' = isShopify ? 'shopify_liquid' : 'html_jsonld';

  return {
    domain,
    origin,
    auditedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    platform: isShopify ? 'Shopify' : 'Custom / Non-Shopify',
    score,
    grade,
    breakdown,
    robots,
    jsonLd,
    catalog,
    discovery,
    htmlSignals,
    parity,
    contradictionPenalty,
    evidenceTaxonomy,
    fetchStatus: homeRes.status,
    wafBlocked,
    wafNote,
    patchType,
    prioritizedFixes,
    liquidSchemaPatch: isShopify ? buildLiquidSchemaPatch() : buildGenericJsonLdPatch(domain, origin),
  };
}
