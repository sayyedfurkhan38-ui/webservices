import { NextResponse } from 'next/server';
import { randomBytes, randomUUID } from 'crypto';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  recordUsageResilient,
} from '@/lib/consoleDb';

const HOURLY_RATE = 4.9;
const REGIONS = new Set(['aws-ap-southeast-1', 'aws-ap-southeast-2', 'aws-us-east-1', 'aws-us-west-2', 'aws-eu-central-1']);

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

  const testMode = Boolean(body.test_mode);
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

  const hourly = testMode ? 0 : HOURLY_RATE;
  if (!testMode && authGate.wallet.balance < hourly) {
    return NextResponse.json({
      error: `A minimum wallet balance of ₹${HOURLY_RATE.toFixed(2)} is required. Top up via Razorpay in Billing or enable Sandbox Test-Launch.`,
    }, { status: 402 });
  }

  const apiKey = process.env.NEON_API_KEY;
  let projectId = '';
  let connectionUri = '';
  if (!testMode && !apiKey) {
    return NextResponse.json({ error: 'Real managed database provisioning unavailable: NEON_API_KEY is not configured. Sandbox is available only with test_mode=true.' }, { status: 503 });
  }
  let detail = engine === 'vector' ? 'CWS Vector DB (pgvector)' : 'CWS Managed SQL · PostgreSQL 16';

  if (!testMode && apiKey) {
    try {
      const createResponse = await fetch('https://console.neon.tech/api/v2/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ project: { name, region_id: region } }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      const created = await createResponse.json().catch(() => ({}));
      if (createResponse.ok && created.project?.id) {
        projectId = String(created.project.id);
        const branchId = String(created.branch?.id || '');
        const databaseName = String(created.databases?.[0]?.name || 'cwsdb');
        if (branchId) {
          const roleRes = await fetch(
            `https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}/roles`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
              body: JSON.stringify({ role: { name: `cws_${name.toLowerCase().replace(/[^a-z0-9_]/g, '_')}` } }),
              cache: 'no-store',
              signal: AbortSignal.timeout(12000),
            }
          );
          const roleJson = await roleRes.json().catch(() => ({}));
          const endpoint = created.endpoints?.find((item: { host?: unknown }) => typeof item.host === 'string');
          if (roleRes.ok && roleJson.role?.name && roleJson.role?.password && endpoint?.host) {
            connectionUri = `postgresql://${encodeURIComponent(roleJson.role.name)}:${encodeURIComponent(roleJson.role.password)}@${endpoint.host}/${encodeURIComponent(databaseName)}?sslmode=require`;
            detail = `${detail} · active`;
          } else {
            await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${apiKey}` }, cache: 'no-store' }).catch(() => undefined);
            return NextResponse.json({ error: 'Neon created a project but failed to return a valid database connection. Project cleanup requested; no resource marked running or charged.' }, { status: 502 });
          }
        } else {
          return NextResponse.json({ error: 'Neon project was created but branch details are missing. Provisioning not complete.' }, { status: 502 });
        }
      } else {
        console.error('Neon provisioning failed.', { status: createResponse.status });
        return NextResponse.json({ error: 'Neon could not provision this database. No resource marked running or charged.' }, { status: 502 });
      }
    } catch (error) {
      console.error('Neon provisioning request failed.', error);
      return NextResponse.json({ error: 'Neon provider unreachable. No resource marked running or charged.' }, { status: 502 });
    }
  } else {
    projectId = `sandbox-db-${randomUUID().slice(0,8)}`;
    detail = `${detail} · sandbox test-launch`;
    connectionUri = '';
  }

  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: 'database',
    region,
    size: engine === 'vector' ? 'Vector DB (pgvector)' : 'Managed PostgreSQL',
    hourly_rate: hourly,
    status: testMode ? 'paused' : 'running',
    status_detail: detail,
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

  return NextResponse.json({ resource, ...(connectionUri ? { connection_uri: connectionUri } : {}) }, { status: 201 });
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

  const apiKey = process.env.NEON_API_KEY;
  if (apiKey && resource.external_id && !resource.external_id.startsWith('cws-sql-')) {
    try {
      await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(resource.external_id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${apiKey}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      // Proceed with removing local record
    }
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  return NextResponse.json({ ok: true });
}
