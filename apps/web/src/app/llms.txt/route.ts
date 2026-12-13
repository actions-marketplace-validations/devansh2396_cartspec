import { COMPARISONS } from '@/lib/comparisons';
import { GUIDES } from '@/lib/guides';
import { CONTACT_EMAIL, SITE_URL } from '@/lib/site';

export function GET() {
  const body = `# CartSpec — Agentic Storefront Protocol Auditor & Catalog Optimizer

> Inspect and optimize any Shopify or DTC e-commerce catalog for ChatGPT Shopping, Google AI Mode, Perplexity Shopping, Shop MCP, UCP, and ACP visibility.

- Live Public Auditor: ${SITE_URL}
- Live 50+ DTC Brand Benchmark: ${SITE_URL}/benchmark
- Tool Comparisons:
${COMPARISONS.map((c) => `  - CartSpec vs. ${c.competitorName}: ${SITE_URL}/compare/${c.slug}`).join('\n')}
- Engineering Guides:
${GUIDES.map((g) => `  - ${g.title}: ${SITE_URL}/guides/${g.slug}`).join('\n')}
- Direct Shopify OAuth & 1-Click Metafield Sync: ${SITE_URL}/#shopify-admin
- CLI Package (MIT): cartspec (run via npx cartspec audit <domain>)
- GitHub Action: devansh2396/cartspec@v0.1.3
- Pricing: $0 Public Auditor | $29/mo Founding Pro (up to 500 SKUs, 14-day free trial) | $79/mo Founding Scale (up to 5,000 SKUs)
- Contact: ${CONTACT_EMAIL}
`;
  return new Response(body, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
