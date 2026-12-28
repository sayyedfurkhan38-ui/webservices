import { NextResponse } from 'next/server';
import { randomBytes, randomUUID } from 'crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  recordUsageResilient,
} from '@/lib/consoleDb';

const HOURLY_RATE = 4.9;
const REGIONS = new Set(['aws-ap-southeast-1', 'aws-ap-southeast-2', 'aws-us-east-1', 'aws-us-west-2', 'aws-eu-central-1']);

const NEON_PROJECTS_URL = 'https://console.neon.tech/api/v2/projects';

interface NeonOperation {
  id: string;
  status: string;
}

async function waitForNeonOperations(
  projectUrl: string,
  apiKey: string,
  operations: NeonOperation[],
  signal: AbortSignal
) {
  if (!Array.isArray(operations)) throw new Error('Missing Neon operations');
  await Promise.all(operations.map(async (operation) => {
    if (typeof operation?.id !== 'string' || !operation.id) throw new Error('Missing Neon operation ID');
    let status = operation.status;
    while (status !== 'finished' && status !== 'skipped') {
      if (!['scheduling', 'running', 'cancelling'].includes(status)) throw new Error('Neon operation not confirmed');
      await delay(500, undefined, { signal });
      const response = await fetch(`${projectUrl}/operations/${encodeURIComponent(operation.id)}`, {
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: 'no-store',
        redirect: 'error',
        signal,
      });
      if (!response.ok) throw new Error('Neon operation status unavailable');
      const { operation: current } = await response.json();
      if (current?.id !== operation.id) throw new Error('Unexpected Neon operation');
      status = current.status;
    }
  }));
}

