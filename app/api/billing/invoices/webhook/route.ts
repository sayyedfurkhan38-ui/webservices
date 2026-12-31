import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  const keyId = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!webhookSecret || !keyId || !keySecret) {
    return NextResponse.json({ error: 'Razorpay webhook configuration is incomplete.' }, { status: 503 });
  }

  const signature = request.headers.get('x-razorpay-signature') || '';
  if (!/^[a-f0-9]{64}$/i.test(signature)) return NextResponse.json({ error: 'Invalid signature.' }, { status: 401 });
  const raw = await request.text();
  const expected = createHmac('sha256', webhookSecret).update(raw).digest();
  const supplied = Buffer.from(signature, 'hex');
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ error: 'Webhook signature verification failed.' }, { status: 401 });
  }

  let event: any;
  try { event = JSON.parse(raw); } catch { return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 }); }
  if (!['payment.captured', 'order.paid'].includes(event.event)) return NextResponse.json({ ok: true, ignored: true });

  const payment = event.payload?.payment?.entity;
  const paymentId = typeof payment?.id === 'string' ? payment.id : '';
  const orderId = typeof payment?.order_id === 'string' ? payment.order_id : '';
  if (!/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^order_[A-Za-z0-9]+$/.test(orderId)) {
    return NextResponse.json({ error: 'Missing payment/order identifiers.' }, { status: 400 });
  }

  const auth = 'Basic ' + Buffer.from(keyId + ':' + keySecret).toString('base64');
  try {
    const [orderRes, paymentRes] = await Promise.all([
      fetch('https://api.razorpay.com/v1/orders/' + encodeURIComponent(orderId), { headers: { Authorization: auth }, cache: 'no-store' }),
      fetch('https://api.razorpay.com/v1/payments/' + encodeURIComponent(paymentId), { headers: { Authorization: auth }, cache: 'no-store' }),
    ]);
    if (!orderRes.ok || !paymentRes.ok) return NextResponse.json({ error: 'Razorpay confirmation unavailable.' }, { status: 502 });
    const [order, verifiedPayment] = await Promise.all([orderRes.json(), paymentRes.json()]) as any[];
    const userId = typeof order.notes?.user_id === 'string' ? order.notes.user_id : '';
    const invoiceId = typeof order.notes?.invoice_id === 'string' ? order.notes.invoice_id : '';
    if (!userId || !/^[0-9a-f-]{36}$/i.test(invoiceId) || verifiedPayment.id !== paymentId ||
        verifiedPayment.order_id !== orderId || verifiedPayment.status !== 'captured' ||
        verifiedPayment.amount !== order.amount || verifiedPayment.currency !== 'INR' || order.currency !== 'INR') {
      return NextResponse.json({ error: 'Payment failed invoice authorization checks.' }, { status: 400 });
    }

    const supabase = getServiceRoleClient();
    if (!supabase) return NextResponse.json({ error: 'Billing persistence is unavailable.' }, { status: 503 });
    const { data: invoice, error } = await supabase.from('invoices').select('id,total,razorpay_order_id')
      .eq('id', invoiceId).eq('user_id', userId).maybeSingle();
    if (error || !invoice || invoice.razorpay_order_id !== orderId || Math.round(Number(invoice.total) * 100) !== order.amount) {
      return NextResponse.json({ error: 'Invoice does not match payment.' }, { status: 400 });
    }
    const { error: settleError } = await supabase.rpc('settle_postpaid_invoice', {
      p_user_id: userId, p_invoice_id: invoiceId, p_payment_id: paymentId,
    });
    if (settleError) {
      console.error('Razorpay invoice webhook settlement failed.', settleError);
      return NextResponse.json({ error: 'Invoice settlement failed; retry webhook.' }, { status: 503 });
    }
    return NextResponse.json({ ok: true, invoice_id: invoiceId, payment_id: paymentId });
  } catch (error) {
    console.error('Razorpay invoice webhook failed.', error);
    return NextResponse.json({ error: 'Webhook processing failed.' }, { status: 503 });
  }
}
