import { timingSafeEqual } from 'crypto';
import { auth, currentUser } from '@clerk/nextjs/server';
import { NextResponse } from 'next/server';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getServiceRoleClient } from '@/lib/apiWallet';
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

async function stopResourceViaControlPlane(
  supabase: SupabaseClient,
  userId: string,
  resource: MeterResourceRow,
  cycleIso: string
): Promise<boolean> {
  if (!['compute', 'gpu'].includes(resource.kind)) {
    // Only E2E compute/GPU resources have a provider-side stop API; database/cache cannot be power-stopped here.
    return false;
  }

  const externalControlPlane = process.env.CWS_CONTROL_PLANE_URL?.trim().replace(/\/+$/, '');
  const controlToken = process.env.CWS_CONTROL_PLANE_TOKEN?.trim();

  // If an explicit external control-plane URL + token are configured, forward there;
  // otherwise run the built-in Next.js control plane directly in-process (no separate server required).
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
    .gt('hourly_rate', 0);
  if (resourcesError) {
    console.error('Scheduled metering resource lookup failed.', resourcesError);
    return NextResponse.json({ error: 'Could not load running resources.' }, { status: 503 });
  }

  const cycleStart = new Date();
  cycleStart.setUTCMinutes(0, 0, 0);
  const cycleIso = cycleStart.toISOString();
  const resourcesByUser = new Map<string, MeterResourceRow[]>();
  for (const resource of (runningResources || []) as MeterResourceRow[]) {
    const userResources = resourcesByUser.get(resource.user_id) || [];
    userResources.push(resource);
    resourcesByUser.set(resource.user_id, userResources);
  }

  const results = await Promise.all(Array.from(resourcesByUser.entries()).map(async ([userId, resources]) => {
    const { data, error } = await supabase.rpc('run_hourly_metering', {
      p_user_id: userId,
      p_cycle_start: cycleIso,
    });
    if (error || !data) {
      console.error('Scheduled hourly wallet metering failed.', { userId, error });
      return { user_id: userId, error: 'Metering cycle failed.', stop_failures: [] };
    }

    const stopFailures: string[] = [];
    if (Number(data.balance) <= 0) {
      for (const resource of resources) {
        if (!['compute', 'gpu', 'database'].includes(resource.kind)) continue;
        const ok = await stopResourceViaControlPlane(supabase, userId, resource, cycleIso);
        if (!ok) stopFailures.push(resource.id);
      }
    }

    return {
      user_id: userId,
      amount: Number(data.amount),
      resource_count: Number(data.resource_count),
      balance: Number(data.balance),
      already_processed: Boolean(data.already_processed),
      stop_failures: stopFailures,
    };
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

export async function POST() {
  let userId: string | null;
  try {
    ({ userId } = await auth());
  } catch {
    return NextResponse.json({ error: 'Signed-in console session required.' }, { status: 401 });
  }
  if (!userId) return NextResponse.json({ error: 'Signed-in console session required.' }, { status: 401 });

  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Wallet persistence is not configured.' }, { status: 503 });

  try {
    const user = await currentUser();
    if (!user || user.id !== userId) {
      return NextResponse.json({ error: 'Signed-in console session required.' }, { status: 401 });
    }
    const fullName = user.fullName || [user.firstName, user.lastName].filter(Boolean).join(' ') || 'CrunchWebServices Admin';
    const email = user.emailAddresses.find((address) => address.id === user.primaryEmailAddressId)?.emailAddress || '';
    const { error: syncError } = await supabase.rpc('sync_clerk_profile', {
      p_user_id: userId,
      p_full_name: fullName,
      p_email: email,
    });
    if (syncError) {
      console.error('Metering profile sync failed.', syncError);
      return NextResponse.json({ error: 'Could not synchronize the account wallet.' }, { status: 503 });
    }

    const now = new Date();
    const cycleStart = new Date(Date.UTC(
      now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), now.getUTCHours()
    ));
    const { data, error } = await supabase.rpc('run_hourly_metering', {
      p_user_id: userId,
      p_cycle_start: cycleStart.toISOString(),
    });
    if (error || !data) {
      console.error('Hourly wallet metering failed.', error);
      return NextResponse.json({ error: 'Could not complete the hourly metering cycle.' }, { status: 503 });
    }

    return NextResponse.json({ ...data, cycle_start: cycleStart.toISOString() }, {
      headers: { 'Cache-Control': 'private, no-store' },
    });
  } catch (error) {
    console.error('Hourly wallet metering failed.', error);
    return NextResponse.json({ error: 'Could not complete the hourly metering cycle.' }, { status: 503 });
  }
}