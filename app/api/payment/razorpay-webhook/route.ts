import { createHmac, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';
import { appendAuditLogResilient, creditDepositResilient } from '@/lib/consoleDb';
import { recordWebhookEvent, updateWebhookEventStatus } from '@/lib/controlPlaneJobs';
import { checkRateLimit, clientRateLimitKey } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface RazorpayWebhookPayload {
  event?: string;
  payload?: {
    payment?: {
      entity?: {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
        email?: string;
      };
    };
    order?: {
      entity?: {
        id?: string;
        amount?: number;
        currency?: string;
        notes?: Record<string, string>;
      };
    };
  };
}

interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  notes?: Record<string, string>;
}

interface RazorpayPaymentResponse {
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  email?: string;
}

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  const limit = checkRateLimit(clientRateLimitKey(request, 'razorpay:webhook'), 120, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many webhook requests.' }, { status: 429, headers: { ...headers, 'Retry-After': String(Math.max(1, Math.ceil((limit.resetAtMs - Date.now()) / 1000))) } });
  }
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim();
  const keyId = (process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

  if (!webhookSecret || !keyId || !keySecret) {
    const missing = [
      ...(!webhookSecret ? ['RAZORPAY_WEBHOOK_SECRET'] : []),
      ...(!keyId ? ['NEXT_PUBLIC_RAZORPAY_KEY_ID or RAZORPAY_KEY_ID'] : []),
      ...(!keySecret ? ['RAZORPAY_KEY_SECRET'] : []),
    ];
    return NextResponse.json({
      error: `Razorpay webhook is not configured. Missing: ${missing.join(', ')}.`,
      missing,
    }, { status: 503, headers });
  }

  const signature = request.headers.get('x-razorpay-signature') || '';
  if (!/^[a-f0-9]{64}$/i.test(signature)) {
    return NextResponse.json({ error: 'Invalid or missing Razorpay webhook signature.' }, { status: 401, headers });
  }

  const rawBody = await request.text();
  const expected = createHmac('sha256', webhookSecret).update(rawBody).digest();
  const provided = Buffer.from(signature, 'hex');
  if (provided.length !== expected.length || !timingSafeEqual(expected, provided)) {
    return NextResponse.json({ error: 'Razorpay webhook signature verification failed.' }, { status: 401, headers });
  }

  let event: RazorpayWebhookPayload;
  try {
    event = JSON.parse(rawBody) as RazorpayWebhookPayload;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON webhook payload.' }, { status: 400, headers });
  }

  if (event.event !== 'payment.captured' && event.event !== 'order.paid') {
    return NextResponse.json({ ok: true, ignored: true, event: event.event || 'unknown' }, { headers });
  }

  const paymentEntity = event.payload?.payment?.entity;
  const orderEntity = event.payload?.order?.entity;
  const paymentId = typeof paymentEntity?.id === 'string' ? paymentEntity.id : '';
  const orderId = typeof paymentEntity?.order_id === 'string'
    ? paymentEntity.order_id
    : (typeof orderEntity?.id === 'string' ? orderEntity.id : '');

  if (!/^pay_[A-Za-z0-9]+$/.test(paymentId) || !/^order_[A-Za-z0-9]+$/.test(orderId)) {
    return NextResponse.json({ error: 'Webhook payload is missing valid Razorpay order/payment IDs.' }, { status: 400, headers });
  }

  const supabase = getServiceRoleClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  // Re-verify order and payment authoritatively against Razorpay API before crediting funds.
  const authorization = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString('base64')}`;
  let order: RazorpayOrderResponse;
  let payment: RazorpayPaymentResponse;
  try {
    const [orderRes, paymentRes] = await Promise.all([
      fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: authorization },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      }),
      fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
        headers: { Authorization: authorization },
        cache: 'no-store',
        signal: AbortSignal.timeout(10_000),
      }),
    ]);
    if (!orderRes.ok || !paymentRes.ok) {
      return NextResponse.json({ error: 'Could not confirm Razorpay payment with upstream API.' }, { status: 502, headers });
    }
    [order, payment] = await Promise.all([
      orderRes.json() as Promise<RazorpayOrderResponse>,
      paymentRes.json() as Promise<RazorpayPaymentResponse>,
    ]);
  } catch {
    return NextResponse.json({ error: 'Razorpay verification request timed out.' }, { status: 502, headers });
  }

  const targetUserId = typeof order.notes?.user_id === 'string' ? order.notes.user_id.trim() : '';
  if (
    !targetUserId ||
    order.id !== orderId ||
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
    return NextResponse.json({ error: 'Razorpay payment failed authorization checks.' }, { status: 400, headers });
  }

  const grossInr = order.amount / 100;
  const gstInr = Math.round((grossInr * 18 / 118) * 100) / 100;
  const amountInr = Math.round((grossInr - gstInr) * 100) / 100; // wallet credits taxable base only
  const providerPaymentId = `razorpay:${paymentId}`;

  const eventId = `${orderId}:${paymentId}:${event.event}`;
  await recordWebhookEvent(supabase, {
    provider: 'razorpay',
    eventId,
    eventType: event.event,
    status: 'received',
    payloadSummary: { order_id: orderId, payment_id: paymentId, gross_inr: grossInr, base_inr: amountInr, gst_inr: gstInr, user_id: targetUserId },
  });

  try {
    const { error: taxRecordError } = await supabase.from('wallet_tax_records').upsert({
      provider: 'razorpay', event_id: eventId, payment_id: paymentId, order_id: orderId,
      user_id: targetUserId, gross_inr: grossInr, base_inr: amountInr, gst_inr: gstInr,
      gst_rate: 0.18, status: 'recorded',
    }, { onConflict: 'provider,event_id' });
    if (taxRecordError) throw new Error(`GST ledger write failed: ${taxRecordError.message}`);

    const result = await creditDepositResilient(supabase, targetUserId, {
      amount: amountInr,
      description: `Razorpay wallet deposit (${paymentId})`,
      paymentId: providerPaymentId,
      fullName: 'CrunchWebServices Customer',
      email: typeof payment.email === 'string' ? payment.email : '',
    });

    await updateWebhookEventStatus(supabase, 'razorpay', eventId, 'processed');

    if (!result.already_credited) {
      await appendAuditLogResilient(
        supabase,
        targetUserId,
        'deposit_webhook',
        'wallet',
        providerPaymentId,
        `Razorpay webhook credited base ₹${amountInr.toFixed(2)}; GST ₹${gstInr.toFixed(2)} separately recorded; gross ₹${grossInr.toFixed(2)} (${paymentId})`
      );
    }

    return NextResponse.json({
      ok: true,
      payment_id: paymentId,
      amount: amountInr,
      base_inr: amountInr,
      gst_inr: gstInr,
      gross_inr: grossInr,
      balance: result.balance,
      already_credited: Boolean(result.already_credited),
    }, { headers });
  } catch (error) {
    await updateWebhookEventStatus(supabase, 'razorpay', eventId, 'failed');
    console.error('Razorpay webhook credit failed.', { paymentId, orderId, error });
    return NextResponse.json({ error: 'Wallet credit could not be confirmed; Razorpay may retry.' }, { status: 503, headers });
  }
}
