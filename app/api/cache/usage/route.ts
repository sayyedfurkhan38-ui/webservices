import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { appendAuditLogResilient, getResourceResilient, recordUsageResilient } from '@/lib/consoleDb';
import { getUpstashDatabaseStats } from '@/lib/providers/upstash';
import { isProviderError } from '@/lib/providers/http';
import {
  calculateGst,
  REDIS_COMMANDS_PER_100K_RATE,
  REDIS_PER_COMMAND_RATE,
} from '@/lib/pricing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function getUtcMonthWindow() {
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const monthKey = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthStartIso = new Date(Date.UTC(year, month, 1, 0, 0, 0)).toISOString();
  return { monthKey, monthStartIso };
}

function mapProviderFailure(error: unknown, fallback: string) {
  if (isProviderError(error)) {
    return NextResponse.json(
      { error: error.message, provider: error.provider, missing: error.missingEnv },
      { status: error.status }
    );
  }
  return NextResponse.json({ error: fallback }, { status: 502 });
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cache:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const resourceId = new URL(req.url).searchParams.get('resource_id')?.trim();
  if (!resourceId) {
    return NextResponse.json({ error: 'resource_id is required.' }, { status: 400 });
  }

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, resourceId);
  if (!resource || resource.kind !== 'cache') {
    return NextResponse.json({ error: 'Cache resource not found.' }, { status: 404 });
  }
  if (!resource.external_id || resource.external_id.startsWith('cws-')) {
    return NextResponse.json({ error: 'Cache resource does not have a verified upstream database ID.' }, { status: 409 });
  }

  try {
    const stats = await getUpstashDatabaseStats(resource.external_id);
    const commands = Math.max(0, stats.total_monthly_requests);
    const estimatedExactBase = Number((commands * REDIS_PER_COMMAND_RATE).toFixed(4));
    const gstBreakdown = calculateGst(estimatedExactBase);

    return NextResponse.json(
      {
        resource_id: resource.id,
        resource_name: resource.name,
        stats,
        pricing: {
          billing_model: 'per_100k_commands',
          rate_per_100k_commands_inr: REDIS_COMMANDS_PER_100K_RATE,
          rate_per_command_inr: REDIS_PER_COMMAND_RATE,
          gst_rate: 0.18,
          label: '₹25.00 / 100K commands (+18% GST: ₹29.50)',
        },
        cost: {
          estimated_base_exact_inr: estimatedExactBase,
          estimated_base_inr: gstBreakdown.base,
          estimated_gst_inr: gstBreakdown.gst,
          estimated_total_inr: gstBreakdown.total,
        },
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    return mapProviderFailure(error, 'Could not fetch Redis command usage statistics.');
  }
}

export async function POST(req: Request) {
  let body: { resource_id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const authGate = await requireAuthenticatedUser(req, 'cache:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const resourceId = typeof body.resource_id === 'string' ? body.resource_id.trim() : '';
  if (!resourceId) {
    return NextResponse.json({ error: 'resource_id is required.' }, { status: 400 });
  }

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, resourceId);
  if (!resource || resource.kind !== 'cache') {
    return NextResponse.json({ error: 'Cache resource not found.' }, { status: 404 });
  }
  if (!resource.external_id || resource.external_id.startsWith('cws-')) {
    return NextResponse.json({ error: 'Cache resource does not have a verified upstream database ID.' }, { status: 409 });
  }

  let stats;
  try {
    stats = await getUpstashDatabaseStats(resource.external_id);
  } catch (error) {
    return mapProviderFailure(error, 'Could not fetch Redis command usage statistics for metering.');
  }

  const totalCommands = Math.max(0, Math.floor(stats.total_monthly_requests));
  const { monthKey, monthStartIso } = getUtcMonthWindow();

  let alreadyBilledCommands = 0;
  if (authGate.supabase) {
    const { data: rows, error } = await authGate.supabase
      .from('usage_records')
      .select('quantity')
      .eq('user_id', authGate.userId)
      .eq('resource_id', resource.id)
      .eq('service', 'cache')
      .eq('unit', 'commands')
      .gte('created_at', monthStartIso);

    if (!error && Array.isArray(rows)) {
      alreadyBilledCommands = rows.reduce((sum, row) => sum + (Number(row.quantity) || 0), 0);
    }
  }

  const deltaCommands = Math.max(0, totalCommands - alreadyBilledCommands);
  const deltaAmountInr = Number((deltaCommands * REDIS_PER_COMMAND_RATE).toFixed(2));

  if (deltaCommands <= 0 || deltaAmountInr < 0.01) {
    return NextResponse.json({
      ok: true,
      metered: false,
      month: monthKey,
      total_monthly_requests: totalCommands,
      already_billed_commands: alreadyBilledCommands,
      delta_commands: deltaCommands,
      charged_inr: 0,
      message: 'No new billable Redis command delta (minimum charge ₹0.01).',
    });
  }

  try {
    const charge = await recordUsageResilient(authGate.supabase, authGate.userId, {
      amount: deltaAmountInr,
      description: `CWS Managed Redis ${resource.name}: ${deltaCommands.toLocaleString('en-IN')} commands @ ₹25/100K (${monthKey})`,
      service: 'cache',
      quantity: deltaCommands,
      unit: 'commands',
      resource_id: resource.id,
      idempotency_key: `redis:${resource.id}:${monthKey}:${totalCommands}`,
    });

    if (!charge.already_processed) {
      await appendAuditLogResilient(
        authGate.supabase,
        authGate.userId,
        'meter',
        'cache',
        resource.id,
        `Metered ${deltaCommands} Redis commands (₹${deltaAmountInr.toFixed(2)}) for ${resource.name}`
      );
    }

    const gst = calculateGst(deltaAmountInr);
    return NextResponse.json({
      ok: true,
      metered: !charge.already_processed,
      already_processed: Boolean(charge.already_processed),
      month: monthKey,
      total_monthly_requests: totalCommands,
      already_billed_commands: alreadyBilledCommands,
      delta_commands: deltaCommands,
      charged_base_inr: gst.base,
      gst_inr: gst.gst,
      total_with_gst_inr: gst.total,
      wallet_balance: charge.balance,
      auto_paused: charge.auto_paused,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Could not record Redis command usage charge.' },
      { status: 500 }
    );
  }
}
