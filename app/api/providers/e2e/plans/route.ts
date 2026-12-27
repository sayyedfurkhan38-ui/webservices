import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';

const BASE = 'https://api.e2enetworks.com/myaccount/api/v1/gpu';

export async function GET(req: Request) {
  const gate = await requireAuthenticatedUser(req, 'compute:read');
  if ('response' in gate) return NextResponse.json({ error: gate.response.error }, { status: gate.response.status });

  const apiKey = process.env.E2E_API_KEY;
  const token = process.env.E2E_API_TOKEN;
  const projectId = process.env.E2E_PROJECT_ID;
  const location = process.env.E2E_LOCATION || 'Delhi';
  const params = new URL(req.url).searchParams;
  const service = params.get('service') || 'notebook';
  const currency = params.get('currency') || 'INR';
  const allowedServices = new Set(['notebook', 'container_registry', 'dataset', 'inference_service', 'vector_db', 'pfs', 'reserve_ip']);
  if (!apiKey || !token || !projectId || !['Delhi', 'Chennai'].includes(location)) {
    return NextResponse.json({ error: 'E2E TIR credentials/project/location are missing or invalid.' }, { status: 503 });
  }
  if (!allowedServices.has(service) || !['INR', 'USD'].includes(currency)) {
    return NextResponse.json({ error: 'Unsupported TIR service or currency.' }, { status: 400 });
  }

  const url = new URL(`${BASE}/plans-and-pricing/list/`);
  url.searchParams.set('service', service);
  url.searchParams.set('location', location);
  url.searchParams.set('currency', currency);
  url.searchParams.set('apikey', apiKey);
  url.searchParams.set('project_id', projectId);
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    const data: unknown = await response.json().catch(() => null);
    const payload = data && typeof data === 'object' ? data as Record<string, unknown> : {};
    const providerErrors = payload.errors;
    if (!response.ok || Number(payload.code) >= 400
      || (providerErrors && typeof providerErrors === 'object' && Object.keys(providerErrors).length > 0)) {
      return NextResponse.json({ provider: 'E2E TIR', connected: false, httpStatus: response.status, error: 'TIR plan catalog request rejected. Check provider credentials, project permissions and location.' }, { status: 502 });
    }
    return NextResponse.json({ provider: 'E2E TIR', connected: true, projectId, location, service, currency, plans: payload.data ?? data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ provider: 'E2E TIR', connected: false, error: 'TIR catalog request timed out or failed to connect.' }, { status: 502 });
  }
}
