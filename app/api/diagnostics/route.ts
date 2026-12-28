import { NextResponse } from 'next/server';
import { getServiceRoleClient, requireInteractiveUser } from '@/lib/apiWallet';
import { getR2Credentials, requestR2 } from '@/lib/r2';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ProbeStatus = 'verified' | 'unavailable' | 'not_configured';

interface ProbeResult {
  id: string;
  name: string;
  status: ProbeStatus;
  detail: string;
}

async function probe(
  id: string,
  name: string,
  configured: boolean,
  run: () => Promise<{ ok: boolean; detail: string }>
): Promise<ProbeResult> {
  if (!configured) return { id, name, status: 'not_configured', detail: 'Provider credentials are not configured.' };
  try {
    const result = await run();
    return { id, name, status: result.ok ? 'verified' : 'unavailable', detail: result.detail };
  } catch {
    return { id, name, status: 'unavailable', detail: 'Live provider request failed.' };
  }
}

async function providerGet(url: string, headers: HeadersInit) {
  const response = await fetch(url, {
    method: 'GET',
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(7000),
  });
  return { ok: response.ok, detail: `HTTP ${response.status}` };
}

export async function POST() {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const { userId } = authGate;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const razorpayKey = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const razorpaySecret = process.env.RAZORPAY_KEY_SECRET;
  const computeConfigured = Boolean(
    process.env.E2E_API_KEY?.trim() && process.env.E2E_API_TOKEN?.trim() && process.env.E2E_PROJECT_ID?.trim()
  );
  const cloudflareAccount = process.env.CLOUDFLARE_ACCOUNT_ID;
  const cloudflareToken = process.env.CLOUDFLARE_API_TOKEN;
  const r2Credentials = getR2Credentials();
  const bunnyKey = process.env.BUNNY_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const neonKey = process.env.NEON_API_KEY;
  const upstashKey = process.env.UPSTASH_API_KEY;
  const upstashEmail = process.env.UPSTASH_EMAIL;
  const resendKey = process.env.RESEND_API_KEY;
  const resendFrom = process.env.RESEND_FROM_EMAIL;

  const checks = await Promise.all([
    probe('control-plane-db', 'Supabase Control Plane Database', Boolean(supabaseUrl && supabaseKey), async () => {
      const supabase = getServiceRoleClient();
      if (!supabase) return { ok: false, detail: 'Managed data service could not be initialized.' };
      const { error } = await supabase.from('profiles').select('id').eq('id', userId).maybeSingle();
      return { ok: !error, detail: error ? 'Database query failed.' : 'Live profile query succeeded.' };
    }),
    probe('managed-sql', 'Neon PostgreSQL', Boolean(neonKey), async () =>
      providerGet('https://console.neon.tech/api/v2/projects?limit=1', { Authorization: `Bearer ${neonKey}` })),
    probe('managed-cache', 'Upstash Redis', Boolean(upstashKey && upstashEmail), async () =>
      providerGet('https://api.upstash.com/v2/redis/databases', {
        Authorization: `Basic ${Buffer.from(`${upstashEmail}:${upstashKey}`).toString('base64')}`,
      })),
    probe('razorpay', 'Razorpay Order API', Boolean(razorpayKey && razorpaySecret), async () =>
      providerGet('https://api.razorpay.com/v1/orders?count=1', {
        Authorization: `Basic ${Buffer.from(`${razorpayKey}:${razorpaySecret}`).toString('base64')}`,
      })),
    probe('compute', 'E2E Networks Compute & GPU Fabric', computeConfigured, async () => {
      const params = new URLSearchParams({
        apikey: process.env.E2E_API_KEY!.trim(),
        project_id: process.env.E2E_PROJECT_ID!.trim(),
        location: (process.env.E2E_LOCATION || 'Delhi').trim(),
      });
      return providerGet(`https://api.e2enetworks.com/myaccount/api/v1/nodes/?${params.toString()}`, {
        Authorization: `Bearer ${process.env.E2E_API_TOKEN!.trim()}`,
      });
    }),
    probe('storage', 'CWS S3 Object Storage Core', Boolean(cloudflareAccount && (r2Credentials || cloudflareToken)), async () => {
      if (r2Credentials) {
        const response = await requestR2(cloudflareAccount!, r2Credentials, 'GET');
        return { ok: response.ok, detail: `HTTP ${response.status}` };
      }
      const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cloudflareAccount}/r2/buckets`, {
        headers: { Authorization: `Bearer ${cloudflareToken}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(7000),
      });
      const result = await response.json().catch(() => ({}));
      return { ok: response.ok && result.success === true, detail: `HTTP ${response.status}` };
    }),
    probe('cdn', 'CWS Global Edge CDN', Boolean(bunnyKey), async () =>
      providerGet('https://api.bunny.net/pullzone?page=1&perPage=1', { AccessKey: bunnyKey! })),
    probe('ai', 'CWS AI Inference Engine', Boolean(openRouterKey), async () =>
      providerGet('https://openrouter.ai/api/v1/key', { Authorization: `Bearer ${openRouterKey}` })),
    probe('messaging', 'CWS Enterprise Messaging & Control Plane', Boolean(resendKey && resendFrom), async () =>
      providerGet('https://api.resend.com/domains', { Authorization: `Bearer ${resendKey}` })),
  ]);

  return NextResponse.json({ checks, checked_at: new Date().toISOString() }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}