import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import { deleteResourceResilient, getResourceResilient, insertResourceResilient, listResourcesResilient } from '@/lib/consoleDb';
import { getR2Credentials, requestR2 } from '@/lib/r2';

interface BucketBody { name?: string; tier?: 'standard' | 'archive'; test_mode?: boolean; }
export async function POST(req: Request) {
  let body: BucketBody;
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
  if (body.test_mode) return NextResponse.json({ error: 'Sandbox bucket is not a real Cloudflare R2 bucket. Provider-backed launch required.' }, { status: 400 });
  const authGate = await requirePositiveWallet(req, 'storage:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const name = (body.name || '').trim().toLowerCase();
  const tier = body.tier === 'archive' ? 'archive' : 'standard';
  if (!/^[a-z0-9][a-z0-9.-]{2,58}$/.test(name)) return NextResponse.json({ error: 'Bucket names must be 3-63 chars: lowercase letters, numbers, dots, dashes.' }, { status: 400 });
  const existing = await listResourcesResilient(authGate.supabase, authGate.userId, { kinds: ['storage'] });
  if (existing.some((bucket) => bucket.name.toLowerCase() === name)) return NextResponse.json({ error: `Bucket "${name}" already exists` }, { status: 409 });
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const credentials = getR2Credentials();
  if (!accountId || (!token && !credentials)) return NextResponse.json({ error: 'Cloudflare R2 credentials are not configured. No bucket was created.' }, { status: 503 });

  let response: Response;
  try {
    if (token) {
      response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ name, storageClass: tier === 'archive' ? 'InfrequentAccess' : 'Standard' }),
        cache: 'no-store', signal: AbortSignal.timeout(15000),
      });
    } else {
      response = await requestR2(accountId, credentials!, 'PUT', name);
    }
  } catch { return NextResponse.json({ error: 'Cloudflare R2 provisioning request failed. No local resource was recorded.' }, { status: 502 }); }
  const provider = token ? await response.json().catch(() => ({})) : {};
  if (!response.ok || (token && provider.success !== true)) return NextResponse.json({ error: 'Cloudflare R2 rejected bucket creation.', provider_status: response.status, provider_errors: provider.errors || undefined }, { status: 502 });

  let resource;
  try {
    resource = await insertResourceResilient(authGate.supabase, authGate.userId, { name, kind: 'storage', region: 'auto', size: tier === 'archive' ? 'Archive · 0 GB' : 'Standard · 0 GB', hourly_rate: 0, status: 'running', status_detail: 'Cloudflare R2 provider confirmed bucket creation', external_id: name });
  } catch { return NextResponse.json({ error: 'Cloudflare R2 bucket created but local persistence failed. Reconcile provider bucket.', provider_bucket: name }, { status: 503 }); }
  return NextResponse.json({ resource, monthly_per_gb: 2.1 }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  const bucket = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!bucket || bucket.kind !== 'storage') return NextResponse.json({ error: 'Bucket not found.' }, { status: 404 });
  if (!bucket.external_id) return NextResponse.json({ error: 'No verified provider bucket ID; refusing local-only deletion.' }, { status: 409 });
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  const credentials = getR2Credentials();
  if (!accountId || (!token && !credentials)) return NextResponse.json({ error: 'Cloudflare R2 credentials are not configured. Bucket was not deleted.' }, { status: 503 });
  let response: Response;
  try {
    if (token) response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${encodeURIComponent(bucket.external_id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(12000) });
    else response = await requestR2(accountId, credentials!, 'DELETE', bucket.external_id);
  } catch { return NextResponse.json({ error: 'Cloudflare R2 deletion request failed; local record retained.' }, { status: 502 }); }
  const provider = token ? await response.json().catch(() => ({})) : {};
  if (!response.ok || (token && provider.success !== true)) return NextResponse.json({ error: 'Cloudflare R2 refused deletion; local record retained.', provider_status: response.status }, { status: 502 });
  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  return NextResponse.json({ ok: true, provider_deleted: true });
}


export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:read');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const resources = await listResourcesResilient(authGate.supabase,authGate.userId,{kinds:['storage']});
  return NextResponse.json({buckets:resources});
}
