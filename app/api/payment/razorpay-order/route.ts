import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { auth } from '@clerk/nextjs/server';
import { getResilientSupabaseClient } from '@/lib/consoleDb';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  let userId: string | null;
  try {
    ({ userId } = await auth());
  } catch (error) {
    console.error('Console session verification failed.', error);
    return NextResponse.json({ error: 'Signed-in console session required.' }, { status: 401 });
  }
  if (!userId) return NextResponse.json({ error: 'Signed-in console session required.' }, { status: 401 });

  const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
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
  if (!Number.isFinite(amount) || amount < 10 || amount > 100000 || !Number.isInteger(amount * 100)) {
    return NextResponse.json({ error: 'Deposit amount must be between ₹10 and ₹100,000.' }, { status: 400 });
  }

  const supabase = getResilientSupabaseClient();
  if (!supabase) return NextResponse.json({ error: 'Wallet database is unavailable. Payment order was not created.' }, { status: 503 });

  const response = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      amount: Math.round(amount * 100),
      currency: 'INR',
      receipt: `cws_${randomUUID().replace(/-/g, '').slice(0, 24)}`,
      notes: { user_id: userId },
    }),
    cache: 'no-store',
  });

  if (!response.ok) {
    console.error('Razorpay order creation failed.', await response.text());
    return NextResponse.json({ error: 'Could not create a Razorpay payment order.' }, { status: 502 });
  }

  const order = await response.json() as { id?: string; amount?: number; currency?: string };
  if (
    typeof order.id !== 'string' ||
    !/^order_[A-Za-z0-9]+$/.test(order.id) ||
    order.amount !== Math.round(amount * 100) ||
    order.currency !== 'INR'
  ) {
    console.error('Razorpay returned an invalid order response.');
    return NextResponse.json({ error: 'Razorpay returned an invalid payment order.' }, { status: 502 });
  }

  const { error: saveError } = await supabase.from('wallet_deposit_requests').insert({
    user_id: userId, amount, method: 'razorpay', payment_method: 'razorpay', reference_id: order.id,
    status: 'pending', currency: 'INR', company_name: 'CrunchWebServices'
  });
  if (saveError) {
    console.error('Could not persist Razorpay order metadata.', saveError);
    return NextResponse.json({ error: 'Payment order created but local tracking failed. Do not pay; contact support.', order_id: order.id }, { status: 503 });
  }

  return NextResponse.json({
    order_id: order.id,
    amount: order.amount,
    currency: order.currency,
    key_id: keyId,
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}
