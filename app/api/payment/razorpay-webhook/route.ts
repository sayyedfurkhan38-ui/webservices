import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { creditDepositResilient } from '@/lib/consoleDb';
import { getServiceRoleClient } from '@/lib/apiWallet';

export const runtime = 'nodejs';

interface RazorpayWebhookPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

export async function POST(request: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret || !keyId || !keySecret) {
    return NextResponse.json({ error: 'Razorpay webhook is not configured.' }, { status: 503 });
  }

  const rawBody = await request.text();
  const suppliedSignature = request.headers.get('x-razorpay-signature') || '';
  if (!/^[a-f0-9]{64}$/i.test(suppliedSignature)) {
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 400 });
  }
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  const supplied = Buffer.from(suppliedSignature, 'hex');
  if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ error: 'Webhook signature verification failed.' }, { status: 400 });
  }

  let event: { event?: string; payload?: { payment?: { entity?: RazorpayWebhookPayment } } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: 'Invalid webhook JSON.' }, { status: 400 });
  }
  if (event.event !== 'payment.captured') {
    return NextResponse.json({ received: true, ignored: event.event || 'unknown_event' });
  }

  const payment = event.payload?.payment?.entity;
  if (!payment?.id || !payment.order_id || payment.status !== 'captured') {
    return NextResponse.json({ error: 'Captured payment payload is incomplete.' }, { status: 400 });
  }

  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const orderResponse = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(payment.order_id)}`, {
    headers: { Authorization: authorization }, cache: 'no-store', signal: AbortSignal.timeout(10000),
  });
  if (!orderResponse.ok) return NextResponse.json({ error: 'Could not confirm Razorpay order.' }, { status: 502 });
  const order = await orderResponse.json() as { id?: string; amount?: number; currency?: string; notes?: Record<string, string> };
  const userId = order.notes?.user_id;
  if (!userId || order.id !== payment.order_id || order.currency !== 'INR' ||
      order.amount !== payment.amount || payment.currency !== 'INR' ||
      !Number.isInteger(payment.amount) || payment.amount < 1000 || payment.amount > 10000000) {
    return NextResponse.json({ error: 'Payment/order details do not match a valid wallet deposit.' }, { status: 400 });
  }

  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Wallet database unavailable; credit not posted.' }, { status: 503 });
  try {
    const { balance } = await creditDepositResilient(supabase, userId, {
      amount: payment.amount / 100,
      description: `Razorpay webhook wallet deposit (${payment.id})`,
      paymentId: `razorpay:${payment.id}`,
      fullName: '',
      email: '',
    });
    return NextResponse.json({ received: true, credited: true, balance }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    console.error('Razorpay webhook wallet credit failed.', error);
    return NextResponse.json({ error: 'Wallet credit failed; Razorpay will retry webhook delivery.' }, { status: 503 });
  }
}
