import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  appendAuditLogResilient,
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  listResourcesResilient,
  recordUsageResilient,
} from '@/lib/consoleDb';
import { createE2ENode, deleteE2ENode } from '@/lib/providers/e2e';
import { isProviderError } from '@/lib/providers/http';

export const dynamic = 'force-dynamic';

interface LaunchBody {
  name?: string;
  type?: 'vm' | 'gpu';
  size?: string;
  region?: string;
  image?: string;
}

const GPU_HOURLY: Record<string, number> = {
  'NVIDIA H100 80GB On-Demand': 599.0,
  'NVIDIA H100 80GB Spot': 179.0,
  'NVIDIA L4 24GB': 89.0,
  'H100 80GB': 599.0,
  'A100 80GB': 349.0,
  'L40S 48GB': 179.0,
  'RTX 4090 24GB': 5.5,
};

const VM_HOURLY: Record<string, number> = {
  '1 vCPU / 2 GB': 0.6,
  '2 vCPU / 4 GB': 1.2,
  '4 vCPU / 8 GB': 6.5,
  '8 vCPU / 16 GB': 9.6,
  '16 vCPU / 32 GB': 19.2,
};

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'compute:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const resources = await listResourcesResilient(authGate.supabase, authGate.userId, {
    kinds: ['compute', 'gpu'],
  });
  return NextResponse.json({ resources }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  let body: LaunchBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const authGate = await requirePositiveWallet(req, 'compute:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const name = (body.name || '').trim();
  const type = body.type === 'gpu' ? 'gpu' : 'vm';
  const region = (body.region || 'ap-south-1').trim();
  const size = (body.size || (type === 'gpu' ? 'NVIDIA L4 24GB' : '4 vCPU / 8 GB')).trim();
  const image = (body.image || 'Ubuntu-24.04-LTS').trim();

  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) {
    return NextResponse.json(
      { error: 'Name must be 3-40 chars: letters, numbers, dots, dashes.' },
      { status: 400 }
    );
  }

  const rates = type === 'gpu' ? GPU_HOURLY : VM_HOURLY;
  if (!Object.hasOwn(rates, size)) {
    return NextResponse.json(
      { error: `Unsupported ${type === 'gpu' ? 'GPU' : 'compute'} plan: "${size}".` },
      { status: 400 }
    );
  }
  const hourly = rates[size];

  if (authGate.wallet.auto_paused || authGate.wallet.balance < hourly) {
    return NextResponse.json(
      { error: `Insufficient prepaid balance (needs ₹${hourly.toFixed(2)}/hr). Top up via Razorpay in Billing.` },
      { status: 402 }
    );
  }

  let node;
  try {
    node = await createE2ENode({ name, plan: size, image, region });
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'E2E Networks provisioning failed.' }, { status: 502 });
  }

  const detail = [
    `E2E Networks · ${size} · ${region}`,
    node.status,
    node.public_ip ? `IP ${node.public_ip}` : null,
  ].filter(Boolean).join(' · ');

  let resource;
  try {
    resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind: type === 'gpu' ? 'gpu' : 'compute',
      region,
      size,
      hourly_rate: hourly,
      status: node.status.toLowerCase().includes('off') ? 'paused' : 'running',
      status_detail: detail,
      external_id: node.id,
    });
  } catch (persistError) {
    console.error('Compute node provisioned on E2E Networks but Supabase insert failed.', { nodeId: node.id, persistError });
    return NextResponse.json({
      error: persistError instanceof Error ? persistError.message : 'Instance provisioned on E2E Networks but could not be saved to Supabase.',
      provider_resource_id: node.id,
      reconciliation_required: true,
    }, { status: 503 });
  }

  try {
    await recordUsageResilient(authGate.supabase, authGate.userId, {
      amount: hourly,
      description: `Launch ${name} (${size}) — first hour`,
      service: type === 'gpu' ? 'gpu' : 'compute',
      quantity: 1,
      unit: 'hour',
      resource_id: resource.id,
      idempotency_key: `launch:${resource.id}:hour1`,
    });
  } catch (billingError) {
    console.error('Compute launched but first-hour wallet charge failed.', { resourceId: resource.id, billingError });
    return NextResponse.json({
      resource,
      billing_warning: 'Instance provisioned, but first-hour wallet charge could not be confirmed. Do not retry launch.',
    }, { status: 201 });
  }

  return NextResponse.json({ resource, provider_node: node }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'compute:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource || (resource.kind !== 'compute' && resource.kind !== 'gpu')) {
    return NextResponse.json({ error: 'Compute instance not found.' }, { status: 404 });
  }

  if (!resource.external_id || resource.external_id.startsWith('cws-')) {
    return NextResponse.json({ error: 'Resource does not have a verified E2E Networks provider ID.' }, { status: 409 });
  }

  try {
    await deleteE2ENode(resource.external_id);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not terminate instance on E2E Networks.' }, { status: 502 });
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'terminate', resource.kind, id, `Terminated ${resource.name} (${resource.external_id})`);
  return NextResponse.json({ ok: true });
}
