import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/lib/apiWallet';
import { creditDepositResilient } from '@/lib/consoleDb';

export const runtime = 'nodejs';

interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  notes?: Record<string, string>;
}

interface RazorpayPayment {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
}

export async function POST(request: Request) {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) {
    return NextResponse.json({
      error: 'Razorpay payment gateway is not configured in this deployment.',
    }, { status: 503 });
  }

  let body: {
    razorpay_order_id?: unknown;
    razorpay_payment_id?: unknown;
    razorpay_signature?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const orderId = typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id : '';
  const paymentId = typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id : '';
  const signature = typeof body.razorpay_signature === 'string' ? body.razorpay_signature : '';
  if (!/^order_[A-Za-z0-9]+$/.test(orderId) || !/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^[a-f0-9]{64}$/i.test(signature)) {
    return NextResponse.json({ error: 'Invalid Razorpay payment details.' }, { status: 400 });
  }

  const expectedSignature = createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest();
  const providedSignature = Buffer.from(signature, 'hex');
  if (providedSignature.length !== expectedSignature.length || !timingSafeEqual(expectedSignature, providedSignature)) {
    return NextResponse.json({ error: 'Razorpay payment signature verification failed.' }, { status: 400 });
  }

  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  const [orderResponse, paymentResponse] = await Promise.all([
    fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: authorization },
      cache: 'no-store',
    }),
    fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: authorization },
      cache: 'no-store',
    }),
  ]);
  if (!orderResponse.ok || !paymentResponse.ok) {
    return NextResponse.json({ error: 'Could not verify the payment with Razorpay.' }, { status: 502 });
  }

  const [order, payment] = await Promise.all([
    orderResponse.json() as Promise<RazorpayOrder>,
    paymentResponse.json() as Promise<RazorpayPayment>,
  ]);
  if (
    order.id !== orderId ||
    order.notes?.user_id !== authGate.userId ||
    order.currency !== 'INR' ||
    !Number.isInteger(order.amount) ||
    order.amount < 1000 ||
    order.amount > 10000000 ||
    payment.id !== paymentId ||
    payment.order_id !== orderId ||
    payment.amount !== order.amount ||
    payment.currency !== 'INR' ||
    payment.status !== 'captured'
  ) {
    return NextResponse.json({ error: 'Razorpay payment is not an authorized deposit for this account.' }, { status: 400 });
  }

  const amount = order.amount / 100;
  if (!authGate.supabase) return NextResponse.json({ error: 'Wallet database unavailable; payment cannot safely credit.' }, { status: 503 });
  const { data: trackedOrder, error: trackingError } = await authGate.supabase.from('wallet_deposit_requests')
    .select('id, amount, status, user_id')
    .eq('reference_id', orderId)
    .eq('user_id', authGate.userId)
    .maybeSingle();
  if (trackingError || !trackedOrder) return NextResponse.json({ error: 'Tracked payment order not found for this user. Wallet not credited.' }, { status: 403 });
  if (Number(trackedOrder.amount) !== amount) return NextResponse.json({ error: 'Tracked order amount mismatch. Wallet not credited.' }, { status: 400 });
  const providerPaymentId = `razorpay:${paymentId}`;
  try {
    const { balance } = await creditDepositResilient(authGate.supabase, authGate.userId, {
      amount,
      description: `Razorpay wallet deposit (${paymentId})`,
      paymentId: providerPaymentId,
      fullName: authGate.fullName,
      email: authGate.email,
    });
    await authGate.supabase!.from('wallet_deposit_requests')
      .update({ status: 'approved', utr: paymentId })
      .eq('reference_id', orderId).eq('user_id', authGate.userId);
    return NextResponse.json({ success: true, newBalance: balance }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Captured Razorpay payment could not be credited atomically.', error);
    return NextResponse.json({
      success: false,
      payment_captured: true,
      wallet_credited: false,
      error: 'Payment was received but wallet credit is pending database reconciliation. Do not pay again; contact support with payment ID.',
      payment_id: paymentId,
    }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
