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
  const authGate = await requireInteractiveUser(request);
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const keyId = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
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
  let orderResponse: Response;
  let paymentResponse: Response;
  try {
    [orderResponse, paymentResponse] = await Promise.all([
    fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: authorization },
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    }),
    fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: authorization },
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    }),
    ]);
  } catch (error) {
    console.error('Razorpay payment verification API request failed.', error);
    return NextResponse.json({ error: 'Razorpay verification timed out or is unavailable. If your account was debited, the payment webhook will reconcile it automatically; do not pay again yet.' }, { status: 502 });
  }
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
    (payment.status !== 'captured' && payment.status !== 'authorized')
  ) {
    return NextResponse.json({ error: 'Payment could not be authorized for this account.' }, { status: 400 });
  }

  let confirmedStatus = payment.status;
  if (confirmedStatus === 'authorized') {
    const captureRes = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}/capture`, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ amount: order.amount, currency: 'INR' }),
      cache: 'no-store',
    });
    if (captureRes.ok) {
      const captured = await captureRes.json().catch(() => null) as { status?: string } | null;
      confirmedStatus = captured?.status || '';
    } else {
      const capErr = await captureRes.text().catch(() => '');
      console.warn('Razorpay capture returned non-OK, rechecking status.', captureRes.status, capErr.slice(0, 200));
      // Check if Razorpay auto-captured it right before our capture request raced
      const recheck = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: authorization },
        cache: 'no-store',
      });
      if (recheck.ok) {
        const latest = await recheck.json().catch(() => null) as { status?: string } | null;
        confirmedStatus = latest?.status || '';
      }
    }
  }

  if (confirmedStatus !== 'captured') {
    return NextResponse.json({
      error: 'Payment is still confirming with your bank/UPI app. If debited, funds will auto-credit once confirmed via webhook.',
    }, { status: 409 });
  }

  const amount = order.amount / 100;
  const providerPaymentId = `razorpay:${paymentId}`;
  const { balance } = await creditDepositResilient(authGate.supabase, authGate.userId, {
    amount,
    description: `Razorpay wallet deposit (${paymentId})`,
    paymentId: providerPaymentId,
    fullName: authGate.fullName,
    email: authGate.email,
  });

  return NextResponse.json({ success: true, newBalance: balance }, { headers: { 'Cache-Control': 'private, no-store' } });
}
