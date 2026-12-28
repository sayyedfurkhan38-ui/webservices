import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { appendAuditLogResilient } from '@/lib/consoleDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'costs:read');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  const [budgetsRes, usageRes] = await Promise.all([
    authGate.supabase
      .from('budget_alerts')
      .select('id, name, monthly_limit_inr, threshold_percent, notify_email, enabled, last_triggered_at, created_at')
      .eq('user_id', authGate.userId)
      .order('created_at', { ascending: false })
      .limit(50),
    authGate.supabase
      .from('transactions')
      .select('amount')
      .eq('user_id', authGate.userId)
      .eq('type', 'usage')
      .gte('created_at', monthStart),
  ]);

  if (budgetsRes.error) {
    return NextResponse.json({
      budgets: [],
      table_ready: false,
      current_month_spend_inr: 0,
      error: 'Budget alerts table is not migrated yet. Apply supabase/migrations/20261228140000_enterprise_control_plane_and_lifecycle.sql.',
    }, { status: 503, headers });
  }

  const currentSpend = (usageRes.data || []).reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const budgets = (budgetsRes.data || []).map((b) => {
    const limit = Number(b.monthly_limit_inr || 0);
    const pct = limit > 0 ? Math.min(999, Math.round((currentSpend / limit) * 100)) : 0;
    return {
      ...b,
      monthly_limit_inr: limit,
      utilization_percent: pct,
      exceeded_threshold: Boolean(b.enabled && pct >= Number(b.threshold_percent || 80)),
    };
  });

  return NextResponse.json({
    table_ready: true,
    current_month_spend_inr: Number(currentSpend.toFixed(2)),
    budgets,
  }, { headers });
}

export async function POST(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'billing:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const limit = Number(body.monthly_limit_inr);
  const threshold = body.threshold_percent === undefined ? 80 : Number(body.threshold_percent);
  const email = typeof body.notify_email === 'string' && body.notify_email.trim() ? body.notify_email.trim() : null;

  if (name.length < 2 || name.length > 80) {
    return NextResponse.json({ error: 'Budget name must be 2–80 characters.' }, { status: 400, headers });
  }
  if (!Number.isFinite(limit) || limit < 10 || limit > 10_000_000) {
    return NextResponse.json({ error: 'Monthly limit must be between ₹10 and ₹10,000,000.' }, { status: 400, headers });
  }
  if (!Number.isInteger(threshold) || threshold < 10 || threshold > 100) {
    return NextResponse.json({ error: 'Alert threshold must be an integer between 10 and 100%.' }, { status: 400, headers });
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Provide a valid notification email address.' }, { status: 400, headers });
  }

  const { data, error } = await authGate.supabase
    .from('budget_alerts')
    .insert({
      user_id: authGate.userId,
      name,
      monthly_limit_inr: Number(limit.toFixed(2)),
      threshold_percent: threshold,
      notify_email: email,
      enabled: true,
    })
    .select('id, name, monthly_limit_inr, threshold_percent, notify_email, enabled, created_at')
    .single();
  if (error) {
    return NextResponse.json({ error: 'Could not save budget alert. Ensure enterprise migration is applied.' }, { status: 503, headers });
  }

  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'create', 'budget_alert', data.id, `Created budget alert ${name} (₹${limit})`);
  return NextResponse.json({ budget: data }, { status: 201, headers });
}

export async function DELETE(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'billing:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }
  const id = new URL(req.url).searchParams.get('id')?.trim() || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Valid budget id is required.' }, { status: 400, headers });
  }
  const { error } = await authGate.supabase
    .from('budget_alerts')
    .delete()
    .eq('id', id)
    .eq('user_id', authGate.userId);
  if (error) {
    return NextResponse.json({ error: 'Could not delete budget alert.' }, { status: 503, headers });
  }
  return NextResponse.json({ ok: true }, { headers });
}
