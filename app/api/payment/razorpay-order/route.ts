import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { requireInteractiveUser } from '@/lib/apiWallet';
import { checkRateLimit, clientRateLimitKey } from '@/lib/rateLimit';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const authGate = await requireInteractiveUser(request);
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const userId = authGate.userId;

  const limit = checkRateLimit(clientRateLimitKey(request, 'razorpay:order', userId), 10, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many payment order requests. Please wait before retrying.' },
      { status: 429, headers: { 'Retry-After': String(Math.max(1, Math.ceil((limit.resetAtMs - Date.now()) / 1000))) } }
    );
  }

  const keyId = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  if (!keyId || !keySecret) {
    const missing = [
      ...(!keyId ? ['NEXT_PUBLIC_RAZORPAY_KEY_ID or RAZORPAY_KEY_ID'] : []),
      ...(!keySecret ? ['RAZORPAY_KEY_SECRET'] : []),
    ];
    return NextResponse.json({
      error: `Razorpay configuration is incomplete. Missing: ${missing.join(', ')}.`,
      missing,
    }, { status: 503 });
  }

  let body: { amount?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const amount = Number(body.amount);
  const paise = Math.round(amount * 100);
  if (
    !Number.isFinite(amount) ||
    amount < 10 ||
    amount > 100000 ||
    Math.abs(amount * 100 - paise) > 1e-6
  ) {
    return NextResponse.json({ error: 'Deposit amount must be between ₹10 and ₹100,000.' }, { status: 400 });
  }

  let response: Response;
  try {
    response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: paise,
      currency: 'INR',
      receipt: `cws_${randomUUID().replace(/-/g, '').slice(0, 24)}`,
      notes: {
        user_id: userId,
        brand: 'CrunchWebServices',
        product: 'CrunchWebServices Cloud Wallet Deposit',
      },
    }),
    cache: 'no-store',
    signal: AbortSignal.timeout(15_000),
    });
  } catch (error) {
    console.error('Razorpay order API request failed.', error);
    return NextResponse.json({ error: 'Razorpay could not be reached to create the order. Check gateway status and retry.' }, { status: 502 });
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    console.error('Razorpay order creation failed.', response.status, errText);
    let reason = '';
    try {
      const parsed = JSON.parse(errText) as { error?: { description?: string } };
      if (typeof parsed?.error?.description === 'string') {
        reason = parsed.error.description.slice(0, 140);
      }
    } catch {
      // ignore non-JSON body
    }
    return NextResponse.json(
      { error: reason ? `Payment order failed: ${reason}` : 'Could not create a payment order. Check gateway settings and retry.' },
      { status: 502 }
    );
  }

  const order = await response.json() as { id?: string; amount?: number; currency?: string };
  if (
    typeof order.id !== 'string' ||
    !/^order_[A-Za-z0-9]+$/.test(order.id) ||
    order.amount !== paise ||
    order.currency !== 'INR'
  ) {
    console.error('Razorpay returned an invalid order response.');
    return NextResponse.json({ error: 'Razorpay returned an invalid payment order.' }, { status: 502 });
  }

  return NextResponse.json({
    order_id: order.id,
    amount: order.amount,
    currency: order.currency,
    key_id: keyId,
    mode: keyId.startsWith('rzp_live_') ? 'live' : 'test',
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
