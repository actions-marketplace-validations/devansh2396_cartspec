import { NextResponse } from 'next/server';
import { savePrivateRecord } from '@/lib/blob-store';
import { createSlidingWindowLimiter, extractClientIp } from '@/lib/request-guard';
import { CONTACT_EMAIL } from '@/lib/site';

export const runtime = 'nodejs';

const leadIpLimiter = createSlidingWindowLimiter({ maxRequests: 10, windowMs: 60_000 });

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (raw.length > 8192) {
      return NextResponse.json({ error: 'Request payload exceeds 8 KB cap.' }, { status: 413 });
    }
    const body = JSON.parse(raw) as {
      email?: string;
      storeUrl?: string;
      plan?: string;
      skuCount?: string;
      ref?: string;
      score?: number;
      companyWebsite?: string;
      internal?: boolean;
    };

    if (body.companyWebsite && String(body.companyWebsite).trim().length > 0) {
      return NextResponse.json({ ok: true, persisted: false, message: 'Request received cleanly.' });
    }

    const email = String(body.email || '').trim().toLowerCase();
    const storeUrl = String(body.storeUrl || '').trim().slice(0, 200);
    const plan = String(body.plan || 'pro').trim().slice(0, 40);
    const skuCount = String(body.skuCount || '').trim().slice(0, 40);
    const ref = String(body.ref || '').trim().toLowerCase().slice(0, 40) || null;
    const score =
      typeof body.score === 'number' && Number.isFinite(body.score)
        ? Math.max(0, Math.min(100, Math.round(body.score)))
        : null;
    const isInternal = Boolean(body.internal) || request.headers.get('x-cartspec-internal') === '1';

    if (!isInternal) {
      const rateCheck = leadIpLimiter.check(extractClientIp(request));
      if (!rateCheck.allowed) {
        return NextResponse.json(
          { error: 'Rate limit exceeded. Please wait a moment before trying again.', retryAfterSec: rateCheck.retryAfterSec },
          { status: 429, headers: { 'Retry-After': String(rateCheck.retryAfterSec) } },
        );
      }
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return NextResponse.json({ error: 'Please enter a valid work or store email.' }, { status: 400 });
    }

    const record = {
      id: `lead_${Date.now()}`,
      email,
      storeUrl,
      plan,
      skuCount,
      ref,
      score,
      internal: isInternal,
      createdAt: new Date().toISOString(),
    };

    const prefix = isInternal ? 'cartspec-leads/internal' : 'cartspec-leads/external';
    const saved = await savePrivateRecord(prefix, record, record.id);

    return NextResponse.json({
      ok: true,
      persisted: saved.stored,
      message: `Founding ${plan.toUpperCase()} onboarding request recorded for ${email}. We will send your full catalog enrichment diff from ${CONTACT_EMAIL}.`,
    });
  } catch {
    return NextResponse.json({ error: 'Could not process request.' }, { status: 400 });
  }
}
