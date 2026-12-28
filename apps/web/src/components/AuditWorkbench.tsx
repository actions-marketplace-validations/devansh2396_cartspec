'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  Download,
  FileSpreadsheet,
  Loader2,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
} from 'lucide-react';
import type { StoreAuditReport } from '@/lib/auditor/types';
import type { ShopifyAdminCatalogReport } from '@/lib/shopify/auth';
import { captureEvent } from '@/lib/posthog';
import { CONTACT_EMAIL, PADDLE_CLIENT_TOKEN, PADDLE_PRICE_IDS, PRICING_PLANS, SITE_URL } from '@/lib/site';

declare global {
  interface Window {
    Paddle?: {
      Initialize: (opts: { token: string }) => void;
      Checkout: {
        open: (opts: {
          items: Array<{ priceId: string; quantity: number }>;
          customer?: { email?: string };
          customData?: Record<string, string>;
          settings?: { displayMode?: 'overlay' | 'inline'; theme?: 'dark' | 'light'; successUrl?: string };
        }) => void;
      };
    };
    __cartspecPaddleInit?: boolean;
  }
}

const SAMPLE_STORES = ['allbirds.com', 'gymshark.com', 'ridge.com'];

export function AuditWorkbench() {
  const searchParams = useSearchParams();
  const initialStoreParam =
    searchParams.get('store') || searchParams.get('domain') || searchParams.get('url') || '';
  const refParam = (searchParams.get('ref') || '').toLowerCase();
  const isProductHuntRef = refParam === 'producthunt';
  const isHackerNewsRef = refParam === 'hn' || refParam === 'hackernews' || refParam === 'showhn';
  const shopifyConnectedParam = searchParams.get('shopify_connected') || '';
  const checkoutSuccess = searchParams.get('checkout') === 'success';

  const [storeInput, setStoreInput] = useState(initialStoreParam || 'allbirds.com');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<StoreAuditReport | null>(null);
  const [copiedPatch, setCopiedPatch] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedBadge, setCopiedBadge] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);

  // Shopify Admin GraphQL OAuth Sync
  const [shopifyDomain, setShopifyDomain] = useState(shopifyConnectedParam || '');
  const [adminCatalog, setAdminCatalog] = useState<ShopifyAdminCatalogReport | null>(null);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminMutating, setAdminMutating] = useState(false);
  const [adminActionMsg, setAdminActionMsg] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Founding Onboarding Form
  const [leadEmail, setLeadEmail] = useState('');
  const [leadStoreUrl, setLeadStoreUrl] = useState('');
  const [leadPlan, setLeadPlan] = useState('pro');
  const [leadSkuCount, setLeadSkuCount] = useState('50-500 SKUs');
  const [honeypot, setHoneypot] = useState('');
  const [leadSaving, setLeadSaving] = useState(false);
  const [leadNotice, setLeadNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  // Inline Post-Audit Email Capture
  const [inlineEmail, setInlineEmail] = useState('');
  const [inlineSaving, setInlineSaving] = useState(false);
  const [inlineNotice, setInlineNotice] = useState<{ ok: boolean; msg: string } | null>(null);
  const inlineEmailInputRef = useRef<HTMLInputElement | null>(null);

  // Email-Gated Full CSV & Patch Unlock
  const [csvUnlocked, setCsvUnlocked] = useState(false);
  const [showCsvPrompt, setShowCsvPrompt] = useState(false);
  const [pendingUnlockAction, setPendingUnlockAction] = useState<'csv' | 'patch'>('csv');
  const [csvEmail, setCsvEmail] = useState('');
  const [csvSaving, setCsvSaving] = useState(false);
  const [csvError, setCsvError] = useState<string | null>(null);

  async function runAudit(targetDomain: string, opts?: { autoRun?: boolean }) {
    const clean = targetDomain.trim();
    if (!clean) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: clean,
          ...(refParam ? { ref: refParam } : {}),
          ...(opts?.autoRun ? { autoRun: true } : {}),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; report?: StoreAuditReport; error?: string };
      if (!res.ok || !data.report) {
        setError(data.error || 'Could not audit storefront URL.');
      } else {
        setReport(data.report);
        setLeadStoreUrl(data.report.origin);
        try {
          const syncedUrl = `/?store=${encodeURIComponent(data.report.domain)}${refParam ? `&ref=${encodeURIComponent(refParam)}` : ''}`;
          window.history.replaceState(null, '', syncedUrl);
        } catch {
          // ignore history sync errors
        }
        captureEvent('cartspec_audit_run', {
          domain: data.report.domain,
          platform: data.report.platform,
          score: data.report.score,
          grade: data.report.grade,
        });
      }
    } catch {
      setError('Network error while inspecting storefront.');
    } finally {
      setLoading(false);
    }
  }

  async function loadShopifyAdminCatalog() {
    setAdminLoading(true);
    setAdminError(null);
    try {
      const res = await fetch('/api/shopify/catalog', { cache: 'no-store' });
      const data = (await res.json()) as { ok?: boolean; error?: string } & Partial<ShopifyAdminCatalogReport>;
      if (!res.ok || !data.shop) {
        setAdminError(data.error || 'Could not load Shopify Admin GraphQL catalog.');
      } else {
        setAdminCatalog(data as ShopifyAdminCatalogReport);
        setShopifyDomain(data.shop);
      }
    } catch {
      setAdminError('Network error reading Shopify Admin GraphQL catalog.');
    } finally {
      setAdminLoading(false);
    }
  }

  useEffect(() => {
    if (initialStoreParam) {
      setStoreInput(initialStoreParam);
      void runAudit(initialStoreParam, { autoRun: true });
    }
  }, [initialStoreParam]);

  useEffect(() => {
    if (shopifyConnectedParam) {
      setShopifyDomain(shopifyConnectedParam);
      void loadShopifyAdminCatalog();
    }
  }, [shopifyConnectedParam]);

  function handleShopifyInstallSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = shopifyDomain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!cleaned) {
      setAdminError('Enter your store domain, e.g. cartspec-dev.myshopify.com.');
      return;
    }
    captureEvent('cartspec_shopify_oauth_started', { shopDomain: cleaned });
    window.location.href = `/api/shopify/install?shop=${encodeURIComponent(cleaned)}`;
  }

  async function handleShopifyEnrich(action: 'apply' | 'rollback') {
    setAdminMutating(true);
    setAdminError(null);
    setAdminActionMsg(null);
    try {
      const res = await fetch('/api/shopify/enrich', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        action?: string;
        writtenCount?: number;
        deletedCount?: number;
        userErrors?: string[];
        catalog?: ShopifyAdminCatalogReport;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.catalog) {
        setAdminError(json.error || `Could not ${action} cartspec metafields.`);
        return;
      }
      setAdminCatalog(json.catalog);
      if (action === 'apply') {
        setAdminActionMsg(
          `Wrote ${json.writtenCount ?? 0} reversible cartspec.* metafields across ${json.catalog.summary.cartspecEnrichedProducts} Shopify Admin SKUs.`,
        );
      } else {
        setAdminActionMsg(`Rolled back and deleted ${json.deletedCount ?? 0} cartspec.* metafields cleanly.`);
      }
      if (json.userErrors?.length) {
        setAdminError(json.userErrors.join('; '));
      }
    } catch {
      setAdminError(`Network error running Shopify ${action}.`);
    } finally {
      setAdminMutating(false);
    }
  }

  function handleAuditSubmit(e: FormEvent) {
    e.preventDefault();
    void runAudit(storeInput);
  }

  function openPaddleCheckout(planId: 'pro' | 'scale') {
    setLeadPlan(planId);
    captureEvent('cartspec_checkout_opened', {
      plan: planId,
      storeDomain: report?.domain || leadStoreUrl || '',
    });
    const priceId = planId === 'pro' ? PADDLE_PRICE_IDS.pro : PADDLE_PRICE_IDS.scale;
    if (typeof window !== 'undefined' && window.Paddle && PADDLE_CLIENT_TOKEN && priceId) {
      try {
        if (!window.__cartspecPaddleInit) {
          window.Paddle.Initialize({ token: PADDLE_CLIENT_TOKEN });
          window.__cartspecPaddleInit = true;
        }
        window.Paddle.Checkout.open({
          items: [{ priceId, quantity: 1 }],
          ...(leadEmail.trim() ? { customer: { email: leadEmail.trim() } } : {}),
          customData: {
            plan: planId,
            storeDomain: report?.domain || leadStoreUrl || '',
          },
          settings: {
            displayMode: 'overlay',
            theme: 'dark',
            successUrl: `${SITE_URL}/?checkout=success`,
          },
        });
        return;
      } catch {
        // Fall through to concierge founding form if checkout fails to initialize
      }
    }
    document.getElementById('founding-sync')?.scrollIntoView({ behavior: 'smooth' });
  }

  function triggerCsvDownload(targetReport: StoreAuditReport) {
    if (!targetReport?.catalog?.csv) return;
    const blob = new Blob([targetReport.catalog.csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cartspec-${targetReport.domain}-shopify-metafields.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  function handleDownloadCsv() {
    if (!report?.catalog?.csv) return;
    if (csvUnlocked) {
      triggerCsvDownload(report);
      return;
    }
    setCsvError(null);
    setPendingUnlockAction('csv');
    setShowCsvPrompt(true);
  }

  async function handleCsvUnlockSubmit(e: FormEvent) {
    e.preventDefault();
    if (!report) return;
    setCsvSaving(true);
    setCsvError(null);
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: csvEmail,
          storeUrl: report.origin,
          plan: pendingUnlockAction === 'patch' ? 'patch-unlock' : 'csv-export',
          skuCount: String(report.catalog?.sampledProducts || 'public-audit'),
          ref: refParam || undefined,
          score: report.score,
          companyWebsite: honeypot,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        setCsvError(json.error || 'Please enter a valid work email.');
        return;
      }
      captureEvent(pendingUnlockAction === 'patch' ? 'cartspec_patch_unlocked' : 'cartspec_csv_unlocked', {
        domain: report.domain,
        sampledProducts: report.catalog?.sampledProducts || 0,
      });
      setCsvUnlocked(true);
      setShowCsvPrompt(false);
      if (pendingUnlockAction === 'patch' && report.liquidSchemaPatch) {
        await navigator.clipboard.writeText(report.liquidSchemaPatch);
        setCopiedPatch(true);
        setTimeout(() => setCopiedPatch(false), 2000);
      } else {
        triggerCsvDownload(report);
      }
    } catch {
      setCsvError(`Network error unlocking report. Email ${CONTACT_EMAIL}.`);
    } finally {
      setCsvSaving(false);
    }
  }

  async function handleCopyLiquid() {
    if (!report?.liquidSchemaPatch) return;
    if (!csvUnlocked) {
      setCsvError(null);
      setPendingUnlockAction('patch');
      setShowCsvPrompt(true);
      return;
    }
    await navigator.clipboard.writeText(report.liquidSchemaPatch);
    setCopiedPatch(true);
    setTimeout(() => setCopiedPatch(false), 2000);
  }

  async function handleCopyShareLink() {
    if (!report) return;
    const shareUrl = `${window.location.origin}/?store=${encodeURIComponent(report.domain)}`;
    await navigator.clipboard.writeText(shareUrl);
    captureEvent('cartspec_share_copied', { domain: report.domain, score: report.score });
    setCopiedShare(true);
    setTimeout(() => setCopiedShare(false), 2000);
  }

  async function handleCopyBadgeMarkdown() {
    if (!report) return;
    const badgeMd = `[![CartSpec Score](${SITE_URL}/api/badge?store=${encodeURIComponent(report.domain)})](${SITE_URL}/?store=${encodeURIComponent(report.domain)})`;
    await navigator.clipboard.writeText(badgeMd);
    captureEvent('cartspec_badge_copied', { domain: report.domain, score: report.score });
    setCopiedBadge(true);
    setTimeout(() => setCopiedBadge(false), 2000);
  }

  async function handleCopyCliCommand() {
    if (!report) return;
    const cliCmd = `npx cartspec audit ${report.domain} --min-score 75`;
    await navigator.clipboard.writeText(cliCmd);
    captureEvent('cartspec_cli_copied', { domain: report.domain });
    setCopiedCli(true);
    setTimeout(() => setCopiedCli(false), 2000);
  }

  async function handleLeadSubmit(e: FormEvent) {
    e.preventDefault();
    setLeadSaving(true);
    setLeadNotice(null);
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: leadEmail,
          storeUrl: leadStoreUrl || storeInput,
          plan: leadPlan,
          skuCount: leadSkuCount,
          ref: refParam || undefined,
          score: report?.score,
          companyWebsite: honeypot,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setLeadNotice({ ok: false, msg: json.error || 'Unable to save request.' });
      } else {
        setLeadNotice({ ok: true, msg: json.message || 'Founding request saved!' });
        captureEvent('cartspec_lead_submitted', {
          plan: leadPlan,
          storeUrl: leadStoreUrl || storeInput,
          skuCount: leadSkuCount,
        });
        setLeadEmail('');
      }
    } catch {
      setLeadNotice({ ok: false, msg: `Network error submitting request. Email ${CONTACT_EMAIL}.` });
    } finally {
      setLeadSaving(false);
    }
  }

  async function handleInlineLeadSubmit(e: FormEvent) {
    e.preventDefault();
    if (!report) return;
    setInlineSaving(true);
    setInlineNotice(null);
    try {
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: inlineEmail,
          storeUrl: report.origin,
          plan: 'free-weekly-alert',
          skuCount: String(report.catalog?.sampledProducts || 'public-audit'),
          ref: refParam || undefined,
          score: report.score,
          companyWebsite: honeypot,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) {
        setInlineNotice({ ok: false, msg: json.error || 'Please enter a valid work email.' });
      } else {
        setInlineNotice({
          ok: true,
          msg:
            json.message ||
            `Saved! We will send the full SKU diff + weekly regression alert for ${report.domain} from ${CONTACT_EMAIL}.`,
        });
        captureEvent('cartspec_inline_lead_submitted', {
          plan: 'free-weekly-alert',
          storeDomain: report.domain,
        });
        setInlineEmail('');
      }
    } catch {
      setInlineNotice({ ok: false, msg: `Network error saving alert. Email ${CONTACT_EMAIL}.` });
    } finally {
      setInlineSaving(false);
    }
  }

  return (
    <div className="space-y-20 pb-24">
      {/* Hero + Real-Time Storefront Auditor */}
      <section id="auditor" className="mx-auto max-w-6xl px-4 pt-12 sm:px-6 sm:pt-16">
        {isProductHuntRef && (
          <div className="mb-6 flex flex-col justify-between gap-2 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-5 py-3.5 text-xs text-emerald-100 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <p>
                <span className="font-bold text-white">Welcome Product Hunt!</span> Paste any live store below for a free 5-second AI shopping audit, or drop your domain in the PH thread for a live teardown.
              </p>
            </div>
          </div>
        )}
        {isHackerNewsRef && (
          <div className="mb-6 flex flex-col justify-between gap-2 rounded-2xl border border-zinc-700 bg-zinc-900/90 px-5 py-3.5 text-xs text-zinc-200 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <Terminal className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <p>
                <span className="font-bold text-white">Welcome Hacker News</span> — deterministic AI storefront auditor (MIT CLI + JSON-LD vs <code className="font-mono text-emerald-300">/products.json</code> parity engine, zero signup). Try <code className="font-mono text-emerald-300">npx cartspec audit allbirds.com</code> or paste any domain below.
              </p>
            </div>
          </div>
        )}
        {checkoutSuccess && (
          <div className="mb-6 flex flex-col justify-between gap-3 rounded-2xl border border-emerald-500/50 bg-emerald-500/15 px-5 py-4 text-xs text-emerald-100 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              <div>
                <div className="font-bold text-white">Founding Subscription Confirmed — Welcome to CartSpec!</div>
                <p className="mt-0.5 text-emerald-200/90">
                  Connect your Shopify store below to inspect private metafields &amp; apply 1-click schema enrichment, or email{' '}
                  <a href={`mailto:${CONTACT_EMAIL}`} className="underline">
                    {CONTACT_EMAIL}
                  </a>{' '}
                  with your store domain for concierge catalog onboarding.
                </p>
              </div>
            </div>
            <a
              href="#shopify-admin"
              className="shrink-0 rounded-lg bg-emerald-500 px-3.5 py-2 text-center font-bold text-emerald-950 transition hover:bg-emerald-400"
            >
              Connect Shopify Store
            </a>
          </div>
        )}
        <div className="max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 font-mono text-xs font-semibold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Live Merchant Center &amp; Agentic Storefront Auditor &bull; ChatGPT Shopping &bull; Shop MCP &bull; UCP
          </div>
          <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Catch Merchant Center &amp; AI Shopping Gaps — In 5 Seconds.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-zinc-400">
            Protect Google Merchant Center &amp; Search Console rich results today while preparing your catalog for ChatGPT Shopping, Perplexity, Shop MCP, and Google AI Mode. Paste any live store URL below to inspect real{' '}
            <code className="text-zinc-200">robots.txt</code> crawler rules, Schema.org <code className="text-zinc-200">JSON-LD</code> return/shipping parity, and Shopify SKU metafields — zero mock scores.
          </p>
        </div>

        <form onSubmit={handleAuditSubmit} className="mt-8 rounded-2xl border border-zinc-800 bg-surface p-4 sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                value={storeInput}
                onChange={(e) => setStoreInput(e.target.value)}
                placeholder="Enter storefront domain (e.g., allbirds.com)"
                aria-label="Storefront domain"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-3 pl-10 pr-4 font-mono text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Bot className="h-4 w-4" />}
              {loading ? 'Inspecting Live Store...' : 'Audit Storefront Free'}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <span>Inspect real public store:</span>
            {SAMPLE_STORES.map((sample) => (
              <button
                key={sample}
                type="button"
                onClick={() => {
                  setStoreInput(sample);
                  void runAudit(sample);
                }}
                className="rounded-md border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition hover:border-emerald-500/50 hover:text-emerald-300"
              >
                {sample}
              </button>
            ))}
          </div>

          {error && (
            <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              {error}
            </div>
          )}
        </form>

        {/* Real Live Audit Report */}
        {report && (
          <div className="mt-8 space-y-6">
            {report.wafBlocked && (
              <div className="flex items-start gap-3 rounded-2xl border border-amber-500/45 bg-amber-500/10 px-5 py-4 text-xs text-amber-100">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div>
                  <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    WAF / Bot-Challenge Detected (HTTP {report.fetchStatus || 403})
                  </div>
                  <p className="mt-1 leading-relaxed text-amber-100/90">
                    {report.wafNote ||
                      'Automated HTML inspection was blocked by an upstream WAF/bot wall, so score reflects blocked machine access rather than missing markup alone.'}
                  </p>
                </div>
              </div>
            )}

            {/* Top Scorecard Banner */}
            <div className="grid gap-5 rounded-2xl border border-zinc-800 bg-surface p-6 md:grid-cols-3">
              <div className="flex items-center gap-5">
                <div className="flex h-20 w-20 shrink-0 flex-col items-center justify-center rounded-2xl border border-emerald-500/40 bg-emerald-500/10">
                  <span className="text-3xl font-extrabold text-white">{report.score}</span>
                  <span className="font-mono text-[11px] font-bold text-emerald-300">GRADE {report.grade}</span>
                </div>
                <div>
                  <div className="font-mono text-xs uppercase tracking-wider text-emerald-400">{report.platform}</div>
                  <h2 className="text-xl font-bold text-white">{report.domain}</h2>
                  <p className="mt-0.5 text-xs text-zinc-400">Live inspection completed in {report.durationMs}ms</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleCopyShareLink}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-emerald-500/60"
                    >
                      {copiedShare ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                      {copiedShare ? 'Share Link Copied' : 'Copy Shareable Audit URL'}
                    </button>
                    <a
                      href={`https://x.com/intent/tweet?text=${encodeURIComponent(`${report.domain} scored ${report.score}/100 (Grade ${report.grade}) on CartSpec — live Google Merchant Center & AI shopping schema check:`)}&url=${encodeURIComponent(`${SITE_URL}/?store=${encodeURIComponent(report.domain)}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => captureEvent('cartspec_shared_x', { domain: report.domain, score: report.score })}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-emerald-500/60"
                    >
                      Share on X
                    </a>
                    <a
                      href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(`${SITE_URL}/?store=${encodeURIComponent(report.domain)}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => captureEvent('cartspec_shared_linkedin', { domain: report.domain, score: report.score })}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-emerald-500/60"
                    >
                      Share on LinkedIn
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyBadgeMarkdown}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-emerald-500/60"
                    >
                      {copiedBadge ? <Check className="h-3 w-3 text-emerald-400" /> : <Code2 className="h-3 w-3" />}
                      {copiedBadge ? 'Badge Markdown Copied' : 'Copy Score Badge (MD)'}
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyCliCommand}
                      className="inline-flex items-center gap-1.5 rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-emerald-500/60"
                    >
                      {copiedCli ? <Check className="h-3 w-3 text-emerald-400" /> : <Terminal className="h-3 w-3" />}
                      {copiedCli ? 'CLI Command Copied' : 'Copy CLI Command'}
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 md:col-span-2">
                {report.breakdown.map((item) => {
                  const pct = Math.round((item.score / Math.max(1, item.max)) * 100);
                  return (
                    <div key={item.key}>
                      <div className="flex justify-between text-xs">
                        <span className="text-zinc-300">{item.label}</span>
                        <span className="font-mono font-semibold text-white">
                          {item.score}/{item.max}
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className={`h-full rounded-full ${
                            pct >= 75 ? 'bg-emerald-500' : pct >= 45 ? 'bg-amber-400' : 'bg-red-500'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-col gap-3 border-t border-zinc-800/80 pt-4 sm:flex-row sm:items-center sm:justify-between md:col-span-3">
                <div className="text-xs text-zinc-300">
                  <span className="font-semibold text-white">
                    {report.prioritizedFixes.length} prioritized fix{report.prioritizedFixes.length === 1 ? '' : 'es'}
                  </span>{' '}
                  detected on <span className="font-mono text-emerald-300">{report.domain}</span>
                  {report.wafBlocked ? (
                    <span className="ml-2 font-mono text-amber-300">(HTTP {report.fetchStatus || 403} WAF block flagged)</span>
                  ) : report.contradictionPenalty && report.contradictionPenalty > 0 ? (
                    <span className="ml-2 font-mono text-red-300">(-{report.contradictionPenalty} pts parity penalty)</span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLeadPlan('dfy-49');
                      captureEvent('cartspec_dfy_49_clicked', {
                        domain: report.domain,
                        placement: 'top_scorecard',
                      });
                      document.getElementById('founding-sync')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    Fix in 24h &mdash; from $49
                  </button>
                  <a
                    href="https://www.fiverr.com/s/K3kjr14"
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() =>
                      captureEvent('cartspec_fiverr_escrow_clicked', {
                        domain: report.domain,
                        score: report.score,
                        placement: 'top_scorecard',
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/50 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/20"
                  >
                    Order Fix on Fiverr ($50)
                  </a>
                  <button
                    type="button"
                    onClick={() => openPaddleCheckout('pro')}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400"
                  >
                    Monitor Weekly — $29/mo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      document.getElementById('inline-report-capture')?.scrollIntoView({ behavior: 'smooth' });
                      setTimeout(() => inlineEmailInputRef.current?.focus(), 250);
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-emerald-500/60 print:hidden"
                  >
                    Email Full Diff Free
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      captureEvent('cartspec_client_pdf_exported', {
                        domain: report.domain,
                        score: report.score,
                        placement: 'top_scorecard',
                      });
                      if (typeof window !== 'undefined') window.print();
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-emerald-500/60 print:hidden"
                  >
                    Export Client PDF
                  </button>
                </div>
              </div>

              {!csvUnlocked ? (
                <form
                  onSubmit={(e) => {
                    setPendingUnlockAction('patch');
                    void handleCsvUnlockSubmit(e);
                  }}
                  className="flex flex-col gap-2 border-t border-zinc-800/80 pt-3 sm:flex-row sm:items-center md:col-span-3"
                >
                  <span className="text-xs font-medium text-zinc-300">
                    Get the copy-paste {report.patchType === 'html_jsonld' ? 'HTML JSON-LD patch' : 'Liquid patch & SKU CSV'} free:
                  </span>
                  <input
                    type="email"
                    required
                    value={csvEmail}
                    onChange={(e) => setCsvEmail(e.target.value)}
                    placeholder="founder@yourstore.com"
                    aria-label="Work email to unlock patch"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:w-56"
                  />
                  <button
                    type="submit"
                    disabled={csvSaving}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {csvSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Code2 className="h-3.5 w-3.5" />}
                    {csvSaving ? 'Unlocking...' : 'Email & Unlock Liquid Patch Free'}
                  </button>
                  {csvError && <span className="text-xs text-red-300">{csvError}</span>}
                </form>
              ) : (
                <div className="flex items-center gap-2 border-t border-zinc-800/80 pt-3 text-xs font-semibold text-emerald-300 md:col-span-3">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Patch &amp; SKU CSV unlocked &mdash; ready to copy or download below.
                </div>
              )}
            </div>

            {/* AI Shopping Agent Machine View Comparison */}
            <div className="rounded-2xl border border-zinc-800 bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-300">
                    What AI Shopping Agents Extract From <span className="text-white">{report.domain}</span> Today
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    Side-by-side comparison of raw live structured signals vs. agent-ready output using CartSpec patches.
                  </p>
                </div>
                <span className="rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1 font-mono text-[10px] text-zinc-300">
                  Live Storefront Simulation
                </span>
              </div>

              {(() => {
                const topItem = report.catalog.items[0];
                const blockedSearchBots = report.robots.bots.filter((b) => b.status === 'blocked').map((b) => b.agent);
                const rawFacts = {
                  crawler_access:
                    blockedSearchBots.length === 0 ? 'ALLOWED (OAI-SearchBot, PerplexityBot)' : `BLOCKED (${blockedSearchBots.join(', ')})`,
                  return_policy_jsonld: report.jsonLd.hasReturnPolicy ? 'VERIFIED' : 'UNKNOWN (Missing MerchantReturnPolicy)',
                  shipping_sla_jsonld: report.jsonLd.hasShippingDetails ? 'VERIFIED' : 'UNKNOWN (Missing OfferShippingDetails)',
                  sample_sku: topItem ? topItem.title : report.domain,
                  sample_gtin: report.jsonLd.hasGtinOrSku ? 'PRESENT' : 'MISSING ON SAMPLED VARIANTS',
                  extracted_materials:
                    topItem?.detectedMaterials.length ? topItem.detectedMaterials.join(', ') : 'UNSTRUCTURED IN PROSE',
                };
                const enrichedFacts = {
                  crawler_access: 'ALLOWED (/products/, /collections/; /checkout disallowed)',
                  return_policy_jsonld: 'VERIFIED (30-Day Free Return Schema.org Liquid)',
                  shipping_sla_jsonld: 'VERIFIED (Handling + Transit Window Liquid)',
                  sample_sku: topItem ? topItem.title : report.domain,
                  cartspec_agent_summary:
                    topItem?.suggestedAgenticSummary ||
                    `Structured specs & verified policy schema published on ${report.domain}`,
                  extracted_materials:
                    topItem?.detectedMaterials.length ? topItem.detectedMaterials.join(', ') : 'Extracted cleanly via CartSpec rules',
                };

                return (
                  <div className="mt-4 grid gap-4 md:grid-cols-2">
                    <div className="rounded-xl border border-amber-500/30 bg-zinc-950 p-4">
                      <div className="font-mono text-[11px] font-bold uppercase text-amber-300">
                        Raw Agent View Today
                      </div>
                      <pre className="mt-2.5 overflow-x-auto font-mono text-[11px] leading-relaxed text-zinc-300">
                        {JSON.stringify(rawFacts, null, 2)}
                      </pre>
                    </div>
                    <div className="rounded-xl border border-emerald-500/40 bg-zinc-950 p-4">
                      <div className="font-mono text-[11px] font-bold uppercase text-emerald-300">
                        Enriched With CartSpec
                      </div>
                      <pre className="mt-2.5 overflow-x-auto font-mono text-[11px] leading-relaxed text-emerald-100">
                        {JSON.stringify(enrichedFacts, null, 2)}
                      </pre>
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Prioritized Fixes & AI Bot Matrix */}
            <div className="grid gap-6 lg:grid-cols-2">
              <div className="rounded-2xl border border-zinc-800 bg-surface p-6">
                <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-300">
                  Prioritized Revenue &amp; Visibility Fixes
                </h3>
                {report.prioritizedFixes.length === 0 ? (
                  <p className="mt-4 flex items-center gap-2 text-sm text-emerald-300">
                    <CheckCircle2 className="h-4 w-4" /> Strong machine-readability across tested endpoints.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {report.prioritizedFixes.map((fix) => (
                      <div key={fix.title} className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
                        <div className="flex items-center gap-2">
                          {fix.severity === 'critical' ? (
                            <ShieldAlert className="h-4 w-4 shrink-0 text-red-400" />
                          ) : (
                            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                          )}
                          <span className="text-sm font-semibold text-white">{fix.title}</span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{fix.detail}</p>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mt-5 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-6">
                  {[
                    { label: 'sitemap.xml', ok: report.discovery.sitemapPresent, failPrefix: 'MISSING' },
                    { label: 'llms.txt', ok: report.discovery.llmsTxtPresent, failPrefix: 'MISSING' },
                    { label: '.well-known/ucp', ok: report.discovery.ucpPresent, failPrefix: 'MISSING' },
                    { label: 'Return JSON-LD', ok: report.jsonLd.hasReturnPolicy, failPrefix: 'MISSING' },
                    ...(report.parity && report.parity.checkedProducts > 0
                      ? [
                          {
                            label: 'Variant Parity',
                            ok:
                              report.parity.soldOutInStockMismatches === 0 &&
                              report.parity.priceMismatches === 0,
                            failPrefix: 'CONFLICT',
                          },
                          {
                            label:
                              (report.parity.duplicateProductSchemaPages ?? 0) > 0
                                ? `${report.parity.duplicateProductSchemaPages} Duplicate JSON-LD`
                                : 'Single Product Schema',
                            ok: (report.parity.duplicateProductSchemaPages ?? 0) === 0,
                            failPrefix: 'CONFLICT',
                          },
                        ]
                      : []),
                  ].map((flag) => (
                    <div
                      key={flag.label}
                      className={`rounded-lg border px-2.5 py-2 font-mono text-[11px] ${
                        flag.ok
                          ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                          : flag.failPrefix === 'CONFLICT'
                            ? 'border-red-500/40 bg-red-500/10 text-red-300'
                            : 'border-zinc-800 bg-zinc-950 text-zinc-500'
                      }`}
                    >
                      {flag.ok ? 'PASS' : flag.failPrefix} &middot; {flag.label}
                    </div>
                  ))}
                </div>

                {report.evidenceTaxonomy && (
                  <div className="mt-5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
                      <span className="text-xs font-bold uppercase tracking-wider text-zinc-200">
                        Agent Evidence Taxonomy
                      </span>
                      {typeof report.contradictionPenalty === 'number' && report.contradictionPenalty > 0 && (
                        <span className="rounded-full bg-red-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-red-300">
                          -{report.contradictionPenalty} pts parity reconciliation penalty
                        </span>
                      )}
                    </div>
                    <div className="mt-3 grid gap-2.5 text-xs sm:grid-cols-2 lg:grid-cols-4">
                      {[
                        {
                          label: 'Verified Checkout Facts',
                          items: report.evidenceTaxonomy.verifiedFacts,
                          cls: 'border-emerald-500/25 bg-emerald-500/5 text-emerald-300',
                        },
                        {
                          label: 'Contradictions (Reconcile)',
                          items: report.evidenceTaxonomy.contradictions,
                          cls: 'border-red-500/25 bg-red-500/5 text-red-300',
                        },
                        {
                          label: 'Human Policy Only (Unknown)',
                          items: report.evidenceTaxonomy.humanPolicyFallbacks,
                          cls: 'border-amber-500/25 bg-amber-500/5 text-amber-300',
                        },
                        {
                          label: 'Missing Fields',
                          items: report.evidenceTaxonomy.missingFields,
                          cls: 'border-zinc-800 bg-zinc-900/60 text-zinc-400',
                        },
                      ].map((bucket) => (
                        <div key={bucket.label} className={`rounded-lg border p-2.5 ${bucket.cls}`}>
                          <div className="font-mono text-[11px] font-bold uppercase">
                            {bucket.label} ({bucket.items.length})
                          </div>
                          {bucket.items.length === 0 ? (
                            <p className="mt-1.5 text-[11px] opacity-70">None detected</p>
                          ) : (
                            <ul className="mt-1.5 space-y-1 text-[11px] leading-snug">
                              {bucket.items.map((item) => (
                                <li key={item}>&bull; {item}</li>
                              ))}
                            </ul>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* AI Bot Robots Matrix */}
              <div className="rounded-2xl border border-zinc-800 bg-surface p-6">
                <h3 className="text-sm font-bold uppercase tracking-wider text-zinc-300">
                  AI Shopping Bot Access (<code className="text-emerald-400">robots.txt</code>)
                </h3>
                <div className="mt-4 space-y-2">
                  {report.robots.bots.map((bot) => (
                    <div
                      key={bot.agent}
                      className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-950/60 px-3.5 py-2.5 text-xs"
                    >
                      <div>
                        <div className="font-mono font-semibold text-white">{bot.agent}</div>
                        <div className="text-[11px] text-zinc-500">{bot.role}</div>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold uppercase ${
                          bot.status === 'allowed'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : bot.status === 'restricted'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-red-500/15 text-red-300'
                        }`}
                      >
                        {bot.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Shopify Catalog SKU Inspection + Instant Remediation Downloads */}
            <div className="rounded-2xl border border-zinc-800 bg-surface p-6">
              <div className="flex flex-col justify-between gap-4 border-b border-zinc-800 pb-5 sm:flex-row sm:items-center">
                <div>
                  <h3 className="flex items-center gap-2 text-lg font-bold text-white">
                    <FileSpreadsheet className="h-5 w-5 text-emerald-400" />
                    {report.patchType === 'html_jsonld'
                      ? 'Catalog Remediation & Schema.org JSON-LD Exports'
                      : 'Catalog Remediation & Liquid Schema Exports'}
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    {report.catalog.isShopifyProductsJson
                      ? `Sampled ${report.catalog.sampledProducts} live SKUs from /products.json (avg ${report.catalog.summary.averageAttributeScore}% attribute completeness, ${report.catalog.summary.missingBarcode} missing barcodes).`
                      : 'Storefront did not expose public /products.json (or uses custom headless routing). Copy the drop-in Schema.org HTML JSON-LD patch below or connect Shopify Admin in Pro.'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                  {report.catalog.isShopifyProductsJson && (
                    <button
                      type="button"
                      onClick={handleDownloadCsv}
                      className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400"
                    >
                      <Download className="h-4 w-4" />
                      {csvUnlocked ? 'Download Shopify Metafield CSV' : 'Unlock Full SKU CSV Free'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCopyLiquid}
                    className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-emerald-500/60"
                  >
                    {copiedPatch ? <Check className="h-4 w-4 text-emerald-400" /> : <Code2 className="h-4 w-4" />}
                    {!csvUnlocked
                      ? report.patchType === 'html_jsonld'
                        ? 'Unlock HTML JSON-LD Patch Free'
                        : 'Unlock Liquid JSON-LD Patch Free'
                      : report.patchType === 'html_jsonld'
                        ? copiedPatch
                          ? 'Copied HTML JSON-LD'
                          : 'Copy HTML JSON-LD Patch'
                        : copiedPatch
                          ? 'Copied Liquid JSON-LD'
                          : 'Copy Liquid JSON-LD Patch'}
                  </button>
                </div>
              </div>

              {showCsvPrompt && !csvUnlocked && (
                <form
                  onSubmit={handleCsvUnlockSubmit}
                  className="mt-4 flex flex-col gap-2.5 rounded-xl border border-emerald-500/40 bg-emerald-500/5 p-4 sm:flex-row sm:items-center"
                >
                  <div className="flex-1 text-xs text-zinc-200">
                    Enter your work or store email to unlock the copy-paste{' '}
                    {report.patchType === 'html_jsonld' ? 'HTML JSON-LD patch' : 'Liquid JSON-LD patch & SKU CSV'} for{' '}
                    <span className="font-mono font-semibold text-white">{report.domain}</span>:
                  </div>
                  <input
                    type="email"
                    required
                    value={csvEmail}
                    onChange={(e) => setCsvEmail(e.target.value)}
                    placeholder="founder@yourstore.com"
                    aria-label="Email to unlock patch and CSV"
                    className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:w-56"
                  />
                  <button
                    type="submit"
                    disabled={csvSaving}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
                  >
                    {csvSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    {csvSaving
                      ? 'Unlocking...'
                      : pendingUnlockAction === 'patch'
                        ? 'Unlock & Copy Patch'
                        : 'Download CSV'}
                  </button>
                  {csvError && <p className="text-xs text-red-300 sm:ml-2">{csvError}</p>}
                </form>
              )}

              {report.catalog.isShopifyProductsJson && report.catalog.items.length > 0 && (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800 text-zinc-400">
                      <tr>
                        <th className="py-2.5 pr-4">Live Product SKU</th>
                        <th className="py-2.5 pr-4">Detected Material / Use</th>
                        <th className="py-2.5 pr-4">Missing Agentic Attributes</th>
                        <th className="py-2.5 text-right">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {report.catalog.items.slice(0, 8).map((item) => (
                        <tr key={item.handle}>
                          <td className="py-3 pr-4">
                            <a
                              href={item.productUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="font-semibold text-white hover:text-emerald-300"
                            >
                              {item.title}
                            </a>
                            <div className="font-mono text-[11px] text-zinc-500">
                              {item.variantCount} variant(s) {item.price ? `· $${item.price}` : ''}
                            </div>
                          </td>
                          <td className="py-3 pr-4 text-zinc-300">
                            {[...item.detectedMaterials, ...item.detectedUseCases].slice(0, 4).join(', ') || (
                              <span className="text-zinc-500">None extracted</span>
                            )}
                          </td>
                          <td className="py-3 pr-4 font-mono text-[11px] text-amber-300">
                            {item.missingFields.slice(0, 4).join(', ') || 'Complete'}
                          </td>
                          <td className="py-3 text-right font-mono font-bold text-white">{item.completenessPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Inline Post-Audit Email Capture */}
              <div id="inline-report-capture" className="mt-6 rounded-xl border border-emerald-500/35 bg-zinc-950/90 p-4">
                <div className="flex flex-col justify-between gap-3 md:flex-row md:items-center">
                  <div className="max-w-lg">
                    <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                      Free Post-Audit Report &amp; Alert
                    </div>
                    <p className="mt-1 text-xs text-zinc-200">
                      Email me this full SKU diff + free weekly regression check for{' '}
                      <span className="font-mono font-semibold text-white">{report.domain}</span>
                    </p>
                  </div>
                  <form onSubmit={handleInlineLeadSubmit} className="flex flex-1 flex-col gap-2 sm:flex-row sm:justify-end">
                    <input
                      ref={inlineEmailInputRef}
                      type="email"
                      required
                      value={inlineEmail}
                      onChange={(e) => setInlineEmail(e.target.value)}
                      placeholder="you@yourstore.com"
                      aria-label="Email for full SKU diff and weekly regression alert"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-emerald-500 focus:outline-none sm:max-w-xs"
                    />
                    <button
                      type="submit"
                      disabled={inlineSaving}
                      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
                    >
                      {inlineSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                      {inlineSaving ? 'Sending...' : 'Send Report Free'}
                    </button>
                  </form>
                </div>
                {inlineNotice && (
                  <div
                    className={`mt-2.5 rounded-lg border px-3 py-2 text-xs ${
                      inlineNotice.ok
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                        : 'border-red-500/40 bg-red-500/10 text-red-200'
                    }`}
                  >
                    {inlineNotice.msg}
                  </div>
                )}
              </div>

              {/* Post-Audit Paid Conversion Bridge */}
              <div className="mt-4 grid gap-4 border-t border-zinc-800 pt-5 md:grid-cols-3">
                <div className="flex flex-col justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                        For Merchants &bull; Founding Pro
                      </span>
                      <span className="font-mono text-xs font-bold text-white">$29/mo</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                      Monitor <span className="font-mono text-white">{report.domain}</span> weekly for theme deploys that break Offer parity or block ChatGPT Shopping (50% off locked forever, 14-day trial).
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openPaddleCheckout('pro')}
                    className="mt-3 w-full rounded-lg bg-emerald-500 px-3.5 py-2 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400"
                  >
                    Monitor {report.domain} &mdash; $29/mo
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-zinc-700 bg-zinc-900/70 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                        For Shopify Agencies &bull; Scale
                      </span>
                      <span className="font-mono text-xs font-bold text-white">$79/mo</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                      Audit &amp; enrich up to 5,000 SKUs across multiple Shopify client stores with reversible <span className="font-mono text-emerald-300">cartspec.*</span> metafields, Liquid patches &amp; CSV exports.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openPaddleCheckout('scale')}
                    className="mt-3 w-full rounded-lg border border-zinc-600 bg-zinc-800 px-3.5 py-2 text-xs font-bold text-white transition hover:border-emerald-500/60"
                  >
                    Unlock Agency Scale &mdash; $79/mo
                  </button>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-amber-500/35 bg-amber-500/5 p-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                        Done-For-You 24h&ndash;48h Fix
                      </span>
                      <span className="font-mono text-xs font-bold text-white">From $49 once</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">
                      Choose a safe Liquid return/shipping patch (<span className="font-mono text-white">$49</span>), multi-variant &amp; duplicate JSON-LD cure (<span className="font-mono text-white">$149</span>), or full storewide + CI cleanup (<span className="font-mono text-white">$249</span>) on <span className="font-mono text-white">{report.domain}</span> &mdash; pay only after verified green rescan.
                    </p>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'dfy-49', label: '$49 Patch', event: 'cartspec_dfy_49_clicked' },
                      { id: 'dfy-149', label: '$149 Parity', event: 'cartspec_dfy_149_clicked' },
                      { id: 'dfy-249', label: '$249 Full', event: 'cartspec_dfy_249_clicked' },
                    ].map((tier) => (
                      <button
                        key={tier.id}
                        type="button"
                        onClick={() => {
                          setLeadPlan(tier.id);
                          captureEvent(tier.event, { domain: report.domain, tier: tier.id });
                          document.getElementById('founding-sync')?.scrollIntoView({ behavior: 'smooth' });
                        }}
                        className="rounded-lg border border-amber-500/50 bg-amber-500/15 px-2 py-2 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/25"
                      >
                        {tier.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Transparent Founding Pricing */}
      <section id="pricing" className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="max-w-2xl">
          <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Founding Merchant Cohort &bull; 50% Off Locked Forever
          </span>
          <h2 className="mt-2 text-2xl font-bold text-white sm:text-3xl">
            Automate Continuous Metafield &amp; UCP Enrichment Across Your Entire Catalog.
          </h2>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {PRICING_PLANS.map((plan) => (
            <div
              key={plan.id}
              className={`flex flex-col justify-between rounded-2xl border p-6 ${
                plan.recommended
                  ? 'border-emerald-500/70 bg-gradient-to-b from-emerald-500/10 to-surface'
                  : 'border-zinc-800 bg-surface'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold text-white">{plan.name}</h3>
                  <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                    {plan.badge}
                  </span>
                </div>
                <p className="mt-2 text-xs text-zinc-400">{plan.tagline}</p>

                <div className="mt-5 flex items-baseline gap-2">
                  <span className="text-3xl font-extrabold text-white">${plan.monthlyUsd}</span>
                  {plan.monthlyUsd > 0 && <span className="text-xs text-zinc-400">/mo</span>}
                  {plan.regularUsd > 0 && (
                    <span className="font-mono text-xs text-zinc-500 line-through">${plan.regularUsd}/mo</span>
                  )}
                </div>

                <ul className="mt-5 space-y-2.5 text-xs text-zinc-300">
                  {plan.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {plan.id === 'free' ? (
                <a
                  href="#auditor"
                  className="mt-7 block w-full rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-center text-xs font-bold text-white transition hover:border-emerald-500/60"
                >
                  {plan.ctaLabel}
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => openPaddleCheckout(plan.id as 'pro' | 'scale')}
                  className={`mt-7 block w-full rounded-xl px-4 py-2.5 text-center text-xs font-bold transition ${
                    plan.recommended
                      ? 'bg-emerald-500 text-emerald-950 hover:bg-emerald-400'
                      : 'border border-zinc-700 bg-zinc-900 text-white hover:border-emerald-500/60'
                  }`}
                >
                  {plan.ctaLabel}
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Shopify Admin GraphQL OAuth Sync */}
      <section id="shopify-admin" className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="rounded-2xl border border-zinc-800 bg-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-400">
                Direct Shopify Admin GraphQL Sync &bull; OAuth 2.0
              </span>
              <h2 className="mt-1 text-xl font-bold text-white sm:text-2xl">
                Connect Your Shopify Store for Deep Metafield &amp; SKU Inspection
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                Inspects private Shopify metafields, draft SKUs, and variant GTIN gaps directly via Admin GraphQL — read/write scoped cleanly per store.
              </p>
            </div>
            {adminCatalog && (
              <span className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 font-mono text-xs text-emerald-300">
                Connected: {adminCatalog.shop}
              </span>
            )}
          </div>

          <form onSubmit={handleShopifyInstallSubmit} className="mt-5 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={shopifyDomain}
              onChange={(e) => setShopifyDomain(e.target.value)}
              placeholder="your-store.myshopify.com"
              aria-label="Shopify myshopify.com domain"
              className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 font-mono text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400"
            >
              Connect Shopify Store (OAuth)
            </button>
            {adminCatalog && (
              <button
                type="button"
                onClick={() => void loadShopifyAdminCatalog()}
                disabled={adminLoading}
                className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-xs font-semibold text-zinc-200 hover:border-emerald-500/60"
              >
                {adminLoading ? 'Refreshing...' : 'Refresh GraphQL Scan'}
              </button>
            )}
          </form>

          {adminLoading && !adminCatalog && (
            <div className="mt-4 flex items-center gap-2 text-xs text-zinc-400">
              <Loader2 className="h-4 w-4 animate-spin text-emerald-400" />
              Loading live Admin GraphQL catalog diagnostics...
            </div>
          )}

          {adminError && (
            <div className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-xs text-red-200">
              {adminError}
            </div>
          )}

          {adminCatalog && (
            <div className="mt-6 space-y-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                  <div className="text-[11px] text-zinc-400">Sampled Admin SKUs</div>
                  <div className="mt-1 text-xl font-bold text-white">{adminCatalog.sampledProducts}</div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                  <div className="text-[11px] text-zinc-400">Missing Barcodes</div>
                  <div className="mt-1 text-xl font-bold text-amber-300">
                    {adminCatalog.summary.missingBarcodeProducts}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                  <div className="text-[11px] text-zinc-400">Zero Metafields</div>
                  <div className="mt-1 text-xl font-bold text-amber-300">
                    {adminCatalog.summary.zeroMetafieldsProducts}
                  </div>
                </div>
                <div className="rounded-xl border border-zinc-800 bg-zinc-950 p-3.5">
                  <div className="text-[11px] text-zinc-400">Avg Attribute Score</div>
                  <div className="mt-1 text-xl font-bold text-emerald-400">
                    {adminCatalog.summary.averageAttributeScore}%
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  disabled={adminMutating}
                  onClick={() => void handleShopifyEnrich('apply')}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60"
                >
                  {adminMutating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
                  Apply Safe cartspec.* Metafields (1-Click)
                </button>
                <button
                  type="button"
                  disabled={adminMutating || adminCatalog.summary.cartspecEnrichedProducts === 0}
                  onClick={() => void handleShopifyEnrich('rollback')}
                  className="rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-red-500/60 hover:text-red-200 disabled:opacity-40"
                >
                  Undo / Rollback cartspec.* ({adminCatalog.summary.cartspecEnrichedProducts} SKUs)
                </button>
                <span className="font-mono text-[11px] text-zinc-400">
                  {adminCatalog.summary.cartspecEnrichedProducts} / {adminCatalog.sampledProducts} SKUs enriched safely
                </span>
              </div>

              {adminActionMsg && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
                  {adminActionMsg}
                </div>
              )}

              {adminCatalog.products.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-zinc-800 text-zinc-400">
                      <tr>
                        <th className="py-2 pr-4 font-medium">Product</th>
                        <th className="py-2 pr-4 font-medium">Status</th>
                        <th className="py-2 pr-4 font-medium">Metafields</th>
                        <th className="py-2 pr-4 font-medium">Before -&gt; Proposed cartspec.* Diff</th>
                        <th className="py-2 text-right font-medium">Score</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/70">
                      {adminCatalog.products.slice(0, 12).map((item) => (
                        <tr key={item.id} className="text-zinc-200">
                          <td className="py-2.5 pr-4 font-medium text-white">{item.title}</td>
                          <td className="py-2.5 pr-4 font-mono text-[11px] text-zinc-400">{item.status}</td>
                          <td className="py-2.5 pr-4 font-mono text-[11px] text-zinc-300">
                            {item.metafieldCount}
                            {item.cartspecMetafields.length > 0 && (
                              <span className="ml-1.5 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                                +{item.cartspecMetafields.length} cartspec
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-[11px]">
                            <div className="text-amber-300">{item.missingFields.join(', ') || 'Complete'}</div>
                            {item.proposedMetafields.length > 0 && (
                              <div className="mt-0.5 text-emerald-300/90">
                                {item.proposedMetafields.map((pm) => pm.key).join(', ')}
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 text-right font-mono font-bold text-white">{item.completenessPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      {/* Founding Cohort / Full-Catalog Sync Intake */}
      <section id="founding-sync" className="mx-auto max-w-4xl px-4 sm:px-6">
        <div className="rounded-2xl border border-zinc-800 bg-surface p-6 sm:p-10">
          <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-emerald-400">
            <ShieldCheck className="h-4 w-4" />
            Founding Cohort Onboarding (14-Day Trial &bull; 30-Day Refund)
          </div>
          <h2 className="mt-2 text-2xl font-bold text-white">
            Want a Full-Catalog Agentic Diff + Metafield Import Ready for Your Store?
          </h2>
          <p className="mt-2 text-sm text-zinc-400">
            Drop your store domain and work email — we will run CartSpec across your full catalog and send back a ready-to-import Shopify Metafield CSV + Schema.org patch before charging $1.
          </p>

          <form onSubmit={handleLeadSubmit} className="mt-6 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lead-email" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Work / Store Email *
              </label>
              <input
                id="lead-email"
                type="email"
                required
                value={leadEmail}
                onChange={(e) => setLeadEmail(e.target.value)}
                placeholder="founder@yourstore.com"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="lead-store" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Storefront URL *
              </label>
              <input
                id="lead-store"
                type="text"
                required
                value={leadStoreUrl}
                onChange={(e) => setLeadStoreUrl(e.target.value)}
                placeholder="https://yourbrand.com"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-600 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="lead-plan" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Target Founding Plan
              </label>
              <select
                id="lead-plan"
                value={leadPlan}
                onChange={(e) => setLeadPlan(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="dfy-49">Done-For-You 24h Audit + Return/Shipping Liquid Patch ($49 once, pay after green rescan)</option>
                <option value="dfy-149">Done-For-You 48h Multi-Variant &amp; Duplicate JSON-LD Cure ($149 once, pay after green rescan)</option>
                <option value="dfy-249">Done-For-You 48h Storewide Catalog + GitHub CI Fix ($249 once, pay after green rescan)</option>
                <option value="pro">Founding Pro — $29/mo (up to 500 SKUs, reg $59)</option>
                <option value="scale">Founding Scale — $79/mo (up to 5,000 SKUs, reg $159)</option>
              </select>
            </div>

            <div>
              <label htmlFor="lead-skus" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Catalog Size
              </label>
              <select
                id="lead-skus"
                value={leadSkuCount}
                onChange={(e) => setLeadSkuCount(e.target.value)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              >
                <option value="Under 50 SKUs">Under 50 SKUs</option>
                <option value="50-500 SKUs">50–500 SKUs</option>
                <option value="500-5,000 SKUs">500–5,000 SKUs</option>
                <option value="5,000+ SKUs">5,000+ SKUs</option>
              </select>
            </div>

            <input
              type="text"
              tabIndex={-1}
              autoComplete="off"
              value={honeypot}
              onChange={(e) => setHoneypot(e.target.value)}
              className="hidden"
              aria-hidden="true"
            />

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={leadSaving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-emerald-950 transition hover:bg-emerald-400 disabled:opacity-60 sm:w-auto"
              >
                {leadSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                {leadSaving ? 'Saving Request...' : 'Request Full-Catalog Audit & Founding Access'}
              </button>
            </div>
          </form>

          {leadNotice && (
            <div
              className={`mt-4 rounded-xl border px-4 py-3 text-xs ${
                leadNotice.ok
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/40 bg-red-500/10 text-red-200'
              }`}
            >
              {leadNotice.msg}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
