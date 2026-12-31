import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAuthenticatedUser(request, 'billing:write');
  if ('response' in auth) return NextResponse.json({ error: auth.response.error }, { status: auth.response.status });
  if (!auth.supabase) return NextResponse.json({ error: 'Billing database is unavailable.' }, { status: 503 });

  const body = await request.json().catch(() => ({})) as Record<string, unknown>;
  const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id : '';
  const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id : '';
  const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature : '';
  if (!/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^[a-f0-9]{64}$/i.test(signature)) {
    return NextResponse.json({ error: 'Invalid Razorpay payment details.' }, { status: 400 });
  }

  const keyId = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) return NextResponse.json({ error: 'Razorpay is not configured.' }, { status: 503 });

  const expected = createHmac('sha256', keySecret).update(orderId + '|' + paymentId).digest();
  const provided = Buffer.from(signature, 'hex');
  if (provided.length !== expected.length || !timingSafeEqual(expected, provided)) {
    return NextResponse.json({ error: 'Payment signature verification failed.' }, { status: 400 });
  }

  const authorization = 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64');
  const [orderRes, paymentRes] = await Promise.all([
    fetch('https://api.razorpay.com/v1/orders/' + encodeURIComponent(orderId), { headers: { Authorization: authorization }, cache: 'no-store' }),
    fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId), { headers: { Authorization: authorization }, cache: 'no-store' }),
  ]);
  if (!orderRes.ok || !paymentRes.ok) return NextResponse.json({ error: 'Could not confirm payment with Razorpay.' }, { status: 502 });
  const [order, payment] = await Promise.all([orderRes.json(), paymentRes.json()]) as any[];
  const invoiceId = typeof order.notes?.invoice_id === 'string' ? order.notes.invoice_id : '';
  if (order.id !== orderId || order.notes?.user_id !== auth.userId || !invoiceId ||
      payment.id !== paymentId || payment.order_id !== orderId || payment.amount !== order.amount ||
      payment.currency !== 'INR' || payment.status !== 'captured') {
    return NextResponse.json({ error: 'Razorpay payment is not captured or does not match this invoice.' }, { status: 409 });
  }

  const { data: invoice, error: invoiceError } = await auth.supabase.from('invoices').select('id,total,razorpay_order_id')
    .eq('id', invoiceId).eq('user_id', auth.userId).maybeSingle();
  if (invoiceError || !invoice || invoice.razorpay_order_id !== orderId ||
      Math.round(Number(invoice.total) * 100) !== order.amount) {
    return NextResponse.json({ error: 'Invoice does not match this payment order.' }, { status: 400 });
  }

  const { data, error } = await auth.supabase.rpc('settle_postpaid_invoice', {
    p_user_id: auth.userId, p_invoice_id: invoiceId, p_payment_id: paymentId,
  });
  if (error) {
    console.error('Postpaid invoice settlement failed.', error);
    return NextResponse.json({ error: 'Payment is captured but invoice settlement needs reconciliation. Do not pay again.' }, { status: 503 });
  }
  return NextResponse.json({ success: true, settlement: data }, { headers: { 'Cache-Control': 'private, no-store' } });
}
