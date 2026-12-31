import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { requireAuthenticatedUser } from '@/lib/apiWallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request, 'billing:write');
  if ('response' in auth) return NextResponse.json({ error: auth.response.error }, { status: auth.response.status });
  if (!auth.supabase) return NextResponse.json({ error: 'Billing database is unavailable.' }, { status: 503 });

  const body = await request.json().catch(() => ({})) as { invoice_id?: unknown };
  const invoiceId = typeof body.invoice_id === 'string' ? body.invoice_id : '';
  if (!/^[0-9a-f-]{36}$/i.test(invoiceId)) return NextResponse.json({ error: 'Invalid invoice ID.' }, { status: 400 });

  const keyId = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return NextResponse.json({ error: 'Razorpay is not configured.' }, { status: 503 });

  const { data: invoice, error } = await auth.supabase.from('invoices').select('id,invoice_number,total,currency,payment_status,payment_attempts')
    .eq('id', invoiceId).eq('user_id', auth.userId).maybeSingle();
  if (error || !invoice) return NextResponse.json({ error: 'Invoice not found.' }, { status: 404 });
  if (invoice.payment_status === 'paid') return NextResponse.json({ error: 'Invoice is already paid.' }, { status: 409 });
  const amount = Math.round(Number(invoice.total) * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0 || invoice.currency !== 'INR') {
    return NextResponse.json({ error: 'Invoice amount or currency is invalid.' }, { status: 400 });
  }

  let response: Response;
  try {
    response = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64'),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount, currency: 'INR',
        receipt: 'cws_inv_' + randomUUID().replace(/-/g, '').slice(0, 20),
        notes: { user_id: auth.userId, invoice_id: invoice.id, invoice_number: invoice.invoice_number, product: 'CrunchWebServices invoice payment' },
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    return NextResponse.json({ error: 'Razorpay is temporarily unavailable.' }, { status: 502 });
  }
  if (!response.ok) return NextResponse.json({ error: 'Razorpay could not create the invoice payment order.' }, { status: 502 });
  const created = await response.json() as { id?: string; amount?: number; currency?: string };
  if (!created.id || created.amount !== amount || created.currency !== 'INR') {
    return NextResponse.json({ error: 'Invalid Razorpay order response.' }, { status: 502 });
  }

  const { error: saveError } = await auth.supabase.from('invoices')
    .update({ payment_status: 'pending', razorpay_order_id: created.id, payment_attempts: Number((invoice as any).payment_attempts || 0) + 1 })
    .eq('id', invoice.id).eq('user_id', auth.userId);
  if (saveError) return NextResponse.json({ error: 'Could not save payment order.' }, { status: 503 });

  return NextResponse.json({ order_id: created.id, amount, currency: 'INR', key_id: keyId, invoice_number: invoice.invoice_number }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}
