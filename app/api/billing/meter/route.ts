import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServiceRoleClient, requireInteractiveUser } from '@/lib/apiWallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function runUserMetering(supabase: SupabaseClient, userId: string, cycleIso: string) {
  const { data, error } = await supabase.rpc('run_postpaid_hourly_metering', {
    p_user_id: userId,
    p_cycle_start: cycleIso,
  });
  if (error || !data) throw error || new Error('Postpaid metering RPC failed.');
  return {
    amount: Number(data.amount ?? 0),
    resource_count: Number(data.resource_count ?? 0),
    outstanding: Number(data.outstanding ?? 0),
    credit_limit: Number(data.credit_limit ?? 0),
    credit_limit_reached: Boolean(data.credit_limit_reached),
    already_processed: Boolean(data.already_processed),
    account_status: String(data.account_status ?? 'active'),
  };
}

function currentHour(): string {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours())).toISOString();
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) return NextResponse.json({ error: 'Scheduled metering is not configured.' }, { status: 503 });

  const supplied = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Billing persistence is not configured.' }, { status: 503 });

  const { data: resources, error } = await supabase
    .from('resources')
    .select('user_id')
    .eq('status', 'running')
    .gt('hourly_rate', 0)
    .not('external_id', 'is', null);
  if (error) {
    console.error('Postpaid resource lookup failed.', error);
    return NextResponse.json({ error: 'Could not load billable resources.' }, { status: 503 });
  }

  const userIds = Array.from(new Set((resources || []).map((r) => String(r.user_id)).filter(Boolean)));
  const cycleIso = currentHour();
  const results = await Promise.all(userIds.map(async (userId) => {
    try {
      return { user_id: userId, ...(await runUserMetering(supabase, userId, cycleIso)) };
    } catch (err) {
      console.error('Postpaid metering failed.', { userId, err });
      return { user_id: userId, error: 'Metering cycle failed.' };
    }
  }));

  return NextResponse.json({
    billing_mode: 'postpaid',
    cycle_start: cycleIso,
    processed_users: results.length,
    results,
  }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const authGate = await requireInteractiveUser(request);
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Billing persistence is not configured.' }, { status: 503 });
  }

  try {
    const data = await runUserMetering(authGate.supabase, authGate.userId, currentHour());
    return NextResponse.json({ billing_mode: 'postpaid', ...data }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Postpaid usage metering failed.', error);
    return NextResponse.json({ error: 'Could not complete the usage metering cycle.' }, { status: 503 });
  }
}
