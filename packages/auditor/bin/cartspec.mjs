#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { auditStorefront } from '../src/audit.mjs';
import { startMcpServer } from '../src/mcp.mjs';

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      json: { type: 'boolean', default: false },
      mcp: { type: 'boolean', default: false },
      'min-score': { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  if (values.mcp || positionals[0] === 'mcp') {
    await startMcpServer();
    return;
  }

  if (values.help || positionals.length === 0) {
    console.log('Usage: cartspec audit <store-domain> [--json] [--min-score <0-100>]');
    console.log('       cartspec mcp');
    process.exit(values.help ? 0 : 2);
  }

  const target = positionals[0] === 'audit' ? positionals[1] : positionals[0];
  if (!target) {
    console.error('Error: missing <store-domain>. Example: cartspec audit allbirds.com');
    process.exit(2);
  }

  let minScore = null;
  if (values['min-score'] !== undefined) {
    const parsed = Number(values['min-score']);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100 || values['min-score'].trim() === '') {
      console.error(`Error: invalid --min-score "${values['min-score']}". Expected a number from 0 to 100.`);
      process.exit(2);
    }
    minScore = parsed;
  }

  const report = await auditStorefront(target);
  if (values.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`\nCartSpec Agentic Storefront Audit — ${report.domain} (${report.platform})`);
    console.log(`Score: ${report.score}/100 (Grade ${report.grade}) · ${report.durationMs}ms\n`);
    for (const b of report.breakdown) {
      console.log(`- ${b.label}: ${b.score}/${b.max}`);
    }
    console.log('\nAI Shopping Crawlers:');
    for (const bot of report.robots.bots) {
      console.log(`  • ${bot.agent}: ${bot.status.toUpperCase()} (${bot.rule})`);
    }
    if (report.catalog.isShopifyProductsJson) {
      console.log(
        `\nShopify Catalog Sample (${report.catalog.sampledProducts} SKUs): avg ${report.catalog.summary.averageAttributeScore}% complete · missing barcodes: ${report.catalog.summary.missingBarcode} · missing weight: ${report.catalog.summary.missingWeight}`,
      );
    }
    if (report.parity && (report.parity.soldOutInStockMismatches > 0 || report.parity.priceMismatches > 0)) {
      console.log(
        `\nOffer Parity Mismatches (vs /products.json): ${report.parity.soldOutInStockMismatches} sold-out InStock · ${report.parity.priceMismatches} price drift (-${report.contradictionPenalty || 0} pts)`,
      );
    }
    if (report.evidenceTaxonomy) {
      const s = report.evidenceTaxonomy.summary;
      console.log(
        `\nAgent Evidence Taxonomy: ${s.verifiedCount} verified · ${s.contradictionCount} contradictions · ${s.fallbackCount} human-policy fallbacks · ${s.missingCount} missing`,
      );
    }
    console.log('\nTop Fixes:');
    for (const fix of report.prioritizedFixes) {
      console.log(`  [${fix.severity.toUpperCase()}] ${fix.title}`);
    }
    console.log(`\nFree Liquid JSON-LD patch & Shopify SKU CSV: https://cartspec.vespori.com/?store=${encodeURIComponent(report.domain)}&ref=cli`);
    console.log(`Need GMC / AI shopping parity fixed in 24h? DFY from $49 (https://cartspec.vespori.com/?store=${encodeURIComponent(report.domain)}&ref=cli#founding-sync) or $50 Fiverr escrow (https://www.fiverr.com/s/K3kjr14)`);
  }

  if (minScore !== null && report.score < minScore) {
    console.error(`Threshold failed: score ${report.score} < min-score ${minScore}`);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`CartSpec error: ${err.message}`);
  process.exit(1);
});
