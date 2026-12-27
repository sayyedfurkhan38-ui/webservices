import { NextResponse } from 'next/server';
import { requirePositiveWallet } from '@/lib/apiWallet';
import { insertResourceResilient, recordUsageResilient } from '@/lib/consoleDb';

interface LaunchBody {
  name?: string;
  type?: 'vm' | 'gpu';
  size?: string;
  region?: string;
  test_mode?: boolean;
}

const GPU_HOURLY: Record<string, number> = {
  'NVIDIA H100 80GB On-Demand': 499.0,
  'NVIDIA H100 80GB Spot': 149.0,
  'NVIDIA L4 24GB': 85.0,
  'H100 80GB': 499.0,
  'A100 80GB': 28.0,
  'L40S 48GB': 12.0,
  'RTX 4090 24GB': 5.5,
};

const VM_HOURLY: Record<string, number> = {
  '1 vCPU / 2 GB': 0.6,
  '2 vCPU / 4 GB': 1.2,
  '4 vCPU / 8 GB': 6.5,
  '8 vCPU / 16 GB': 9.6,
  '16 vCPU / 32 GB': 19.2,
};

export async function POST(req: Request) {
  let body: LaunchBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const testMode = Boolean(body.test_mode);
  const authGate = await requirePositiveWallet(req, 'compute:write', { allowZero: testMode });
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const name = (body.name || '').trim();
  const type = body.type === 'gpu' ? 'gpu' : 'vm';
  const region = (body.region || 'ap-south-1').trim();
  const size = (body.size || (type === 'gpu' ? 'NVIDIA L4 24GB' : '4 vCPU / 8 GB')).trim();

  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) {
    return NextResponse.json(
      { error: 'Name must be 3-40 chars: letters, numbers, dots, dashes.' },
      { status: 400 }
    );
  }

  const rates = type === 'gpu' ? GPU_HOURLY : VM_HOURLY;
  const hourly = testMode ? 0 : (rates[size] ?? 6.5);

  if (!testMode && (authGate.wallet.auto_paused || authGate.wallet.balance < hourly)) {
    return NextResponse.json(
      { error: `Insufficient prepaid balance (needs ₹${hourly.toFixed(2)}/hr). Top up via Razorpay in Billing or enable Sandbox Test-Launch.` },
      { status: 402 }
    );
  }

  let externalId: string | null = null;
  let detail = `${type === 'gpu' ? 'CWS GPU Fabric' : 'CWS Compute'} · ${size} · ${region}`;
  let providerStatus: 'running' | 'failed' = 'failed';

  const e2eToken = process.env.E2E_API_TOKEN;
  if (!testMode && e2eToken) {
    try {
      const res = await fetch('https://api.cloud.e2enetworks.com/v1/instances', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${e2eToken}` },
        body: JSON.stringify({ name, plan: size, region, image: 'Ubuntu 24.04 LTS' }),
        signal: AbortSignal.timeout(12000),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.id) {
        externalId = String(json.id);
        detail = `${detail} · provider accepted launch; verify actual state`; 
        providerStatus = 'running';
      } else {
        console.error('E2E Networks provisioning failed.', { status: res.status, provider: 'e2e' });
        return NextResponse.json({ error: 'Compute provider could not provision this resource. No resource was marked running or charged. Check E2E API access and supported plan/region.' }, { status: 502 });
      }
    } catch (error) {
      console.error('E2E Networks provisioning request failed.', error);
      return NextResponse.json({ error: 'Compute provider is unreachable. No resource was marked running or charged.' }, { status: 502 });
    }
  } else {
    if (!testMode) {
      return NextResponse.json({ error: 'Real VM/GPU provisioning is unavailable: E2E_API_TOKEN is not configured. Use Sandbox Test-Launch only for UI testing.' }, { status: 503 });
    }
    detail = `${detail} · sandbox test-launch`;
  }

  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: type === 'gpu' ? 'gpu' : 'compute',
    region,
    size,
    hourly_rate: hourly,
    status: testMode ? 'stopped' : providerStatus,
    status_detail: detail,
    external_id: externalId,
  });

  if (!testMode && hourly > 0) {
    await recordUsageResilient(authGate.supabase, authGate.userId, {
      amount: hourly,
      description: `Launch ${name} (${size}) — first hour`,
      service: type === 'gpu' ? 'gpu' : 'compute',
      quantity: 1,
      unit: 'hour',
      resource_id: resource.id,
    });
  }

  return NextResponse.json({ resource }, { status: 201 });
}
