import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';

const TIR_BASE = 'https://api.e2enetworks.com/myaccount/api/v1/gpu';

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'compute:read');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const apiKey = process.env.E2E_API_KEY;
  const token = process.env.E2E_API_TOKEN;
  const projectId = process.env.E2E_PROJECT_ID;
  const location = process.env.E2E_LOCATION || 'Delhi';

  if (!apiKey || !token || !projectId || !['Delhi', 'Chennai'].includes(location)) {
    return NextResponse.json({
      provider: 'E2E TIR',
      configured: false,
      connected: false,
      message: 'Set E2E_API_KEY, E2E_API_TOKEN, E2E_PROJECT_ID and E2E_LOCATION in Vercel.',
    }, { status: 503 });
  }

  try {
    const url = new URL(`${TIR_BASE}/plans-and-pricing/list/`);
    url.searchParams.set('service', 'notebook');
    url.searchParams.set('location', location);
    url.searchParams.set('currency', 'INR');
    url.searchParams.set('apikey', apiKey);
    url.searchParams.set('project_id', projectId);

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    const data: unknown = await response.json().catch(() => ({}));
    const payload = data && typeof data === 'object' ? data as Record<string, unknown> : {};
    const plans = payload.data;
    const planCount = Array.isArray(plans)
      ? plans.length
      : plans && typeof plans === 'object'
        ? Object.values(plans as Record<string, unknown>).reduce<number>(
            (count, value) => count + (Array.isArray(value) ? value.length : 0), 0)
        : 0;
    const providerCode = payload.code;
    const providerErrors = payload.errors;
    const connected = response.ok && providerCode !== 401 && providerCode !== 403
      && !(providerErrors && typeof providerErrors === 'object' && Object.keys(providerErrors).length > 0);

    return NextResponse.json({
      provider: 'E2E TIR',
      configured: true,
      connected,
      httpStatus: response.status,
      projectId,
      location,
      planCount,
      message: connected
        ? 'TIR API responded. This check does not launch or charge for a VM.'
        : 'TIR rejected the API request. Verify token permissions, project and location.',
    }, { status: connected ? 200 : 502 });
  } catch {
    return NextResponse.json({
      provider: 'E2E TIR',
      configured: true,
      connected: false,
      message: 'TIR API request timed out or could not connect. No resource was created.',
    }, { status: 502 });
  }
}
