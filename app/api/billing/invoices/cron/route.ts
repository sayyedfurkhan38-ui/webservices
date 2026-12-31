import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: 'Invoice scheduler is not configured.' }, { status: 503 });
  const supplied = Buffer.from(request.headers.get('authorization') || '');
  const expected = Buffer.from('Bearer ' + secret);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Billing persistence is unavailable.' }, { status: 503 });

  const now = new Date();
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const month = start.slice(0, 7);
  const { data: rows, error } = await supabase.from('billing_usage_ledger')
    .select('user_id').eq('status', 'accrued').gte('cycle_start', start).lt('cycle_start', end);
  if (error) return NextResponse.json({ error: 'Could not find accrued usage.' }, { status: 503 });

  const userIds = Array.from(new Set((rows || []).map((r) => String(r.user_id))));
  const results = await Promise.all(userIds.map(async (userId) => {
    const { data: existing, error: existingError } = await supabase.from('invoices').select('id,invoice_number')
      .eq('user_id', userId).eq('period_start', start).eq('period_end', end).maybeSingle();
    if (existingError) return { user_id: userId, error: 'Invoice lookup failed.' };
    if (existing) return { user_id: userId, invoice: existing, already_existed: true };

    const { data: usage, error: usageError } = await supabase.from('billing_usage_ledger')
      .select('service,unit,quantity,amount').eq('user_id', userId).eq('status', 'accrued')
      .gte('cycle_start', start).lt('cycle_start', end);
    if (usageError) return { user_id: userId, error: 'Usage lookup failed.' };

    const grouped = new Map<string, { service: string; unit: string; quantity: number; amount: number }>();
    let subtotal = 0;
    for (const row of usage || []) {
      const key = String(row.service) + ':' + String(row.unit);
      const amount = Number(row.amount || 0);
      const line = grouped.get(key) || { service: String(row.service), unit: String(row.unit), quantity: 0, amount: 0 };
      line.quantity += Number(row.quantity || 0);
      line.amount = Number((line.amount + amount).toFixed(4));
      grouped.set(key, line);
      subtotal += amount;
    }
    const rounded = Number(subtotal.toFixed(2));
    const taxRate = 0.18;
    const tax = Number((rounded * taxRate).toFixed(2));
    const total = Number((rounded + tax).toFixed(2));
    const invoiceNumber = 'CWS-' + month.replace('-', '') + '-' + userId.slice(-6).toUpperCase();
    const { data: invoice, error: insertError } = await supabase.from('invoices').insert({
      invoice_number: invoiceNumber, user_id: userId, period_start: start, period_end: end,
      currency: 'INR', subtotal: rounded, tax_rate: taxRate, tax_amount: tax, total,
      status: total === 0 ? 'zero_usage' : 'issued',
      payment_status: total === 0 ? 'paid' : 'unpaid',
      due_at: new Date(Date.now() + 7 * 86400000).toISOString(),
      line_items: Array.from(grouped.values()),
    }).select('id,invoice_number,total,payment_status').single();
    if (insertError || !invoice) return { user_id: userId, error: 'Invoice creation failed.' };

    const { error: markError } = await supabase.from('billing_usage_ledger').update({
      status: 'invoiced', invoice_id: invoice.id,
    }).eq('user_id', userId).eq('status', 'accrued').gte('cycle_start', start).lt('cycle_start', end);
    if (markError) return { user_id: userId, invoice, error: 'Invoice created; ledger association needs reconciliation.' };
    return { user_id: userId, invoice, already_existed: false };
  }));

  return NextResponse.json({ month, invoices_created: results.filter((r: any) => r.already_existed === false).length, results }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
