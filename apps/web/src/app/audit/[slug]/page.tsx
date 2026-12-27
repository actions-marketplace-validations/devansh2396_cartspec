import Link from 'next/link';
import { notFound } from 'next/navigation';
import benchmarkData from '@/data/benchmark_2026_12.json';
import { SITE_URL } from '@/lib/site';

export function generateStaticParams() {
  return benchmarkData.brands.map((b) => ({ slug: b.domain }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug).toLowerCase();
  const brand = benchmarkData.brands.find((b) => b.domain === decoded);
  if (!brand) return {};
  const title = `${brand.brand} (${brand.domain}) Shopify Schema & AI Shopping Audit: ${brand.score}/100 (Grade ${brand.grade})`;
  const description = `Live Shopify JSON-LD, /products.json stock parity & ChatGPT Shopping audit for ${brand.brand} (${brand.domain}): ${brand.score}/100 (Grade ${brand.grade}). Return policy: ${brand.hasReturnPolicy ? 'PASS' : 'MISSING'}. Shipping SLA: ${brand.hasShippingDetails ? 'PASS' : 'MISSING'}.`;
  const ogImageUrl = `${SITE_URL}/api/og?store=${encodeURIComponent(brand.domain)}`;
  return {
    title,
    description,
    alternates: { canonical: `${SITE_URL}/audit/${brand.domain}` },
    openGraph: {
      title,
      description,
      url: `${SITE_URL}/audit/${brand.domain}`,
      images: [{ url: ogImageUrl, width: 1200, height: 630, alt: `${brand.brand} CartSpec Scorecard` }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [ogImageUrl],
    },
  };
}

export default async function BrandAuditPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const decoded = decodeURIComponent(slug).toLowerCase();
  const entry = benchmarkData.brands.find((b) => b.domain === decoded);
  if (!entry) notFound();

  const categoryStats = benchmarkData.categories.find((c) => c.category === entry.category);
  const peers = benchmarkData.brands
    .filter((b) => b.category === entry.category && b.domain !== entry.domain)
    .slice(0, 6);

  const missingGaps: string[] = [];
  if (!entry.hasReturnPolicy) missingGaps.push('Schema.org MerchantReturnPolicy JSON-LD is missing on sampled product HTML.');
  if (!entry.hasShippingDetails) missingGaps.push('Schema.org OfferShippingDetails shipping SLA metadata is missing.');
  if (entry.platform === 'Shopify' && entry.sampledProducts > 0 && entry.missingBarcodeProducts > 0) {
    missingGaps.push(`${entry.missingBarcodeProducts} of ${entry.sampledProducts} sampled Shopify products are missing variant GTIN/UPC barcodes.`);
  }
  if (!entry.llmsTxtPresent) missingGaps.push('/llms.txt catalog guide endpoint returns 404.');
  if (!entry.ucpPresent) missingGaps.push('/.well-known/ucp discovery endpoint is not configured.');
  if (entry.blockedBots.length > 0) missingGaps.push(`robots.txt blocks ${entry.blockedBots.join(', ')}.`);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        headline: `${entry.brand} (${entry.domain}) Agentic Storefront Readiness Audit`,
        description: `Deterministic CartSpec benchmark report for ${entry.brand} (${entry.score}/100, Grade ${entry.grade}).`,
        datePublished: benchmarkData.generatedAt,
        dateModified: benchmarkData.generatedAt,
        author: { '@type': 'Organization', name: 'CartSpec' },
        mainEntityOfPage: `${SITE_URL}/audit/${entry.domain}`,
      },
      {
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: `What is ${entry.brand}'s AI shopping readiness score?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: `${entry.brand} (${entry.domain}) scored ${entry.score}/100 (Grade ${entry.grade}) in CartSpec's 52-brand December 2026 live crawl, compared to the ${benchmarkData.summary.avgScore}/100 benchmark average.`,
            },
          },
          {
            '@type': 'Question',
            name: `Does ${entry.brand} expose MerchantReturnPolicy JSON-LD for shopping agents?`,
            acceptedAnswer: {
              '@type': 'Answer',
              text: entry.hasReturnPolicy
                ? `Yes, MerchantReturnPolicy JSON-LD was detected on sampled pages.`
                : `No. Sampled product pages on ${entry.domain} did not include MerchantReturnPolicy JSON-LD at crawl time.`,
            },
          },
        ],
      },
    ],
  };

  return (
    <div className="mx-auto max-w-5xl space-y-10 px-4 py-14 sm:px-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 font-mono text-xs text-emerald-400">
            <Link href="/benchmark" className="hover:underline">
              52-Brand Benchmark
            </Link>
            <span className="text-zinc-600">/</span>
            <span>{entry.category}</span>
          </div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            {entry.brand} ({entry.domain}) Agentic Commerce Audit
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Platform: <strong className="text-zinc-200">{entry.platform}</strong> &bull; Audited live against robots.txt, JSON-LD policy schema, discovery endpoints, and sampled SKUs.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/badge?store=${encodeURIComponent(entry.domain)}`}
              alt={`CartSpec Readiness Score for ${entry.brand}`}
              width={200}
              height={22}
              className="h-[22px] w-auto"
            />
            <code className="rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-400">
              {`[![CartSpec Score](${SITE_URL}/api/badge?store=${entry.domain})](${SITE_URL}/?store=${entry.domain})`}
            </code>
          </div>
        </div>

        <Link
          href={`/?store=${encodeURIComponent(entry.domain)}`}
          className="rounded-xl bg-emerald-500 px-5 py-3 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400"
        >
          Re-Run Live Audit Now -&gt;
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-surface p-5">
          <div className="text-xs text-zinc-400">Readiness Score</div>
          <div className="mt-1 text-3xl font-extrabold text-white">
            {entry.score}/100 <span className="text-lg text-emerald-400">({entry.grade})</span>
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            Category avg: {categoryStats?.avgScore ?? benchmarkData.summary.avgScore}/100 &middot; Overall avg: {benchmarkData.summary.avgScore}/100
          </div>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-surface p-5">
          <div className="text-xs text-zinc-400">MerchantReturnPolicy JSON-LD</div>
          <div className={`mt-1 text-2xl font-extrabold ${entry.hasReturnPolicy ? 'text-emerald-400' : 'text-amber-300'}`}>
            {entry.hasReturnPolicy ? 'VERIFIED' : 'MISSING'}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">Required for return-window AI filters</div>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-surface p-5">
          <div className="text-xs text-zinc-400">OfferShippingDetails JSON-LD</div>
          <div className={`mt-1 text-2xl font-extrabold ${entry.hasShippingDetails ? 'text-emerald-400' : 'text-amber-300'}`}>
            {entry.hasShippingDetails ? 'VERIFIED' : 'MISSING'}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">Required for delivery SLA AI queries</div>
        </div>
        <div className="rounded-2xl border border-zinc-800 bg-surface p-5">
          <div className="text-xs text-zinc-400">Sampled Catalog Completeness</div>
          <div className="mt-1 text-2xl font-extrabold text-white">
            {entry.sampledProducts > 0 ? `${entry.averageAttributeScore}%` : 'Headless / Protected'}
          </div>
          <div className="mt-1 text-[11px] text-zinc-500">
            {entry.sampledProducts > 0 ? `${entry.sampledProducts} sampled SKUs · ${entry.missingBarcodeProducts} lack GTIN` : 'Public /products.json unavailable'}
          </div>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-zinc-800 bg-surface p-6">
          <h2 className="text-base font-bold text-white">Verified Protocol Checklist</h2>
          <dl className="mt-4 space-y-2.5 text-xs">
            {[
              { label: 'AI Shopping Crawlers (robots.txt)', val: entry.blockedBots.length === 0 ? 'Allowed' : `Blocked: ${entry.blockedBots.join(', ')}`, ok: entry.blockedBots.length === 0 },
              { label: 'MerchantReturnPolicy JSON-LD', val: entry.hasReturnPolicy ? 'Present' : 'Missing', ok: entry.hasReturnPolicy },
              { label: 'OfferShippingDetails JSON-LD', val: entry.hasShippingDetails ? 'Present' : 'Missing', ok: entry.hasShippingDetails },
              { label: 'GTIN / SKU Identifier Schema', val: entry.hasGtinOrSku ? 'Present' : 'Missing', ok: entry.hasGtinOrSku },
              { label: '/llms.txt Store Discovery', val: entry.llmsTxtPresent ? 'Present' : 'Missing', ok: entry.llmsTxtPresent },
              { label: '/.well-known/ucp Endpoint', val: entry.ucpPresent ? 'Present' : 'Missing', ok: entry.ucpPresent },
            ].map((row) => (
              <div key={row.label} className="flex items-center justify-between border-b border-zinc-800/70 pb-2">
                <dt className="text-zinc-400">{row.label}</dt>
                <dd className={`font-mono font-semibold ${row.ok ? 'text-emerald-300' : 'text-amber-300'}`}>{row.val}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-surface p-6">
          <h2 className="text-base font-bold text-white">Actionable Remediation Plan</h2>
          {missingGaps.length === 0 ? (
            <p className="mt-4 text-xs leading-relaxed text-emerald-300">
              {entry.brand} passed every top-level protocol check in this crawl. Re-run live anytime to monitor regressions.
            </p>
          ) : (
            <ul className="mt-4 space-y-2.5 text-xs text-zinc-300">
              {missingGaps.map((gap) => (
                <li key={gap} className="rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5">
                  {gap}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href={`/?store=${encodeURIComponent(entry.domain)}`}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-emerald-950 hover:bg-emerald-400"
            >
              Unlock Metafield CSV &amp; Liquid Patch -&gt;
            </Link>
            <Link
              href={`/?store=${encodeURIComponent(entry.domain)}#founding-sync`}
              className="rounded-xl border border-amber-500/50 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
            >
              Fix in 24h &mdash; from $49
            </Link>
            <a
              href="https://www.fiverr.com/s/K3kjr14"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-xl border border-emerald-500/50 bg-emerald-500/10 px-4 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/20"
            >
              Order Fix on Fiverr ($50)
            </a>
            <Link
              href="/guides/shopify-merchant-return-policy-shipping-json-ld-liquid"
              className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-200 hover:border-emerald-500/50"
            >
              Read Liquid Schema Guide
            </Link>
          </div>
        </div>
      </div>

      {peers.length > 0 && (
        <div className="rounded-2xl border border-zinc-800 bg-surface p-6">
          <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-400">
            Other {entry.category} Audits
          </h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {peers.map((peer) => (
              <Link
                key={peer.domain}
                href={`/audit/${encodeURIComponent(peer.domain)}`}
                className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-3 text-xs hover:border-emerald-500/50"
              >
                <span className="font-semibold text-white">{peer.brand}</span>
                <span className="font-mono font-bold text-emerald-300">{peer.score}/100</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
