import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  listResourcesResilient,
} from '@/lib/consoleDb';
import { getR2Credentials, requestR2 } from '@/lib/r2';

interface BucketBody {
  name?: string;
  tier?: 'standard' | 'archive';
  test_mode?: boolean;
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

  const name = (body.name || '').trim().toLowerCase();
  const tier = body.tier === 'archive' ? 'archive' : 'standard';
  const testMode = Boolean(body.test_mode);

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

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const providerToken = process.env.CLOUDFLARE_API_TOKEN;
  const r2Credentials = getR2Credentials();
  let detail = `CWS S3 Object Storage Core · ${tier}${testMode ? ' · sandbox' : ''}`;

  if (!testMode && (!accountId || (!providerToken && !r2Credentials))) {
    return NextResponse.json({ error: 'Real S3 bucket provisioning unavailable: Cloudflare account and API/R2 credentials are required. Sandbox only with test_mode=true.' }, { status: 503 });
  }
  if (!testMode) {
    try {
      if (providerToken) {
        const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${providerToken}` },
          body: JSON.stringify({ name, storageClass: tier === 'archive' ? 'InfrequentAccess' : 'Standard' }),
          signal: AbortSignal.timeout(12000),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || json.success !== true) {
          console.error('Cloudflare R2 bucket provisioning failed.', { status: res.status });
          return NextResponse.json({ error: 'Cloudflare R2 could not create the bucket. No resource marked active.' }, { status: 502 });
        }
        detail = `CWS S3 Object Storage Core · ${tier} · active`;
      } else {
        const response = await requestR2(accountId!, r2Credentials!, 'PUT', name);
        if (!response.ok) return NextResponse.json({ error: 'Cloudflare R2 bucket creation failed. No resource marked active.' }, { status: 502 });
        detail = `CWS S3 Object Storage Core · ${tier} · active`;
      }
    } catch (error) {
      console.error('Cloudflare R2 provisioning request failed.', error);
      return NextResponse.json({ error: 'Cloudflare R2 provider unreachable. No resource marked active.' }, { status: 502 });
    }
  } else {
    detail = `${detail} · sandbox test-launch`;
  }

  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: 'storage',
    region: 'auto',
    size: tier === 'archive' ? 'Archive · 0 GB' : 'Standard · 0 GB',
    hourly_rate: 0,
    status: testMode ? 'paused' : 'running',
    status_detail: detail,
    external_id: name,
  });

  return NextResponse.json({ resource, monthly_per_gb: 2.1 }, { status: 201 });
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

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const providerToken = process.env.CLOUDFLARE_API_TOKEN;
  const r2Credentials = getR2Credentials();
  if (accountId && (providerToken || r2Credentials) && bucket.external_id) {
    try {
      if (providerToken) {
        await fetch(`https://api.cloudflare.com/client/v4/accounts/${accountId}/r2/buckets/${encodeURIComponent(bucket.external_id)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${providerToken}` },
          signal: AbortSignal.timeout(10000),
        });
      } else if (r2Credentials) {
        await requestR2(accountId, r2Credentials, 'DELETE', bucket.external_id);
      }
    } catch {
      // Remove record cleanly regardless of remote timeout
    }
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  return NextResponse.json({ ok: true });
}
