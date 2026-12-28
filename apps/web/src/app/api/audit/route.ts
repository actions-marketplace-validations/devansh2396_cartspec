import { NextResponse } from 'next/server';
import { auditStorefront, normalizeStoreUrl } from '@/lib/auditor/engine';
import type { StoreAuditReport } from '@/lib/auditor/types';
import { savePrivateRecord } from '@/lib/blob-store';
import { createSlidingWindowLimiter, createTtlCache, extractClientIp } from '@/lib/request-guard';

export const runtime = 'nodejs';
export const maxDuration = 30;

const auditIpLimiter = createSlidingWindowLimiter({ maxRequests: 20, windowMs: 60_000 });
const auditReportCache = createTtlCache<StoreAuditReport>({ ttlMs: 10 * 60_000, maxEntries: 200 });

const BOT_UA_PATTERN =
  /bot|crawl|spider|slurp|facebookexternalhit|whatsapp|telegrambot|slackbot|discordbot|twitterbot|linkedinbot|applebot|ahrefs|semrush|mj12bot|dotbot|petalbot|bytespider|gptbot|claudebot|oai-searchbot|perplexitybot|meta-externalagent|headlesschrome|playwright|puppeteer|lighthouse|gtmetrix|pingdom|uptimerobot|curl\/|wget\/|python-requests|go-http-client|node-fetch|undici/i;

function isBotUserAgent(ua: string): boolean {
  const trimmed = ua.trim();
  return !trimmed || BOT_UA_PATTERN.test(trimmed);
}

function parseSourceHost(referer: string): string {
  if (!referer) return 'direct';
  try {
    return new URL(referer).hostname || 'direct';
  } catch {
    return 'direct';
  }
}

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (raw.length > 4096) {
      return NextResponse.json({ error: 'Payload too large.' }, { status: 413 });
    }
    const body = JSON.parse(raw) as {
      url?: string;
      internal?: boolean;
      studioTest?: boolean;
      fresh?: boolean;
      ref?: string;
      autoRun?: boolean;
    };
    const target = String(body?.url || '').trim();
    if (!target) {
      return NextResponse.json({ error: 'Please provide a store domain or URL.' }, { status: 400 });
    }

    const userAgent = request.headers.get('user-agent') || '';
    const referer = request.headers.get('referer') || '';
    const refTag = typeof body?.ref === 'string' && body.ref.trim() ? body.ref.trim().slice(0, 80) : undefined;
    const isInternal =
      Boolean(body?.internal) ||
      Boolean(body?.studioTest) ||
      request.headers.get('x-cartspec-internal') === '1';
    const isBot = !isInternal && isBotUserAgent(userAgent);
    const isAutoRun = Boolean(body?.autoRun);
    if (!isInternal) {
      const rateCheck = auditIpLimiter.check(extractClientIp(request));
      if (!rateCheck.allowed) {
        return NextResponse.json(
          { error: 'Rate limit exceeded. Please wait a moment and try again.', retryAfterSec: rateCheck.retryAfterSec },
          { status: 429, headers: { 'Retry-After': String(rateCheck.retryAfterSec) } },
        );
      }
    }

    const cacheKey = normalizeStoreUrl(target).hostname;
    if (!body?.fresh) {
      const cachedReport = auditReportCache.get(cacheKey);
      if (cachedReport) {
        return NextResponse.json(
          { ok: true, report: cachedReport, cached: true },
          { headers: { 'X-CartSpec-Cache': 'HIT' } },
        );
      }
    }

    const report = await auditStorefront(target);
    auditReportCache.set(cacheKey, report);

    try {
      const prefix = isInternal
        ? 'cartspec-audits/internal'
        : isBot
          ? 'cartspec-audits/bot'
          : isAutoRun && !refTag
            ? 'cartspec-audits/autorun'
            : 'cartspec-audits/external';
      await savePrivateRecord(prefix, {
        domain: report.domain,
        platform: report.platform,
        score: report.score,
        grade: report.grade,
        criticalIssuesCount: report.prioritizedFixes.filter((f) => f.severity === 'critical').length,
        durationMs: report.durationMs,
        internal: isInternal,
        bot: isBot,
        autoRun: isAutoRun,
        sourceHost: parseSourceHost(referer),
        ...(refTag ? { ref: refTag } : {}),
      });
    } catch {
      // Telemetry failures must never block live user audit responses
    }

    return NextResponse.json(
      { ok: true, report, cached: false },
      { headers: { 'X-CartSpec-Cache': 'MISS' } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to audit storefront.';
    const isClientError =
      msg.includes('Blocked non-public') ||
      msg.includes('Invalid URL') ||
      msg.includes('Only http') ||
      msg.includes('Please enter');
    return NextResponse.json({ error: msg }, { status: isClientError ? 400 : 422 });
  }
}
