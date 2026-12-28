import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  listResourcesResilient,
} from '@/lib/consoleDb';
import { getR2Credentials, requestR2 } from '@/lib/r2';
import { isManagedR2BucketDetail, isSandboxBucket, managedR2BucketDetail } from '@/lib/storageSandbox';
import { createManagedR2BucketName, isManagedR2BucketForTenant, MANAGED_R2_BUCKET_PATTERN } from '@/lib/r2ObjectPolicy';

interface BucketBody {
  name?: string;
  tier?: 'standard' | 'archive';
  test_mode?: boolean;
}

function bucketDetail(tier: 'standard' | 'archive', status: 'sandbox' | 'active') {
  return `CWS S3 Object Storage Core · ${tier} · ${status}`;
}
export async function POST(req: Request) {
  let body: BucketBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const authGate = await requirePositiveWallet(req, 'storage:write', { allowZero: true });
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Expected a bucket object.' }, { status: 400 });
  }
  const name = typeof body.name === 'string' ? body.name.trim().toLowerCase() : '';
  if (body.tier !== undefined && body.tier !== 'standard' && body.tier !== 'archive') {
    return NextResponse.json({ error: 'Unsupported storage class.' }, { status: 400 });
  }
  const tier = body.tier === 'archive' ? 'archive' : 'standard';
  const testMode = body.test_mode === true;

  if (!/^[a-z0-9][a-z0-9.-]{2,58}$/.test(name)) {
    return NextResponse.json(
      { error: 'Bucket names must be 3-63 chars: lowercase letters, numbers, dots, dashes.' },
      { status: 400 }
    );
  }

  const existing = await listResourcesResilient(authGate.supabase, authGate.userId, { kinds: ['storage'] });
  if (existing.some((b) => b.name.toLowerCase() === name)) {
    return NextResponse.json({ error: `Bucket "${name}" already exists` }, { status: 409 });
  }

  const detail = testMode ? bucketDetail(tier, 'sandbox') : managedR2BucketDetail(tier);
  const physicalName = testMode ? name : createManagedR2BucketName(authGate.userId);

  if (!testMode) {
    if (!authGate.supabase) return NextResponse.json({ error: 'Durable bucket ownership storage is unavailable.' }, { status: 503 });
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const providerToken = process.env.CLOUDFLARE_API_TOKEN;
    const r2Credentials = getR2Credentials();
    if (!accountId || (!providerToken && !r2Credentials)) {
      return NextResponse.json({ error: 'Bucket provisioning is unavailable.' }, { status: 503 });
    }
    if (tier === 'archive' && !providerToken) {
      return NextResponse.json({ error: 'The configured adapter cannot confirm archive storage class.' }, { status: 501 });
    }
    try {
      if (providerToken) {
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${providerToken}` },
          body: JSON.stringify({ name: physicalName, storageClass: tier === 'archive' ? 'InfrequentAccess' : 'Standard' }),
          redirect: 'error',
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) throw new Error('Cloudflare bucket creation failed');
        const json = await res.json();
        if (json?.success !== true || json.result?.name !== physicalName) throw new Error('Cloudflare bucket creation unconfirmed');
      } else if (r2Credentials) {
        const response = await requestR2(accountId, r2Credentials, 'PUT', physicalName);
        if (response.status !== 200 || response.redirected) throw new Error('R2 bucket creation failed');
      }
    } catch {
      return NextResponse.json({ error: 'Bucket provisioning could not be confirmed.' }, { status: 502 });
    }
  }

  try {
    const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind: 'storage',
      region: 'auto',
      size: tier === 'archive' ? 'Archive · 0 GB' : 'Standard · 0 GB',
      hourly_rate: 0,
      status: 'running',
      status_detail: detail,
      external_id: physicalName,
    }, { requirePersistent: !testMode });
    return NextResponse.json({ resource, storage_mode: testMode ? 'sandbox_memory' : 'r2' }, { status: 201 });
  } catch {
    return NextResponse.json({ error: 'Bucket ownership could not be saved. The provider record may need reconciliation.' }, { status: 503 });
  }
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const bucket = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!bucket || bucket.kind !== 'storage') {
    return NextResponse.json({ error: 'Bucket not found.' }, { status: 404 });
  }

  const localOnly = isSandboxBucket(bucket.status_detail);
  if (!localOnly) {
    // Legacy fallbacks stored the bucket name even when creation was not confirmed.
    const confirmed = bucket.status_detail === bucketDetail('standard', 'active') ||
      bucket.status_detail === bucketDetail('archive', 'active');
    const bucketName = bucket.external_id;
    const tenantManaged = isManagedR2BucketDetail(bucket.status_detail);
    const isManagedName = bucketName !== null && MANAGED_R2_BUCKET_PATTERN.test(bucketName);
    const authorized = tenantManaged || isManagedName
      ? tenantManaged && bucket.table !== 'memory' && isManagedR2BucketForTenant(bucketName, authGate.userId)
      : confirmed;
    if (!authorized || !bucketName) {
      return NextResponse.json({ error: 'Bucket ownership could not be confirmed from the local record.' }, { status: 409 });
    }
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
    const providerToken = process.env.CLOUDFLARE_API_TOKEN;
    const r2Credentials = getR2Credentials();
    if (!accountId || (!providerToken && !r2Credentials)) {
      return NextResponse.json({ error: 'Bucket deletion is unavailable.' }, { status: 503 });
    }
    try {
      if (providerToken) {
        const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${encodeURIComponent(bucketName)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${providerToken}` },
          redirect: 'error',
          signal: AbortSignal.timeout(10000),
        });
        if (!response.ok || (await response.json())?.success !== true) throw new Error('Cloudflare bucket deletion failed');
      } else if (r2Credentials) {
        const response = await requestR2(accountId, r2Credentials, 'DELETE', bucketName);
        if (response.status !== 204 || response.redirected) throw new Error('R2 bucket deletion failed');
      }
    } catch {
      return NextResponse.json({ error: 'Bucket deletion could not be confirmed.' }, { status: 502 });
    }
  }

  const removed = await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  if (!removed) return NextResponse.json({ error: 'Could not remove the bucket record.', upstream_deleted: !localOnly }, { status: 500 });
  return NextResponse.json({ ok: true, upstream_deleted: !localOnly });
}
