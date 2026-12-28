import { NextResponse } from 'next/server';
import { getResilientSupabaseClient } from '@/lib/consoleDb';
import { getR2Credentials } from '@/lib/r2';

export const dynamic = 'force-dynamic';

type CheckStatus = 'reachable' | 'configured_unverified' | 'unavailable' | 'not_configured';

interface ServiceCheck {
  id: string;
  name: string;
  status: CheckStatus;
}

function serviceState(id: string, name: string, configured: boolean): ServiceCheck {
  return { id, name, status: configured ? 'configured_unverified' : 'not_configured' };
}

async function probeService(
  id: string,
  name: string,
  configured: boolean,
  probe: () => Promise<boolean>
): Promise<ServiceCheck> {
  if (!configured) return { id, name, status: 'not_configured' };
  try {
    return { id, name, status: await probe() ? 'reachable' : 'unavailable' };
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
  const bunnyKey = process.env.BUNNY_API_KEY;
  const openRouterKey = process.env.OPENROUTER_API_KEY;
  const razorpayKey = process.env.RAZORPAY_KEY_ID || process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
  const razorpaySecret = process.env.RAZORPAY_KEY_SECRET;

  const checks = await Promise.all([
    serviceState('compute', 'CWS Compute & GPU Fabric', Boolean(process.env.E2E_API_TOKEN)),
    serviceState('storage', 'CWS S3 Object Storage Core', Boolean(
      process.env.CLOUDFLARE_ACCOUNT_ID && (process.env.CLOUDFLARE_API_TOKEN || getR2Credentials())
    )),
    probeService('cdn', 'CWS Global Edge CDN', Boolean(bunnyKey), async () =>
      requireOk('https://api.bunny.net/pullzone?page=1&perPage=1', { AccessKey: bunnyKey! })),
    probeService('ai', 'CWS AI Inference Engine', Boolean(openRouterKey), async () =>
      requireOk('https://openrouter.ai/api/v1/key', { Authorization: `Bearer ${openRouterKey}` })),
    serviceState('managed-sql', 'CWS Managed SQL Engine', Boolean(process.env.NEON_API_KEY)),
    serviceState('managed-cache', 'CWS Managed Cache Engine', Boolean(
      process.env.UPSTASH_API_KEY && process.env.UPSTASH_EMAIL
    )),
    serviceState('messaging', 'CWS Enterprise Messaging', Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL)),
    probeService('payments', 'CWS Wallet Payments', Boolean(razorpayKey && razorpaySecret), async () =>
      requireOk('https://api.razorpay.com/v1/orders?count=1', {
        Authorization: `Basic ${Buffer.from(`${razorpayKey}:${razorpaySecret}`).toString('base64')}`,
      })),
    probeService('control-plane', 'CWS Control Plane & DB', Boolean(
      process.env.NEXT_PUBLIC_SUPABASE_URL && (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY)
    ), async () => {
      const db = getResilientSupabaseClient();
      if (!db) return false;
      const { error } = await db.from('profiles').select('id').limit(1);
      return !error;
    }),
  ]);

  return NextResponse.json({ checks, scope: 'read_only_connectivity' }, { headers: { 'Cache-Control': 'no-store' } });
}
