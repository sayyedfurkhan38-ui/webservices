import { NextResponse } from 'next/server';
import { requireInteractiveUser, withConsoleApi } from '@/lib/apiWallet';
import { getOrgProfileResilient, upsertOrgProfileResilient } from '@/lib/consoleDb';

export const dynamic = 'force-dynamic';

export const GET = withConsoleApi(async (_req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const profile = await getOrgProfileResilient(authGate.supabase, authGate.userId);
  return NextResponse.json({ profile }, { headers: { 'Cache-Control': 'private, no-store' } });
});

export const PUT = withConsoleApi(async (req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const body = await req.json().catch(() => ({}));
  const organizationName = typeof body.organization_name === 'string' ? body.organization_name.trim() : '';
  const legalName = typeof body.legal_name === 'string' ? body.legal_name.trim() : '';
  const billingAddress = typeof body.billing_address === 'string' ? body.billing_address.trim() : '';
  const country = typeof body.country === 'string' ? body.country.trim().toUpperCase() : 'IN';
  const taxId = typeof body.tax_id === 'string' ? body.tax_id.trim().toUpperCase() : '';
  if (!organizationName || organizationName.length > 120 || legalName.length > 160 || billingAddress.length > 500 || !/^[A-Z]{2}$/.test(country) || taxId.length > 32) {
    return NextResponse.json({ error: 'Check the organization name, country, address, and tax ID fields.' }, { status: 400 });
  }
  if (country === 'IN' && taxId && !/^[0-9A-Z]{15}$/.test(taxId)) {
    return NextResponse.json({ error: 'An Indian GSTIN must be 15 letters and numbers.' }, { status: 400 });
  }
  const profile = await upsertOrgProfileResilient(authGate.supabase, authGate.userId, {
    organization_name: organizationName,
    legal_name: legalName,
    billing_address: billingAddress,
    country,
    tax_id: taxId,
  });
  return NextResponse.json({ profile });
});
