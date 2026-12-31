import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServiceRoleClient, requireInteractiveUser } from '@/lib/apiWallet';
import { normalizeResource } from '@/lib/consoleDb';
import { executeResourceAction } from '@/lib/controlPlane';

export const runtime = 'nodejs';

interface MeterResourceRow {
  id: string;
  user_id: string;
  name: string;
  kind: string;
  region?: string | null;
  size?: string | null;
  hourly_rate?: number | null;
  status?: string | null;
  external_id: string | null;
  status_detail: string | null;
  created_at?: string | null;
}

async function runUserMetering(
  supabase: SupabaseClient,
  userId: string,
  cycleIso: string
): Promise<{
  amount: number;
  resource_count: number;
  balance: number;
  already_processed: boolean;
  cycles_run?: number;
  auto_paused?: boolean;
}> {
  // Prefer catch-up RPC so daily cron or manual billing checks accurately bill all missed hours.
  const catchup = await supabase.rpc('run_catchup_metering', {
    p_user_id: userId,
    p_max_hours: 72,
  });
  if (!catchup.error && catchup.data) {
    return {
      amount: Number(catchup.data.amount ?? 0),
      resource_count: Number(catchup.data.cycles_run ?? 0),
      balance: Number(catchup.data.balance ?? 0),
      already_processed: Number(catchup.data.cycles_run ?? 0) === 0,
      cycles_run: Number(catchup.data.cycles_run ?? 0),
      auto_paused: Boolean(catchup.data.auto_paused),
    };
  }

  // Fallback to single-hour RPC if forward migration 20261229100000 hasn't been applied yet.
  const { data, error } = await supabase.rpc('run_hourly_metering', {
    p_user_id: userId,
    p_cycle_start: cycleIso,
  });
  if (error || !data) {
    throw error || new Error('Metering RPC failed.');
  }
  return {
    amount: Number(data.amount ?? 0),
    resource_count: Number(data.resource_count ?? 0),
    balance: Number(data.balance ?? 0),
    already_processed: Boolean(data.already_processed),
    auto_paused: Boolean(data.auto_paused ?? Number(data.balance ?? 0) <= 0),
  };
}

