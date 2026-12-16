import {
  analyzeShopifyCatalog,
  buildLiquidSchemaPatch,
  classifyEvidenceTaxonomy,
  computeAgenticScore,
  extractJsonLdSummary,
  inspectVariantParity,
  parseRobotsTxt,
} from './parsers.mjs';
import { normalizeStoreUrl, safeFetchText } from './ssrf.mjs';

function extractSampleProductUrls(homeHtml, productsJson, baseOrigin) {
  const urls = [];
  const products = Array.isArray(productsJson?.products) ? productsJson.products : [];
  for (const p of products.slice(0, 2)) {
    if (p?.handle) urls.push(`${baseOrigin}/products/${p.handle}`);
  }
  if (urls.length < 2) {
    const linkMatches = [...String(homeHtml || '').matchAll(/href=["']([^"']*\/products\/[^"'?#]+)["']/gi)];
    for (const m of linkMatches) {
      try {
        const resolved = new URL(m[1], baseOrigin).toString();
        if (!urls.includes(resolved)) urls.push(resolved);
        if (urls.length >= 2) break;
      } catch {
        // skip invalid url
      }
    }
  }
  return urls.slice(0, 2);
}

/**
 * Audit a live e-commerce storefront for AI shopping agent readiness across 6 protocol layers.
 */
export async function auditStorefront(rawStoreUrl) {
  const originUrl = normalizeStoreUrl(rawStoreUrl);
  const origin = originUrl.origin;
  const domain = originUrl.hostname;
  const startedAt = Date.now();

  const [homeRes, robotsRes, productsRes, sitemapRes, llmsRes, ucpRes, mcpRes] = await Promise.all([
    safeFetchText(origin, { accept: 'text/html' }).catch((e) => ({ ok: false, status: 0, text: '', error: e.message })),
    safeFetchText(`${origin}/robots.txt`, { accept: 'text/plain' }).catch(() => ({ ok: false, status: 0, text: '' })),
    safeFetchText(`${origin}/products.json?limit=25`, { accept: 'application/json' }).catch(() => ({
      ok: false,
      status: 0,
      text: '',
    })),
    safeFetchText(`${origin}/sitemap.xml`, { accept: 'application/xml,text/xml' }).catch(() => ({
      ok: false,
      status: 0,
      text: '',
    })),
    safeFetchText(`${origin}/llms.txt`, { accept: 'text/plain' }).catch(() => ({ ok: false, status: 0, text: '' })),
    safeFetchText(`${origin}/.well-known/ucp`, { accept: 'application/json' }).catch(() => ({
      ok: false,
      status: 0,
      text: '',
    })),
    safeFetchText(`${origin}/.well-known/mcp.json`, { accept: 'application/json' }).catch(() => ({
      ok: false,
      status: 0,
      text: '',
    })),
  ]);

  if (!homeRes.ok && homeRes.status === 0) {
    throw new Error(`Unable to reach "${origin}": ${homeRes.error || 'network timeout or TLS failure'}`);
  }

  let parsedProductsJson = null;
  if (productsRes.ok && productsRes.text) {
    try {
      parsedProductsJson = JSON.parse(productsRes.text);
    } catch {
      parsedProductsJson = null;
    }
  }

  const productUrls = extractSampleProductUrls(homeRes.text, parsedProductsJson, origin);
  const productPages = await Promise.all(
    productUrls.map((u) =>
      safeFetchText(u, { accept: 'text/html' })
        .then((r) => ({ ...r, url: r.url || u }))
        .catch(() => ({ ok: false, status: 0, url: u, text: '' })),
    ),
  );

  const combinedHtmlForJsonLd = [homeRes.text, ...productPages.map((p) => p.text)].join('\n');
  const robots = parseRobotsTxt(robotsRes.ok ? robotsRes.text : '');
  const jsonLd = extractJsonLdSummary(combinedHtmlForJsonLd);
  const catalog = analyzeShopifyCatalog(parsedProductsJson, domain);
  const parity = inspectVariantParity(productPages, parsedProductsJson?.products || []);

  const lowerHome = String(homeRes.text || '').toLowerCase();
  const isShopify =
    catalog.isShopifyProductsJson ||
    lowerHome.includes('cdn.shopify.com') ||
    lowerHome.includes('shopify.theme');

  const htmlSignals = {
    isShopify,
    hasCanonical: /<link[^>]*rel=["']canonical["']/i.test(homeRes.text || ''),
    hasMetaDescription: /<meta[^>]*name=["']description["']/i.test(homeRes.text || ''),
    hasPolicyLinks: /return|refund|shipping/i.test(lowerHome),
    sampleProductUrlsAudited: productUrls,
  };

  const discovery = {
    sitemapPresent: sitemapRes.ok && sitemapRes.text.includes('<'),
    llmsTxtPresent: llmsRes.ok && llmsRes.text.trim().length > 10,
    ucpPresent: ucpRes.ok && ucpRes.text.trim().startsWith('{'),
    mcpPresent: mcpRes.ok && mcpRes.text.trim().startsWith('{'),
  };

  const scoring = computeAgenticScore({ robots, jsonLd, catalog, discovery, htmlSignals, parity });
  const evidenceTaxonomy = classifyEvidenceTaxonomy({ jsonLd, htmlSignals, parity, catalog });

  const prioritizedFixes = [];
  if (parity.soldOutInStockMismatches > 0 || parity.priceMismatches > 0) {
    prioritizedFixes.push({
      severity: 'critical',
      title: `Fix ${parity.soldOutInStockMismatches + parity.priceMismatches} Variant Price/Availability Mismatch(es) in Product JSON-LD`,
      detail: `Rendered JSON-LD differs from live Shopify /products.json variant states (${parity.notes.slice(0, 2).join('; ')}), risking Google Merchant Center & ChatGPT Shopping disapprovals.`,
    });
  }
  if (parity.duplicateProductSchemaPages > 0) {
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
      detail: `AI buyers using ${robots.bots
        .filter((b) => b.status === 'blocked')
        .map((b) => b.agent)
        .join(', ')} are explicitly blocked from indexing your catalog.`,
    });
  }
  if (!jsonLd.hasReturnPolicy || !jsonLd.hasShippingDetails) {
    prioritizedFixes.push({
      severity: 'high',
      title: 'Add MerchantReturnPolicy & OfferShippingDetails JSON-LD',
      detail: htmlSignals.hasPolicyLinks
        ? 'Human-readable policy links exist on your storefront, but machine-readable JSON-LD policy fields are absent (marked as unknown fallback for agents). Paste the generated Liquid JSON-LD patch below.'
        : 'Shopping agents filter strictly on delivery windows and return windows before recommending products. Copy the generated Liquid JSON-LD patch below into your product template.',
    });
  }
  if (catalog.isShopifyProductsJson && catalog.summary.missingBarcode > 0) {
    prioritizedFixes.push({
      severity: 'high',
      title: `Fill Missing GTIN/Barcodes on ${catalog.summary.missingBarcode} of ${catalog.sampledProducts} Sampled Products`,
      detail:
        'Without GTIN/UPC identifiers, agents cannot match your SKU cleanly against cross-store catalog reviews and price checks.',
    });
  }
  if (catalog.isShopifyProductsJson && (catalog.summary.missingType > 0 || catalog.summary.averageAttributeScore < 75)) {
    prioritizedFixes.push({
      severity: 'medium',
      title: `Enrich Structured Material, Use-Case & Category Fields (Avg ${catalog.summary.averageAttributeScore}% Complete)`,
      detail:
        'Download the generated Shopify Metafield Import CSV below to backfill missing category, material, and agentic summary fields cleanly.',
    });
  }
  if (!discovery.ucpPresent && !discovery.llmsTxtPresent) {
    prioritizedFixes.push({
      severity: 'medium',
      title: 'Publish Agentic Discovery Signals (/llms.txt & /.well-known/ucp)',
      detail:
        'Expose structured store policy, best-seller handles, and shipping rules in /llms.txt and UCP endpoints so agents cite exact policies cleanly.',
    });
  }

  return {
    domain,
    origin,
    auditedAt: new Date().toISOString(),
    durationMs: Date.now() - startedAt,
    platform: isShopify ? 'Shopify' : 'Custom / Non-Shopify',
    score: scoring.totalScore,
    grade: scoring.grade,
    breakdown: scoring.breakdown,
    robots,
    jsonLd,
    catalog,
    discovery,
    htmlSignals,
    parity,
    contradictionPenalty: scoring.contradictionPenalty,
    evidenceTaxonomy,
    prioritizedFixes,
    liquidSchemaPatch: buildLiquidSchemaPatch(),
  };
}
