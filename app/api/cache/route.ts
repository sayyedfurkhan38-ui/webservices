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
import { createUpstashDatabase, deleteUpstashDatabase } from '@/lib/providers/upstash';
import { isProviderError } from '@/lib/providers/http';
import { CACHE_HOURLY_RATE } from '@/lib/pricing';

export const dynamic = 'force-dynamic';

const HOURLY_RATE = CACHE_HOURLY_RATE;
const REGIONS = new Set(['us-east-1', 'us-west-1', 'eu-west-1', 'eu-central-1', 'ap-southeast-1', 'ap-southeast-2']);

interface CacheBody {
  name?: string;
  region?: string;
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cache:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const resources = await listResourcesResilient(authGate.supabase, authGate.userId, { kinds: ['cache'] });
  return NextResponse.json({ resources }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  let body: CacheBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const authGate = await requirePositiveWallet(req, 'cache:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const name = (body.name || '').trim().toLowerCase();
  const region = (body.region || 'us-east-1').trim();
  if (!/^[a-z][a-z0-9_-]{2,39}$/.test(name)) {
    return NextResponse.json({ error: 'Name must be 3-40 lowercase letters, numbers, underscores, or dashes.' }, { status: 400 });
  }
  if (!REGIONS.has(region)) return NextResponse.json({ error: 'Unsupported cache region.' }, { status: 400 });

  if (authGate.wallet.auto_paused || authGate.wallet.balance < HOURLY_RATE) {
    return NextResponse.json({
      error: `A minimum wallet balance of ₹${HOURLY_RATE.toFixed(2)} is required. Top up via Razorpay in Billing.`,
    }, { status: 402 });
  }

  let db;
  try {
    db = await createUpstashDatabase(name, region);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'CWS Managed Redis provisioning failed.' }, { status: 502 });
  }

  let resource;
  try {
    resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind: 'cache',
      region,
      size: 'CWS Managed Redis (TLS)',
      hourly_rate: HOURLY_RATE,
      status: 'running',
      status_detail: `CWS Managed Redis · ${db.endpoint}`,
      external_id: db.database_id,
    });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Upstash Redis created but database persistence failed.',
      provider_resource_id: db.database_id,
      reconciliation_required: true,
    }, { status: 503 });
  }

  try {
    await recordUsageResilient(authGate.supabase, authGate.userId, {
      amount: HOURLY_RATE,
      description: `Launch CWS Managed Redis ${name} — first hour`,
      service: 'cache',
      quantity: 1,
      unit: 'hour',
      resource_id: resource.id,
      idempotency_key: `launch:${resource.id}:hour1`,
    });
  } catch (billingError) {
    console.error('Upstash cache provisioned but wallet charge failed.', { resourceId: resource.id, billingError });
    return NextResponse.json({
      resource,
      connection_uri: db.connection_uri || '',
      billing_warning: 'Redis cache provisioned, but first-hour wallet charge could not be confirmed.',
    }, { status: 201 });
  }

  return NextResponse.json({ resource, connection_uri: db.connection_uri || '' }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cache:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource || resource.kind !== 'cache') return NextResponse.json({ error: 'Cache resource not found.' }, { status: 404 });
  if (!resource.external_id) {
    return NextResponse.json({ error: 'Cache resource does not have a verified Upstash database_id.' }, { status: 409 });
  }

  try {
    await deleteUpstashDatabase(resource.external_id);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not delete Upstash Redis database.' }, { status: 502 });
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', 'cache', id, `Deleted Upstash Redis ${resource.name}`);
  return NextResponse.json({ ok: true });
}
