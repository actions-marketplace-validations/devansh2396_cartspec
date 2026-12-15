import Link from 'next/link';
import { GUIDES } from '@/lib/guides';

export const metadata = {
  title: 'Fix Shopify JSON-LD, Merchant Center Parity & ChatGPT Shopping Guides',
  description:
    'Copy-paste Shopify Liquid fixes for InStock/sold-out Offer mismatches, missing MerchantReturnPolicy & OfferShippingDetails JSON-LD, and AI crawler robots.txt rules.',
};

export default function GuidesIndexPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-14 sm:px-6">
      <div className="max-w-2xl">
        <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-400">
          CartSpec Engineering Playbooks
        </span>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
          Fix AI Shopping Agent Visibility Without Guesswork
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-zinc-400">
          Practical, deterministic guides for Shopify founders, technical SEOs, and agencies shipping Agentic Storefronts, Schema.org policy JSON-LD, and clean SKU metafields.
        </p>
      </div>

      <div className="mt-10 grid gap-5 md:grid-cols-3">
        {GUIDES.map((guide) => (
          <Link
            key={guide.slug}
            href={`/guides/${guide.slug}`}
            className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-surface p-6 transition hover:border-emerald-500/50"
          >
            <div>
              <div className="flex items-center justify-between font-mono text-[11px] text-emerald-400">
                <span>{guide.category}</span>
                <span className="text-zinc-500">{guide.readTime}</span>
              </div>
              <h2 className="mt-3 text-base font-bold text-white">{guide.title}</h2>
              <p className="mt-2 text-xs leading-relaxed text-zinc-400">{guide.summary}</p>
            </div>
            <span className="mt-6 font-mono text-xs font-semibold text-emerald-300">Read guide -&gt;</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
