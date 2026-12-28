import { NextResponse } from 'next/server';
import { getResilientSupabaseClient } from '@/lib/consoleDb';
import { listE2ENodes, getE2EConfig } from '@/lib/providers/e2e';
import { listNeonProjects } from '@/lib/providers/neon';
import { listUpstashDatabases } from '@/lib/providers/upstash';
import { getR2Credentials, requestR2 } from '@/lib/r2';

export const dynamic = 'force-dynamic';

type CheckStatus = 'operational' | 'unavailable' | 'not_configured';

interface ServiceCheck {
  id: string;
  name: string;
  status: CheckStatus;
}

async function probeService(
  id: string,
  name: string,
  configured: boolean,
  probe: () => Promise<boolean>
): Promise<ServiceCheck> {
  if (!configured) return { id, name, status: 'not_configured' };
  try {
    return { id, name, status: await probe() ? 'operational' : 'unavailable' };
  } catch {
    return { id, name, status: 'unavailable' };
  }
}

async function requireOk(url: string, headers: HeadersInit) {
  const response = await fetch(url, {
    method: 'GET',
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(6000),
  });
  return response.ok;
}

export async function GET() {
  const e2eConfigured = Boolean(getE2EConfig());
  const cloudflareAccount = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const cloudflareToken = process.env.CLOUDFLARE_API_TOKEN?.trim();
  const r2Credentials = getR2Credentials();
  const bunnyKey = process.env.BUNNY_API_KEY?.trim();
  const openRouterKey = process.env.OPENROUTER_API_KEY?.trim();
  const neonKey = process.env.NEON_API_KEY?.trim();
  const upstashKey = process.env.UPSTASH_API_KEY?.trim();
  const upstashEmail = process.env.UPSTASH_EMAIL?.trim();
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const resendFrom = process.env.RESEND_FROM_EMAIL?.trim();
  const razorpayKey = (process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID)?.trim();
  const razorpaySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

  const checks = await Promise.all([
    probeService('compute', 'E2E Networks Compute & GPU', e2eConfigured, async () => {
      await listE2ENodes();
      return true;
    }),
    probeService('storage', 'Cloudflare R2 Object Storage', Boolean(cloudflareAccount && (r2Credentials || cloudflareToken)), async () => {
      if (r2Credentials) {
        const response = await requestR2(cloudflareAccount!, r2Credentials, 'GET');
        return response.ok;
      }
      const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccount!)}/r2/buckets`, {
        headers: { Authorization: `Bearer ${cloudflareToken}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      });
      const result = await response.json().catch(() => ({}));
      return response.ok && result.success === true;
    }),
    probeService('cdn', 'Bunny.net Edge CDN', Boolean(bunnyKey), async () =>
      requireOk('https://api.bunny.net/pullzone?page=1&perPage=1', { AccessKey: bunnyKey! })),
    probeService('ai', 'OpenRouter AI Inference', Boolean(openRouterKey), async () =>
      requireOk('https://openrouter.ai/api/v1/key', { Authorization: `Bearer ${openRouterKey}` })),
    probeService('managed-sql', 'Neon PostgreSQL', Boolean(neonKey), async () => {
      await listNeonProjects();
      return true;
    }),
    probeService('managed-cache', 'Upstash Redis', Boolean(upstashKey && upstashEmail), async () => {
      await listUpstashDatabases();
      return true;
    }),
    probeService('messaging', 'Resend Transactional Email', Boolean(resendKey && resendFrom), async () =>
      requireOk('https://api.resend.com/domains', { Authorization: `Bearer ${resendKey}` })),
    probeService('payments', 'Razorpay Payments', Boolean(razorpayKey && razorpaySecret), async () =>
      requireOk('https://api.razorpay.com/v1/orders?count=1', {
        Authorization: `Basic ${Buffer.from(`${razorpayKey}:${razorpaySecret}`).toString('base64')}`,
      })),
    probeService('control-plane', 'Supabase Control Plane DB', Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ), async () => {
      const db = getResilientSupabaseClient();
      if (!db) return false;
      const { error } = await db.from('profiles').select('id').limit(1);
      return !error;
    }),
  ]);

  return NextResponse.json({ checks }, { headers: { 'Cache-Control': 'no-store' } });
}
