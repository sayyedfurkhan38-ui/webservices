import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { insertResourceResilient } from '@/lib/consoleDb';

const GPU_SIZES = new Set(['NVIDIA H100 80GB On-Demand', 'NVIDIA H100 80GB Spot', 'NVIDIA L4 24GB', 'H100 80GB', 'A100 80GB', 'L40S 48GB', 'RTX 4090 24GB']);
const VM_SIZES = new Set(['1 vCPU / 2 GB', '2 vCPU / 4 GB', '4 vCPU / 8 GB', '8 vCPU / 16 GB', '16 vCPU / 32 GB']);
const REGIONS = new Set(['ap-south-1', 'ap-south-2', 'ap-southeast-1', 'us-east-1']);

export async function POST(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'compute:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (body.test_mode !== true) {
    return NextResponse.json({ error: 'Paid compute launch is unavailable pending provider plan, project, and lifecycle verification.' }, { status: 503 });
  }
  const type = body.type ?? 'vm';
  if (type !== 'vm' && type !== 'gpu') return NextResponse.json({ error: 'Unsupported compute type.' }, { status: 400 });
  const sizes = type === 'gpu' ? GPU_SIZES : VM_SIZES;
  const size = body.size ?? (type === 'gpu' ? 'NVIDIA L4 24GB' : '4 vCPU / 8 GB');
  const region = body.region ?? 'ap-south-1';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name) || !sizes.has(size) || !REGIONS.has(region)) {
    return NextResponse.json({ error: 'Provide a valid resource name, sandbox size, and region.' }, { status: 400 });
  }
  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: type === 'gpu' ? 'gpu' : 'compute',
    region,
    size,
    hourly_rate: 0,
    status: 'running',
    status_detail: `${size} · ${region} · sandbox test-launch`,
    external_id: `cws-${type}-${randomUUID().slice(0, 8)}`,
  });
  return NextResponse.json({ resource, mode: 'sandbox' }, { status: 201 });
}
