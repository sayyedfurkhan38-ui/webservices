import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { getResilientSupabaseClient } from '@/lib/consoleDb';
import { verifyControlPlaneToken } from '@/lib/controlPlane';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const hasBearer = Boolean(request.headers.get('authorization')?.startsWith('Bearer '));

  if (hasBearer) {
    const tokenCheck = verifyControlPlaneToken(request);
    if (!tokenCheck.ok) {
      // Fall through only if bearer could be a customer API key; let requireAuthenticatedUser check below
      const authGate = await requireAuthenticatedUser(request, 'resources:read');
      if ('response' in authGate) {
        return NextResponse.json({ error: tokenCheck.error }, { status: tokenCheck.status, headers });
      }
      if (!authGate.supabase) {
        return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
      }
      const [jobsRes, healthRes] = await Promise.all([
        authGate.supabase
          .from('provisioning_jobs')
          .select('id, resource_id, provider, operation, status, attempts, last_error, created_at, updated_at')
          .eq('user_id', authGate.userId)
          .order('created_at', { ascending: false })
          .limit(50),
        authGate.supabase
          .from('provider_health_records')
          .select('provider, status, latency_ms, detail, checked_at')
          .order('checked_at', { ascending: false })
          .limit(30),
      ]);
      return NextResponse.json({
        jobs: jobsRes.error ? [] : (jobsRes.data || []),
        jobs_table_ready: !jobsRes.error,
        health_records: healthRes.error ? [] : (healthRes.data || []),
        health_table_ready: !healthRes.error,
      }, { headers });
    }

    const supabase = getResilientSupabaseClient();
    if (!supabase) {
      return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
    }
    const [jobsRes, healthRes] = await Promise.all([
      supabase
        .from('provisioning_jobs')
        .select('id, user_id, resource_id, provider, operation, status, attempts, last_error, created_at, updated_at')
        .order('created_at', { ascending: false })
        .limit(100),
      supabase
        .from('provider_health_records')
        .select('provider, status, latency_ms, detail, checked_at')
        .order('checked_at', { ascending: false })
        .limit(50),
    ]);
    return NextResponse.json({
      jobs: jobsRes.error ? [] : (jobsRes.data || []),
      jobs_table_ready: !jobsRes.error,
      health_records: healthRes.error ? [] : (healthRes.data || []),
      health_table_ready: !healthRes.error,
    }, { headers });
  }

  const authGate = await requireAuthenticatedUser(request, 'resources:read');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  const [jobsRes, healthRes] = await Promise.all([
    authGate.supabase
      .from('provisioning_jobs')
      .select('id, resource_id, provider, operation, status, attempts, last_error, created_at, updated_at')
      .eq('user_id', authGate.userId)
      .order('created_at', { ascending: false })
      .limit(50),
    authGate.supabase
      .from('provider_health_records')
      .select('provider, status, latency_ms, detail, checked_at')
      .order('checked_at', { ascending: false })
      .limit(30),
  ]);

  return NextResponse.json({
    jobs: jobsRes.error ? [] : (jobsRes.data || []),
    jobs_table_ready: !jobsRes.error,
    health_records: healthRes.error ? [] : (healthRes.data || []),
    health_table_ready: !healthRes.error,
  }, { headers });
}
