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
  const configured = Boolean(apiKey && token && projectId && ['Delhi', 'Chennai'].includes(location));

  if (!configured) {
    return NextResponse.json({
      provider: 'E2E TIR',
      configured: false,
      connected: false,
      message: 'Set E2E_API_KEY, E2E_API_TOKEN, E2E_PROJECT_ID and E2E_LOCATION in Vercel.',
    }, { status: 503 });
  }

  try {
    const url = new URL(`${TIR_BASE}/gpu/plans-and-pricing/list/`);
    url.search = new URLSearchParams({
      service: 'notebook',
      location,
      currency: 'INR',
      apikey: apiKey!,
      project_id: projectId!,
    }).toString();

    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(12000),
    });
    const data = await response.json().catch(() => ({}));
    const plans = data?.data;
    const planCount = Array.isArray(plans) ? plans.length :
      plans && typeof plans === 'object' ? Object.values(plans).reduce((n, v) => n + (Array.isArray(v) ? v.length : 0), 0) : 0;

    return NextResponse.json({
      provider: 'E2E TIR',
      configured: true,
      connected: response.ok && data?.code !== 401 && data?.code !== 403,
      httpStatus: response.status,
      projectId,
      location,
      planCount,
      message: response.ok ? 'TIR API responded. This check does not launch or charge for a VM.' : 'TIR rejected the API request. Verify token permissions, project and location.',
    }, { status: response.ok ? 200 : 502 });
  } catch {
    return NextResponse.json({
      provider: 'E2E TIR',
      configured: true,
      connected: false,
      message: 'TIR API request timed out or could not connect. No resource was created.',
    }, { status: 502 });
  }
}