async function deleteNeonProject(projectUrl: string, projectId: string, apiKey: string) {
  const response = await fetch(projectUrl, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const { project } = await response.json();
  return project?.id === projectId;
}
interface DatabaseBody {
  name?: string;
  region?: string;
  engine?: 'postgres' | 'vector';
  test_mode?: boolean;
}

export async function POST(req: Request) {
  let body: DatabaseBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const testMode = body.test_mode === true;
  const authGate = await requirePositiveWallet(req, 'database:write', { allowZero: testMode });
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const name = (body.name || '').trim();
  const region = (body.region || 'aws-ap-southeast-1').trim();
  const engine = body.engine === 'vector' ? 'vector' : 'postgres';
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{2,39}$/.test(name)) {
    return NextResponse.json({ error: 'Name must be 3-40 characters and start with a letter.' }, { status: 400 });
  }
  if (!REGIONS.has(region)) return NextResponse.json({ error: 'Unsupported database region.' }, { status: 400 });
  if (!testMode && engine === 'vector') {
    return NextResponse.json({ error: 'Live vector provisioning is unavailable: the pgvector extension is not configured.' }, { status: 501 });
  }

  const hourly = testMode ? 0 : HOURLY_RATE;
  if (!testMode && authGate.wallet.balance < hourly) {
    return NextResponse.json({
      error: `A minimum wallet balance of ₹${HOURLY_RATE.toFixed(2)} is required. Top up via Razorpay in Billing or enable Sandbox Test-Launch.`,
    }, { status: 402 });
  }

  let projectId: string;
  let connectionUri: string;
  const detail = engine === 'vector' ? 'CWS Vector DB (pgvector)' : 'CWS Managed SQL · PostgreSQL 16';

  if (testMode) {
    projectId = `cws-sql-${randomUUID().slice(0, 8)}`;
    connectionUri = `postgresql://cws_admin:${randomBytes(12).toString('base64url')}@${name.toLowerCase()}.${region}.db.crunchwebservices.internal/cwsdb?sslmode=require`;
  } else {
    const apiKey = process.env.NEON_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Database provisioning is unavailable.' }, { status: 503 });

    let partialProject: { id: string; url: string } | undefined;
    const signal = AbortSignal.timeout(25000);
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` };
    try {
      const createResponse = await fetch(NEON_PROJECTS_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({ project: { name, region_id: region } }),
        cache: 'no-store',
        redirect: 'error',
        signal,
      });
      if (!createResponse.ok) throw new Error('Neon project creation failed');
      const created = await createResponse.json();
      const id = created?.project?.id;
      if (typeof id !== 'string' || !id) throw new Error('Missing Neon project ID');
      const projectUrl = `${NEON_PROJECTS_URL}/${encodeURIComponent(id)}`;
      partialProject = { id, url: projectUrl };
      const branchId = created.branch?.id;
      const databaseName = created.databases?.[0]?.name;
      const host = created.endpoints?.[0]?.host;
      if (typeof branchId !== 'string' || !branchId || typeof databaseName !== 'string' || !databaseName ||
          typeof host !== 'string' || !/^[a-z0-9.-]+$/i.test(host)) {
        throw new Error('Missing Neon connection metadata');
      }
      await waitForNeonOperations(projectUrl, apiKey, created.operations, signal);

      const roleRes = await fetch(`${projectUrl}/branches/${encodeURIComponent(branchId)}/roles`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ role: { name: `cws_${name.toLowerCase().replace(/[^a-z0-9_]/g, '_')}` } }),
        cache: 'no-store',
        redirect: 'error',
        signal,
      });
      if (!roleRes.ok) throw new Error('Neon role creation failed');
      const roleJson = await roleRes.json();
      const roleName = roleJson?.role?.name;
      const password = roleJson?.role?.password;
      if (typeof roleName !== 'string' || !roleName || typeof password !== 'string' || !password) {
        throw new Error('Missing Neon role credentials');
      }
      await waitForNeonOperations(projectUrl, apiKey, roleJson.operations, signal);
      projectId = id;
      connectionUri = `postgresql://${encodeURIComponent(roleName)}:${encodeURIComponent(password)}@${host}/${encodeURIComponent(databaseName)}?sslmode=require`;
    } catch {
      if (partialProject) {
        const removed = await deleteNeonProject(partialProject.url, partialProject.id, apiKey).catch(() => false);
        if (!removed) console.warn('Could not confirm cleanup of an incomplete Neon project.');
      }
      return NextResponse.json({ error: 'Database provisioning could not be confirmed.' }, { status: 502 });
    }
  }

  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: 'database',
    region,
    size: engine === 'vector' ? 'Vector DB (pgvector)' : 'Managed PostgreSQL',
    hourly_rate: hourly,
    status: 'running',
    status_detail: `${detail} · ${testMode ? 'sandbox test-launch' : 'active'}`,
    external_id: projectId,
  });

  if (!testMode && hourly > 0) {
    await recordUsageResilient(authGate.supabase, authGate.userId, {
      amount: hourly,
      description: `Launch managed database ${name} — first hour`,
      service: 'database',
      quantity: 1,
      unit: 'hour',
      resource_id: resource.id,
    });
  }

  return NextResponse.json({ resource, connection_uri: connectionUri }, { status: 201 });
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

  const projectId = resource.external_id;
  if (!projectId) return NextResponse.json({ error: 'Database provider ID is missing.' }, { status: 409 });
  const localOnly = projectId.startsWith('cws-sql-');
  if (!localOnly) {
    const apiKey = process.env.NEON_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Database deletion is unavailable.' }, { status: 503 });
    const deleted = await deleteNeonProject(`${NEON_PROJECTS_URL}/${encodeURIComponent(projectId)}`, projectId, apiKey)
      .catch(() => false);
    if (!deleted) return NextResponse.json({ error: 'Database deletion could not be confirmed.' }, { status: 502 });
  }

  const removed = await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  if (!removed) return NextResponse.json({ error: 'Could not remove the database record.', upstream_deleted: !localOnly }, { status: 500 });
  return NextResponse.json({ ok: true, upstream_deleted: !localOnly });
}
