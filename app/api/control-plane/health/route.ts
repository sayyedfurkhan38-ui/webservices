import { NextResponse } from 'next/server';
import { getResilientSupabaseClient } from '@/lib/consoleDb';
import { isControlPlaneTokenConfigured, verifyControlPlaneToken } from '@/lib/controlPlane';
import { getE2EConfig } from '@/lib/providers/e2e';
import { getR2Credentials } from '@/lib/r2';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  const tokenConfigured = isControlPlaneTokenConfigured();
  const hasAuthHeader = Boolean(request.headers.get('authorization'));

  // Minimal public metadata when unauthenticated; full readiness checks require Bearer token.
  if (!hasAuthHeader) {
    return NextResponse.json({
      ok: true,
      service: 'cws-control-plane',
      mode: 'builtin-nextjs',
      token_configured: tokenConfigured,
    }, { headers });
  }

  const authCheck = verifyControlPlaneToken(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status, headers });
  }

  let supabaseConnected = false;
  const supabase = getResilientSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from('resources').select('id').limit(1);
    supabaseConnected = !error;
  }

  return NextResponse.json({
    ok: true,
    service: 'cws-control-plane',
    mode: 'builtin-nextjs',
    supabase_connected: supabaseConnected,
    providers_configured: {
      e2e_networks: Boolean(getE2EConfig()),
      cloudflare_r2: Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim() && (process.env.CLOUDFLARE_API_TOKEN?.trim() || getR2Credentials())),
      bunny_cdn: Boolean(process.env.BUNNY_API_KEY?.trim()),
      neon_postgres: Boolean(process.env.NEON_API_KEY?.trim()),
      upstash_redis: Boolean(process.env.UPSTASH_EMAIL?.trim() && process.env.UPSTASH_API_KEY?.trim()),
      openrouter_ai: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
      resend_email: Boolean(process.env.RESEND_API_KEY?.trim() && process.env.RESEND_FROM_EMAIL?.trim()),
    },
    checked_at: new Date().toISOString(),
  }, { headers });
}
