import { NextResponse } from 'next/server';
import { requirePositiveWallet } from '@/lib/apiWallet';
import { insertResourceResilient, recordUsageResilient } from '@/lib/consoleDb';
import { getServiceRoleClient } from '@/lib/apiWallet';

interface LaunchBody { name?: string; type?: 'vm' | 'gpu'; size?: string; region?: string; test_mode?: boolean; }
const GPU_HOURLY: Record<string, number> = { 'NVIDIA H100 80GB On-Demand': 499, 'NVIDIA H100 80GB Spot': 149, 'NVIDIA L4 24GB': 85, 'H100 80GB': 499, 'A100 80GB': 28, 'L40S 48GB': 12, 'RTX 4090 24GB': 5.5 };
const VM_HOURLY: Record<string, number> = { '1 vCPU / 2 GB': 0.6, '2 vCPU / 4 GB': 1.2, '4 vCPU / 8 GB': 6.5, '8 vCPU / 16 GB': 9.6, '16 vCPU / 32 GB': 19.2 };

export async function POST(req: Request) {
  let body: LaunchBody;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
  if (body.test_mode) return NextResponse.json({ error: 'Sandbox launch is not a real VM/GPU. Provider-backed launch required.' }, { status: 400 });
  const authGate = await requirePositiveWallet(req, 'compute:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const name = (body.name || '').trim();
  const type = body.type === 'gpu' ? 'gpu' : 'vm';
  const region = (body.region || 'ap-south-1').trim();
  const size = (body.size || (type === 'gpu' ? 'NVIDIA L4 24GB' : '4 vCPU / 8 GB')).trim();
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) return NextResponse.json({ error: 'Name must be 3-40 chars: letters, numbers, dots, dashes.' }, { status: 400 });
  const hourly = (type === 'gpu' ? GPU_HOURLY : VM_HOURLY)[size];
  if (!hourly) return NextResponse.json({ error: 'Unsupported compute plan. No resource was created.' }, { status: 400 });
  if (authGate.wallet.auto_paused || authGate.wallet.balance < hourly) return NextResponse.json({ error: `Insufficient prepaid balance (needs ₹${hourly.toFixed(2)}/hr).` }, { status: 402 });
  const supabase = getServiceRoleClient();
  if (!supabase) return NextResponse.json({ error: 'Resource database unavailable; no instance was launched.' }, { status: 503 });
  const e2eToken = process.env.E2E_API_TOKEN;
  if (!e2eToken) return NextResponse.json({ error: 'E2E provider credentials are not configured. No VM/GPU was created.' }, { status: 503 });

  let providerResponse: Response;
  try {
    providerResponse = await fetch('https://api.cloud.e2enetworks.com/v1/instances', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${e2eToken}` },
      body: JSON.stringify({ name, plan: size, region, image: 'Ubuntu 24.04 LTS', resource_type: type }),
      cache: 'no-store', signal: AbortSignal.timeout(20000),
    });
  } catch { return NextResponse.json({ error: 'E2E provisioning request failed. No local resource was recorded.' }, { status: 502 }); }
  const provider = await providerResponse.json().catch(() => ({}));
  const providerId = provider?.id || provider?.instance_id || provider?.data?.id || provider?.data?.instance_id;
  if (!providerResponse.ok || !providerId) return NextResponse.json({ error: 'E2E provider did not confirm provisioning.', provider_status: providerResponse.status, provider_error: provider?.message || provider?.error || undefined }, { status: 502 });

  let resource;
  try {
    resource = await insertResourceResilient(supabase, authGate.userId, {
      name, kind: type === 'gpu' ? 'gpu' : 'compute', region, size, hourly_rate: hourly,
      status: 'provisioning', status_detail: 'Provider accepted create request; instance state awaiting provider status sync.',
      external_id: String(providerId),
    });
  } catch { return NextResponse.json({ error: 'E2E created a resource but local save failed. Reconcile provider instance.', provider_resource_id: providerId }, { status: 503 }); }
  await recordUsageResilient(supabase, authGate.userId, { amount: 0, description: `Instance ${name} provision request; hourly billing starts after provider status is active.`, service: type, quantity: 0, unit: 'hour', resource_id: resource.id });
  return NextResponse.json({ resource, provider_resource_id: providerId, provider_status: provider.status || 'create_accepted' }, { status: 201 });
}
