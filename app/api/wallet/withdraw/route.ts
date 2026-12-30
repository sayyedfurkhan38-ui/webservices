import { createCipheriv, randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/lib/apiWallet';

export const runtime = 'nodejs';

function encryptAccount(account: string, keyHex: string) {
  const key = Buffer.from(keyHex, 'hex');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(account, 'utf8'), cipher.final()]);
  return [iv.toString('hex'), cipher.getAuthTag().toString('hex'), encrypted.toString('hex')].join(':');
}

export async function POST(request: Request) {
  const auth = await requireInteractiveUser(request);
  if ('response' in auth) return NextResponse.json({ error: auth.response.error }, { status: auth.response.status });
  if (!auth.supabase) return NextResponse.json({ error: 'Supabase client unavailable for this authenticated session.' }, { status: 503 });
  const keyHex = (process.env.CWS_PAYOUT_ENCRYPTION_KEY || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(keyHex)) {
    return NextResponse.json({ error: 'Payout requests are disabled until CWS_PAYOUT_ENCRYPTION_KEY (32-byte hex) is configured.' }, { status: 503 });
  }

  let body: { amount_inr?: unknown; account_holder?: unknown; account_number?: unknown; ifsc?: unknown; idempotency_key?: unknown };
  try { body = await request.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 }); }
  const amount = Number(body.amount_inr);
  const holder = String(body.account_holder || '').trim();
  const account = String(body.account_number || '').replace(/\s/g, '');
  const ifsc = String(body.ifsc || '').trim().toUpperCase();
  const idempotencyKey = String(body.idempotency_key || request.headers.get('idempotency-key') || '').trim();
  if (!Number.isFinite(amount) || amount < 100 || amount > 1000000 || Math.round(amount*100)!==amount*100) {
    return NextResponse.json({ error: 'Withdrawal must be ₹100–₹10,00,000 with paise precision.' }, { status: 400 });
  }
  if (holder.length < 2 || holder.length > 100 || !/^\d{9,18}$/.test(account) || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc) || idempotencyKey.length < 8 || idempotencyKey.length > 100) {
    return NextResponse.json({ error: 'Valid account holder, account number, IFSC and idempotency_key are required.' }, { status: 400 });
  }

  const supabase = auth.supabase;
  const encrypted = encryptAccount(account, keyHex);
  const { data, error } = await supabase.from('payout_requests').insert({
    user_id: auth.userId,
    amount_inr: amount,
    bank_account_holder: holder,
    bank_account_last4: account.slice(-4),
    bank_account_encrypted: encrypted,
    ifsc,
    status: 'pending',
    idempotency_key: idempotencyKey,
  }).select('id, amount_inr, bank_account_last4, ifsc, status, created_at').single();

  if (error?.code === '23505') {
    const { data: existing, error: lookupError } = await supabase.from('payout_requests')
      .select('id, amount_inr, bank_account_last4, ifsc, status, created_at')
      .eq('user_id', auth.userId).eq('idempotency_key', idempotencyKey).maybeSingle();
    if (!lookupError && existing) return NextResponse.json({ request: existing, duplicate: true });
  }
  if (error || !data) {
    console.error('Payout request persistence failed.', error);
    return NextResponse.json({ error: 'Could not submit payout request. Confirm Supabase migration/RLS is applied.' }, { status: 503 });
  }
  return NextResponse.json({ request: data, message: 'Request submitted for manual admin approval. No bank transfer has been initiated.' }, { status: 201 });
}
