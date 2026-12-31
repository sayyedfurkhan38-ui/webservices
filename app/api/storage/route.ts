import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  appendAuditLogResilient,
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  listResourcesResilient,
} from '@/lib/consoleDb';
import { createR2Bucket, deleteR2Bucket } from '@/lib/providers/cloudflare';
import { isProviderError } from '@/lib/providers/http';
import { checkResourceQuotaAndBudget } from '@/lib/quotas';

export const dynamic = 'force-dynamic';

interface BucketBody {
  name?: string;
  tier?: 'standard' | 'archive';
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'storage:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const buckets = await listResourcesResilient(authGate.supabase, authGate.userId, { kinds: ['storage'] });
  return NextResponse.json({ resources: buckets }, { headers: { 'Cache-Control': 'private, no-store' } });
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

  const quota = await checkResourceQuotaAndBudget(authGate.supabase, authGate.userId, 'storage', 0);
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  let created;
  try {
    created = await createR2Bucket(name, tier);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Cloudflare R2 bucket creation failed.' }, { status: 502 });
  }

  let resource;
  try {
    resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind: 'storage',
      region: 'auto',
      size: tier === 'archive' ? 'Archive (R2 IA)' : 'Standard (R2)',
      hourly_rate: 0,
      status: 'running',
      status_detail: `Cloudflare R2 · ${tier} · provisioned via ${created.via}`,
      external_id: created.bucket,
    });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Bucket provisioned in R2 but database persistence failed.',
      provider_resource_id: created.bucket,
      reconciliation_required: true,
    }, { status: 503 });
  }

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

  try {
    await deleteR2Bucket(bucket.external_id || bucket.name);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Cloudflare R2 bucket deletion failed.' }, { status: 502 });
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', 'storage', id, `Deleted R2 bucket ${bucket.name}`);
  return NextResponse.json({ ok: true });
}
