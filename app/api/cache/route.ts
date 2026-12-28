import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { deleteResourceResilient, getResourceResilient, insertResourceResilient } from '@/lib/consoleDb';

const REGIONS = new Set(['us-east-1', 'us-west-1', 'eu-west-1', 'eu-central-1', 'ap-southeast-1', 'ap-southeast-2']);
const SANDBOX_DETAIL = 'CWS Managed Cache · sandbox test-launch';

export async function POST(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cache:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  if (body.test_mode !== true) {
    return NextResponse.json({ error: 'Paid cache launch is unavailable pending provider identity, readiness, and deletion verification.' }, { status: 503 });
  }
  const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : '';
  const region = body.region ?? 'us-east-1';
  if (!/^[a-z][a-z0-9_-]{2,39}$/.test(name) || !REGIONS.has(region)) {
    return NextResponse.json({ error: 'Provide a valid cache name and sandbox region.' }, { status: 400 });
  }
  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: 'cache',
    region,
    size: 'Managed Redis',
    hourly_rate: 0,
    status: 'running',
    status_detail: SANDBOX_DETAIL,
    external_id: null,
  });
  return NextResponse.json({ resource, mode: 'sandbox' }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cache:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id.' }, { status: 400 });
  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource || resource.kind !== 'cache') return NextResponse.json({ error: 'Cache resource not found.' }, { status: 404 });
  if (resource.hourly_rate !== 0 || resource.status_detail !== SANDBOX_DETAIL) {
    return NextResponse.json({ error: 'Provider cache ID is unverified. This record requires reconciliation before deletion.' }, { status: 409 });
  }
  const removed = await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  if (!removed) return NextResponse.json({ error: 'Could not remove the cache record.' }, { status: 500 });
  return NextResponse.json({ ok: true, upstream_deleted: false });
}
