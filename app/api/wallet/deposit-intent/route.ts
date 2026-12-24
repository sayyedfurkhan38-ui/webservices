import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/lib/apiWallet';
import { createDepositRequestResilient, listDepositRequestsResilient } from '@/lib/consoleDb';

export const dynamic = 'force-dynamic';

export async function GET() {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const requests = await listDepositRequestsResilient(authGate.supabase, authGate.userId);
  return NextResponse.json({ requests }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  let body: {
    amount?: unknown;
    payment_method?: unknown;
    utr?: unknown;
    company_name?: unknown;
    billing_address?: unknown;
    tax_id?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  const amount = Number(body.amount);
  const paymentMethod = body.payment_method;
  const utr = typeof body.utr === 'string' ? body.utr.trim() : '';
  if (!Number.isFinite(amount) || amount < 100 || amount > 100000) {
    return NextResponse.json({ error: 'Deposit amount must be between 100 and 100,000 in the selected payment currency.' }, { status: 400 });
  }
  if (paymentMethod !== 'upi' && paymentMethod !== 'neft_rtgs' && paymentMethod !== 'wire_invoice') {
    return NextResponse.json({ error: 'Choose a supported payment method.' }, { status: 400 });
  }
  const companyName = typeof body.company_name === 'string' ? body.company_name.trim() : '';
  const billingAddress = typeof body.billing_address === 'string' ? body.billing_address.trim() : '';
  const taxId = typeof body.tax_id === 'string' ? body.tax_id.trim() : '';
  if (paymentMethod === 'wire_invoice' && (!companyName || companyName.length > 120 || billingAddress.length > 500 || taxId.length > 32)) {
    return NextResponse.json({ error: 'Provide a valid company name, billing address, and tax ID.' }, { status: 400 });
  }
  if (paymentMethod !== 'wire_invoice' && !/^[A-Za-z0-9-]{8,40}$/.test(utr)) {
    return NextResponse.json({ error: 'Enter a valid UTR or payment reference (8–40 letters, numbers, or hyphens).' }, { status: 400 });
  }

  const result = await createDepositRequestResilient(authGate.supabase, authGate.userId, {
    amount,
    payment_method: paymentMethod,
    utr: paymentMethod === 'wire_invoice' ? null : utr,
    company_name: companyName,
    billing_address: billingAddress,
    tax_id: taxId,
  });

  if ('duplicate' in result) {
    return NextResponse.json({ error: 'This payment reference has already been submitted.' }, { status: 409 });
  }
  return NextResponse.json({ request: result.request }, { status: 201 });
}
