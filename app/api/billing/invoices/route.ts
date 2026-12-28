import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface UsageLineRow {
  service: string;
  unit: string;
  quantity: number;
  amount: number;
}

function monthRange(month: string): { start: string; end: string; label: string } | null {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const mon = Number(monthStr);
  const start = new Date(Date.UTC(year, mon - 1, 1, 0, 0, 0));
  const end = new Date(Date.UTC(year, mon, 1, 0, 0, 0));
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    label: month,
  };
}

export async function GET(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'costs:read');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }

  const supabase = authGate.supabase;
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  const [walletRes, txRes, cyclesRes, invoicesRes] = await Promise.all([
    supabase.from('wallet').select('balance, auto_paused, updated_at').eq('user_id', authGate.userId).maybeSingle(),
    supabase.from('transactions').select('type, status, amount, created_at').eq('user_id', authGate.userId).limit(5000),
    supabase.from('usage_metering_cycles').select('id, cycle_start, amount, resource_count').eq('user_id', authGate.userId).order('cycle_start', { ascending: false }).limit(500),
    supabase.from('invoices').select('*').eq('user_id', authGate.userId).order('period_start', { ascending: false }).limit(120),
  ]);

  let depositsTotal = 0;
  let usageTotal = 0;
  let pendingDeposits = 0;
  for (const row of txRes.data || []) {
    const amount = Number(row.amount || 0);
    if (row.type === 'deposit') {
      if (row.status === 'pending') pendingDeposits += amount;
      else if (row.status !== 'rejected') depositsTotal += amount;
    } else if (row.type === 'usage') {
      usageTotal += amount;
    }
  }

  const walletBalance = Number(walletRes.data?.balance ?? 0);
  const expectedBalance = Number((depositsTotal - usageTotal).toFixed(4));
  const discrepancy = Number((walletBalance - expectedBalance).toFixed(4));

  return NextResponse.json({
    invoices: invoicesRes.error ? [] : (invoicesRes.data || []),
    invoices_table_ready: !invoicesRes.error,
    reconciliation: {
      currency: 'INR',
      wallet_balance: Number(walletBalance.toFixed(4)),
      deposits_completed: Number(depositsTotal.toFixed(4)),
      deposits_pending: Number(pendingDeposits.toFixed(4)),
      usage_total: Number(usageTotal.toFixed(4)),
      expected_balance: expectedBalance,
      discrepancy,
      reconciled: Math.abs(discrepancy) < 0.01,
      metering_cycles_count: (cyclesRes.data || []).length,
      recent_cycles: (cyclesRes.data || []).slice(0, 24),
    },
  }, { headers });
}

export async function POST(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'billing:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }

  const supabase = authGate.supabase;
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  const body = await req.json().catch(() => ({})) as { month?: unknown };
  const now = new Date();
  const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const month = typeof body.month === 'string' ? body.month.trim() : defaultMonth;
  const range = monthRange(month);
  if (!range) {
    return NextResponse.json({ error: 'Provide a valid calendar month in YYYY-MM format.' }, { status: 400, headers });
  }

  const { data: existing, error: existingErr } = await supabase
    .from('invoices')
    .select('*')
    .eq('user_id', authGate.userId)
    .eq('period_start', range.start)
    .eq('period_end', range.end)
    .maybeSingle();
  if (existingErr) {
    return NextResponse.json({
      error: 'Invoices table is not migrated yet. Apply supabase/migrations/20261228100000_production_audit_hardening.sql.',
    }, { status: 503, headers });
  }
  if (existing) {
    return NextResponse.json({ invoice: existing, already_existed: true }, { headers });
  }

  const { data: records, error: recordsErr } = await supabase
    .from('usage_records')
    .select('service, unit, quantity, amount')
    .eq('user_id', authGate.userId)
    .gte('created_at', range.start)
    .lt('created_at', range.end);
  if (recordsErr) {
    return NextResponse.json({ error: 'Could not load usage records for invoicing.' }, { status: 503, headers });
  }

  const grouped = new Map<string, UsageLineRow>();
  let subtotal = 0;
  for (const row of records || []) {
    const key = `${row.service}:${row.unit}`;
    const qty = Number(row.quantity || 0);
    const amt = Number(row.amount || 0);
    subtotal += amt;
    const current = grouped.get(key) || { service: String(row.service), unit: String(row.unit), quantity: 0, amount: 0 };
    current.quantity = Number((current.quantity + qty).toFixed(6));
    current.amount = Number((current.amount + amt).toFixed(4));
    grouped.set(key, current);
  }

  const taxRate = 0.18;
  const subtotalRounded = Number(subtotal.toFixed(2));
  const taxAmount = Number((subtotalRounded * taxRate).toFixed(2));
  const total = Number((subtotalRounded + taxAmount).toFixed(2));
  const invoiceNumber = `CWS-${range.label.replace('-', '')}-${authGate.userId.slice(-6).toUpperCase()}`;

  const { data: inserted, error: insertErr } = await supabase
    .from('invoices')
    .insert({
      invoice_number: invoiceNumber,
      user_id: authGate.userId,
      period_start: range.start,
      period_end: range.end,
      currency: 'INR',
      subtotal: subtotalRounded,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total,
      status: total === 0 ? 'zero_usage' : 'issued',
      line_items: Array.from(grouped.values()),
    })
    .select('*')
    .single();

  if (insertErr) {
    return NextResponse.json({ error: 'Could not save invoice record.' }, { status: 503, headers });
  }

  return NextResponse.json({ invoice: inserted, already_existed: false }, { status: 201, headers });
}
