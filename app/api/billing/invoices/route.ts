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

function monthRange(month: string) {
  if (!/^\\d{4}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const [yearStr, monthStr] = month.split('-');
  const year = Number(yearStr);
  const mon = Number(monthStr);
  return {
    start: new Date(Date.UTC(year, mon - 1, 1)).toISOString(),
    end: new Date(Date.UTC(year, mon, 1)).toISOString(),
    label: month,
  };
}

export async function GET(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'costs:read');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  const supabase = authGate.supabase;
  if (!supabase) return NextResponse.json({ error: 'Billing persistence is not configured.' }, { status: 503, headers });

  const [accountRes, ledgerRes, invoicesRes] = await Promise.all([
    supabase.from('billing_accounts').select('credit_limit,outstanding,status,billing_cycle_day,currency').eq('user_id', authGate.userId).maybeSingle(),
    supabase.from('billing_usage_ledger').select('service,unit,quantity,amount,cycle_start,status,resource_name').eq('user_id', authGate.userId).order('cycle_start', { ascending: false }).limit(5000),
    supabase.from('invoices').select('*').eq('user_id', authGate.userId).order('period_start', { ascending: false }).limit(120),
  ]);
  if (accountRes.error || ledgerRes.error || invoicesRes.error) {
    return NextResponse.json({ error: 'Postpaid billing tables are not ready. Apply the postpaid billing migration first.' }, { status: 503, headers });
  }

  const usage = ledgerRes.data || [];
  const accrued = usage.filter((r) => r.status === 'accrued').reduce((sum, r) => sum + Number(r.amount || 0), 0);
  return NextResponse.json({
    billing_mode: 'postpaid',
    account: accountRes.data || { credit_limit: 1000, outstanding: 0, status: 'active', currency: 'INR' },
    usage_summary: {
      accrued_uninvoiced: Number(accrued.toFixed(2)),
      ledger_entries: usage.length,
      recent_usage: usage.slice(0, 100),
    },
    invoices: invoicesRes.data || [],
  }, { headers });
}

export async function POST(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'billing:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  const supabase = authGate.supabase;
  if (!supabase) return NextResponse.json({ error: 'Billing persistence is not configured.' }, { status: 503, headers });

  const body = await req.json().catch(() => ({})) as { month?: unknown };
  const now = new Date();
  const defaultMonth = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  const month = typeof body.month === 'string' ? body.month.trim() : defaultMonth;
  const range = monthRange(month);
  if (!range) return NextResponse.json({ error: 'Provide a valid calendar month in YYYY-MM format.' }, { status: 400, headers });
  const currentMonthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString();
  if (range.end > currentMonthStart) return NextResponse.json({ error: 'Invoices can only be generated for a completed billing month.' }, { status: 400, headers });

  const { data: existing, error: existingErr } = await supabase.from('invoices').select('*')
    .eq('user_id', authGate.userId).eq('period_start', range.start).eq('period_end', range.end).maybeSingle();
  if (existingErr) return NextResponse.json({ error: 'Invoices table is not ready. Apply the postpaid billing migration.' }, { status: 503, headers });
  if (existing) return NextResponse.json({ invoice: existing, already_existed: true }, { headers });

  const { data: records, error: recordsErr } = await supabase.from('billing_usage_ledger')
    .select('service,unit,quantity,amount').eq('user_id', authGate.userId)
    .eq('status', 'accrued').gte('cycle_start', range.start).lt('cycle_start', range.end);
  if (recordsErr) return NextResponse.json({ error: 'Could not load usage ledger for invoicing.' }, { status: 503, headers });

  const grouped = new Map<string, UsageLineRow>();
  let subtotal = 0;
  for (const row of records || []) {
    const key = `${row.service}:${row.unit}`;
    const qty = Number(row.quantity || 0);
    const amt = Number(row.amount || 0);
    subtotal += amt;
    const line = grouped.get(key) || { service: String(row.service), unit: String(row.unit), quantity: 0, amount: 0 };
    line.quantity = Number((line.quantity + qty).toFixed(6));
    line.amount = Number((line.amount + amt).toFixed(4));
    grouped.set(key, line);
  }

  const taxRate = 0.18;
  const subtotalRounded = Number(subtotal.toFixed(2));
  const taxAmount = Number((subtotalRounded * taxRate).toFixed(2));
  const total = Number((subtotalRounded + taxAmount).toFixed(2));
  const invoiceNumber = `CWS-${range.label.replace('-', '')}-${authGate.userId.slice(-6).toUpperCase()}`;
  const { data: inserted, error: insertErr } = await supabase.from('invoices').insert({
    invoice_number: invoiceNumber, user_id: authGate.userId,
    period_start: range.start, period_end: range.end, currency: 'INR',
    subtotal: subtotalRounded, tax_rate: taxRate, tax_amount: taxAmount, total,
    status: total === 0 ? 'zero_usage' : 'issued',
    payment_status: total === 0 ? 'paid' : 'unpaid',
    due_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    line_items: Array.from(grouped.values()),
  }).select('*').single();
  if (insertErr || !inserted) return NextResponse.json({ error: 'Could not save invoice record.' }, { status: 503, headers });

  const { error: ledgerUpdateError } = await supabase.from('billing_usage_ledger')
    .update({ status: 'invoiced', invoice_id: inserted.id })
    .eq('user_id', authGate.userId).eq('status', 'accrued')
    .gte('cycle_start', range.start).lt('cycle_start', range.end);
  if (ledgerUpdateError) {
    console.error('Invoice created but ledger association failed.', ledgerUpdateError);
    return NextResponse.json({ error: 'Invoice created, but usage association needs reconciliation.', invoice: inserted }, { status: 503, headers });
  }
  return NextResponse.json({ invoice: inserted, already_existed: false }, { status: 201, headers });
}
