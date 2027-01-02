import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/lib/apiWallet';
import { listPullZones } from '@/lib/providers/bunny';
import { listE2ENodes } from '@/lib/providers/e2e';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ProbeResult = {
  ok: boolean;
  status: 'connected' | 'failed';
  checked_at: string;
  details?: Record<string, number>;
  error?: string;
};

function failed(error: unknown): ProbeResult {
  // Do not return upstream response bodies or credentials to the browser.
  const message = error instanceof Error ? error.message : '';
  const safeMessage = /missing.*env|not configured/i.test(message)
    ? 'Required provider environment variables are missing.'
    : 'Provider API request failed. Check server logs for the detailed error.';
  return { ok: false, status: 'failed', checked_at: new Date().toISOString(), error: safeMessage };
}

export async function GET(req: Request) {
  const authGate = await requireInteractiveUser(req);
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const probes = await Promise.allSettled([
    listPullZones(),
    listE2ENodes(),
    (async () => {
      const apiKey = process.env.OPENROUTER_API_KEY?.trim();
      if (!apiKey) throw new Error('OPENROUTER_API_KEY is not configured');
      const response = await fetch('https://openrouter.ai/api/v1/models', {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error(`OpenRouter API returned HTTP ${response.status}`);
      const payload = await response.json().catch(() => ({})) as { data?: unknown[] };
      return Array.isArray(payload.data) ? payload.data.length : 0;
    })(),
  ]);

  const [bunny, e2e, openrouter] = probes;
  const results: Record<string, ProbeResult> = {
    bunny_cdn: bunny.status === 'fulfilled'
      ? { ok: true, status: 'connected', checked_at: new Date().toISOString(), details: { pull_zones: bunny.value.length } }
      : failed(bunny.reason),
    e2e_networks: e2e.status === 'fulfilled'
      ? { ok: true, status: 'connected', checked_at: new Date().toISOString(), details: { nodes: e2e.value.length } }
      : failed(e2e.reason),
    openrouter_ai: openrouter.status === 'fulfilled'
      ? { ok: true, status: 'connected', checked_at: new Date().toISOString(), details: { models: openrouter.value } }
      : failed(openrouter.reason),
  };

  const allConnected = Object.values(results).every((result) => result.ok);
  return NextResponse.json(
    { ok: allConnected, providers: results, checked_at: new Date().toISOString() },
    { status: 200, headers: { 'Cache-Control': 'private, no-store' } }
  );
}
