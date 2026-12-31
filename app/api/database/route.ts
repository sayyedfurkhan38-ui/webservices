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
import { createNeonPostgresProject, deleteNeonProject } from '@/lib/providers/neon';
import { isProviderError } from '@/lib/providers/http';
import { DATABASE_HOURLY_RATE } from '@/lib/pricing';
import { checkResourceQuotaAndBudget } from '@/lib/quotas';

export const dynamic = 'force-dynamic';

const HOURLY_RATE = DATABASE_HOURLY_RATE;
const REGIONS = new Set(['aws-ap-southeast-1', 'aws-ap-southeast-2', 'aws-us-east-1', 'aws-us-west-2', 'aws-eu-central-1']);

interface DatabaseBody {
  name?: string;
  region?: string;
  engine?: string;
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'database:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const resources = await listResourcesResilient(authGate.supabase, authGate.userId, { kinds: ['database'] });
  return NextResponse.json({ resources }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  let body: DatabaseBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const authGate = await requirePositiveWallet(req, 'database:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const requestedEngine = (body.engine || 'postgres').trim().toLowerCase();
  if (requestedEngine !== 'postgres' && requestedEngine !== 'vector') {
    return NextResponse.json(
      { error: `Engine "${requestedEngine}" is NOT AVAILABLE. Neon supports PostgreSQL only (with optional pgvector extension).` },
      { status: 400 }
    );
  }
  const engine = requestedEngine === 'vector' ? 'vector' : 'postgres';

  const name = (body.name || '').trim();
  const region = (body.region || 'aws-ap-southeast-1').trim();
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{2,39}$/.test(name)) {
    return NextResponse.json({ error: 'Name must be 3-40 characters and start with a letter.' }, { status: 400 });
  }
  if (!REGIONS.has(region)) return NextResponse.json({ error: 'Unsupported database region.' }, { status: 400 });

  if (authGate.wallet.auto_paused || authGate.wallet.balance < HOURLY_RATE) {
    return NextResponse.json({
      error: `A minimum wallet balance of ₹${HOURLY_RATE.toFixed(2)} is required. Top up via Razorpay in Billing.`,
    }, { status: 402 });
  }

  const quota = await checkResourceQuotaAndBudget(authGate.supabase, authGate.userId, 'database', HOURLY_RATE);
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  let project;
  try {
    project = await createNeonPostgresProject(name, region);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'CWS Managed PostgreSQL provisioning failed.' }, { status: 502 });
  }

  const pgVersion = project.pg_version ? `PostgreSQL ${project.pg_version}` : 'PostgreSQL';
  const detail = engine === 'vector'
    ? `CWS Managed ${pgVersion} · Run CREATE EXTENSION vector; after connecting`
    : `CWS Managed ${pgVersion} · active`;

  let resource;
  try {
    resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind: 'database',
      region,
      size: engine === 'vector' ? `CWS ${pgVersion} (pgvector-ready)` : `CWS ${pgVersion}`,
      hourly_rate: HOURLY_RATE,
      status: 'running',
      status_detail: detail,
      external_id: project.id,
    });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Neon database created but database persistence failed.',
      provider_resource_id: project.id,
      reconciliation_required: true,
    }, { status: 503 });
  }

  try {
    await recordUsageResilient(authGate.supabase, authGate.userId, {
      amount: HOURLY_RATE,
      description: `Launch CWS Managed PostgreSQL ${name} — first hour`,
      service: 'database',
      quantity: 1,
      unit: 'hour',
      resource_id: resource.id,
      idempotency_key: `launch:${resource.id}:hour1`,
    });
  } catch (billingError) {
    console.error('Neon database provisioned but wallet charge failed.', { resourceId: resource.id, billingError });
    return NextResponse.json({
      resource,
      connection_uri: project.connection_uri || '',
      billing_warning: 'Database provisioned, but first-hour wallet charge could not be confirmed.',
    }, { status: 201 });
  }

  return NextResponse.json({
    resource,
    connection_uri: project.connection_uri || '',
    note: engine === 'vector' ? 'Enable pgvector by running: CREATE EXTENSION IF NOT EXISTS vector;' : undefined,
  }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'database:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource || resource.kind !== 'database') {
    return NextResponse.json({ error: 'Database resource not found.' }, { status: 404 });
  }
  if (!resource.external_id || resource.external_id.startsWith('cws-sql-')) {
    return NextResponse.json({ error: 'Database does not have a verified Neon project ID.' }, { status: 409 });
  }

  try {
    await deleteNeonProject(resource.external_id);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not delete Neon database project.' }, { status: 502 });
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', 'database', id, `Deleted Neon project ${resource.name}`);
  return NextResponse.json({ ok: true });
}
