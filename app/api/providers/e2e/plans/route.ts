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
  const service = new URL(req.url).searchParams.get('service') || 'notebook';
  const currency = new URL(req.url).searchParams.get('currency') || 'INR';
  const allowedServices = new Set(['notebook', 'container_registry', 'dataset', 'inference_service', 'vector_db', 'pfs', 'reserve_ip']);
  if (!apiKey || !token || !projectId || !['Delhi', 'Chennai'].includes(location)) {
    return NextResponse.json({ error: 'E2E TIR credentials/project/location are missing or invalid.' }, { status: 503 });
  }
  if (!allowedServices.has(service) || !['INR', 'USD'].includes(currency)) {
    return NextResponse.json({ error: 'Unsupported TIR service or currency.' }, { status: 400 });
  }

  const url = new URL(`${BASE}/gpu/plans-and-pricing/list/`);
  url.search = new URLSearchParams({ service, location, currency, apikey: apiKey, project_id: projectId }).toString();
  try {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok || data?.code >= 400 || data?.errors && Object.keys(data.errors).length) {
      return NextResponse.json({ provider: 'E2E TIR', connected: false, httpStatus: response.status, error: 'TIR plan catalog request rejected. Check provider credentials, project permissions and location.' }, { status: 502 });
    }
    return NextResponse.json({ provider: 'E2E TIR', connected: true, projectId, location, service, currency, plans: data?.data ?? data }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return NextResponse.json({ provider: 'E2E TIR', connected: false, error: 'TIR catalog request timed out or failed to connect.' }, { status: 502 });
  }
}
