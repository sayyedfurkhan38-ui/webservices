import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { E2EComputeAdapter } from '@/lib/providers/e2e-compute-adapter';
import { CloudflareR2Adapter } from '@/lib/providers/cloudflare-r2-adapter';
import { NeonPostgresAdapter } from '@/lib/providers/neon-adapter';
import { BunnyCdnAdapter } from '@/lib/providers/bunny-cdn-adapter';

/**
 * Read-only provider connectivity probe.
 * A successful probe means credentials/API access work; it does NOT mean every
 * catalog service is provisionable or that SKU/billing/E2E workflows are ready.
 * OpenRouter uses its free models-list endpoint; no inference or usage charge.
 */
export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'providers:read');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const checks = await Promise.all([
    probe('E2E Networks', () => new E2EComputeAdapter().list()),
    probe('Cloudflare R2', () => new CloudflareR2Adapter().list()),
    probe('Neon PostgreSQL', () => new NeonPostgresAdapter().list()),
    probe('Bunny CDN', () => new BunnyCdnAdapter().list()),
    probe('OpenRouter', async () => {
      const response = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${process.env.OPENROUTER_API_KEY || ''}` },
        cache: 'no-store', signal: AbortSignal.timeout(12000),
      });
      const body = await response.json().catch(() => ({}));
      return response.ok && Array.isArray(body.data)
        ? { ok: true }
        : { ok: false, error: { message: body?.error?.message || `OpenRouter returned HTTP ${response.status}` } };
    }),
  ]);

  return NextResponse.json({
    checked_at: new Date().toISOString(),
    kind: 'provider-connectivity',
    note: 'Provider access only; this does not certify all 187 catalog services or run provisioning.',
    providers: checks,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

async function probe(name: string, check: () => Promise<{ ok: boolean; data?: unknown; error?: { message?: string } }>) {
  const started = Date.now();
  try {
    const result = await check();
    return {
      provider: name,
      connected: result.ok,
      latency_ms: Date.now() - started,
      detail: result.ok ? 'API accepted read/connectivity request' : result.error?.message || 'Provider API check failed',
    };
  } catch (error) {
    return {
      provider: name,
      connected: false,
      latency_ms: Date.now() - started,
      detail: error instanceof Error ? error.message : 'Provider check failed',
    };
  }
}