async function stopResourceViaControlPlane(
  supabase: SupabaseClient,
  userId: string,
  resource: MeterResourceRow,
  cycleIso: string
): Promise<boolean> {
  if (!['compute', 'gpu'].includes(resource.kind)) {
    return false;
  }

  const externalControlPlane = process.env.CWS_CONTROL_PLANE_URL?.trim().replace(/\/+$/, '');
  const controlToken = process.env.CWS_CONTROL_PLANE_TOKEN?.trim();

  let stopped = false;
  if (externalControlPlane && controlToken && resource.external_id) {
    try {
      const response = await fetch(
        `${externalControlPlane}/v1/resources/${encodeURIComponent(resource.external_id)}/actions`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${controlToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ action: 'stop', reason: `Wallet auto-stop at ${cycleIso}` }),
          cache: 'no-store',
          signal: AbortSignal.timeout(10_000),
        }
      );
      const payload = await response.json().catch(() => ({})) as { ok?: unknown; status?: unknown; confirmed?: unknown };
      stopped = response.ok && payload.ok === true && payload.status === 'paused';
    } catch {
      stopped = false;
    }
  } else {
    const normalized = normalizeResource(resource as unknown as Record<string, unknown>);
    const result = await executeResourceAction(supabase, userId, normalized, 'stop', {
      actor: 'control_plane',
      reason: `Wallet auto-stop at ${cycleIso}`,
    });
    stopped =
      result.status >= 200 &&
      result.status < 300 &&
      result.body.ok === true &&
      result.body.status === 'paused' &&
      result.body.confirmed === true;
  }

  if (!stopped) return false;

  const { error: saveError } = await supabase
    .from('resources')
    .update({ status_detail: `${resource.status_detail || ''} · Wallet auto-stop confirmed at ${cycleIso}`.trim() })
    .eq('id', resource.id)
    .eq('user_id', userId);
  return !saveError;
}

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'Scheduled metering is not configured.' }, { status: 503 });
  }

  const supplied = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Metering persistence is not configured.' }, { status: 503 });

  const { data: runningResources, error: resourcesError } = await supabase
    .from('resources')
    .select('id, user_id, name, kind, region, size, hourly_rate, status, external_id, status_detail, created_at')
    .eq('status', 'running')
    .gt('hourly_rate', 0)
    .not('external_id', 'is', null);
  if (resourcesError) {
    console.error('Scheduled metering resource lookup failed.', resourcesError);
    return NextResponse.json({ error: 'Could not load running resources.' }, { status: 503 });
  }

  const cycleStart = new Date();
  cycleStart.setUTCMinutes(0, 0, 0);
  const cycleIso = cycleStart.toISOString();
  const resourcesByUser = new Map<string, MeterResourceRow[]>();
  for (const resource of (runningResources || []) as MeterResourceRow[]) {
    const extId = (resource.external_id || '').trim();
    const detail = (resource.status_detail || '').toLowerCase();
    // Never meter placeholder, unprovisioned, or sandbox/test-launch records.
    if (!extId || extId.startsWith('cws-') || detail.includes('sandbox') || detail.includes('test-launch')) {
      continue;
    }
    const userResources = resourcesByUser.get(resource.user_id) || [];
    userResources.push(resource);
    resourcesByUser.set(resource.user_id, userResources);
  }

  const results = await Promise.all(Array.from(resourcesByUser.entries()).map(async ([userId, resources]) => {
    try {
      const data = await runUserMetering(supabase, userId, cycleIso);
      const stopFailures: string[] = [];
      if (data.balance <= 0) {
        for (const resource of resources) {
          if (!['compute', 'gpu', 'database'].includes(resource.kind)) continue;
          const ok = await stopResourceViaControlPlane(supabase, userId, resource, cycleIso);
          if (!ok) stopFailures.push(resource.id);
        }
      }
      return {
        user_id: userId,
        amount: data.amount,
        resource_count: data.resource_count,
        balance: data.balance,
        already_processed: data.already_processed,
        cycles_run: data.cycles_run,
        stop_failures: stopFailures,
      };
    } catch (error) {
      console.error('Scheduled wallet metering failed.', { userId, error });
      return { user_id: userId, error: 'Metering cycle failed.', stop_failures: [] };
    }
  }));

  const processedUsers = new Set(results.map((result) => result.user_id));
  const { data: zeroBalanceWallets, error: walletsError } = await supabase
    .from('wallet')
    .select('user_id')
    .lte('balance', 0);
  const retryStopFailures: string[] = [];
  if (walletsError) {
    console.error('Could not load zero-balance wallets for stop retries.', walletsError);
    retryStopFailures.push('wallet_lookup');
  } else {
    const retryUsers = (zeroBalanceWallets || []).filter((wallet) => !processedUsers.has(wallet.user_id));
    await Promise.all(retryUsers.map(async ({ user_id: userId }) => {
      const { data: pausedResources, error } = await supabase
        .from('resources')
        .select('id, user_id, name, kind, region, size, hourly_rate, status, external_id, status_detail, created_at')
        .eq('user_id', userId)
        .eq('status', 'paused')
        .in('kind', ['compute', 'gpu', 'database']);
      if (error) {
        retryStopFailures.push(userId);
        return;
      }

      for (const resource of (pausedResources || []) as MeterResourceRow[]) {
        if ((resource.status_detail || '').includes('Wallet auto-stop confirmed at ')) continue;
        const ok = await stopResourceViaControlPlane(supabase, userId, resource, cycleIso);
        if (!ok) retryStopFailures.push(resource.id);
      }
    }));
  }

  return NextResponse.json({
    cycle_start: cycleIso,
    control_plane_mode: process.env.CWS_CONTROL_PLANE_URL?.trim() ? 'external' : 'builtin-nextjs',
    processed_users: results.length,
    results,
    retry_stop_failures: retryStopFailures,
  }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: Request) {
  const authGate = await requireInteractiveUser(request);
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const supabase = authGate.supabase;
  if (!supabase) {
    return NextResponse.json({ error: 'Wallet persistence is not configured.' }, { status: 503 });
  }

  try {
    const now = new Date();
    const cycleStart = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours()
    ));
    const cycleIso = cycleStart.toISOString();
    const data = await runUserMetering(supabase, authGate.userId, cycleIso);

    return NextResponse.json({ ...data, cycle_start: cycleIso }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Wallet metering failed.', error);
    return NextResponse.json({ error: 'Could not complete the metering cycle.' }, { status: 503 });
  }
}