import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import { deleteResourceResilient, getResourceResilient, insertResourceResilient, recordUsageResilient } from '@/lib/consoleDb';

const HOURLY_RATE = 4.9;
const REGIONS = new Set(['aws-ap-southeast-1', 'aws-ap-southeast-2', 'aws-us-east-1', 'aws-us-west-2', 'aws-eu-central-1']);
interface DatabaseBody { name?: string; region?: string; engine?: 'postgres' | 'vector'; test_mode?: boolean; }

export async function POST(req: Request) {
  let body: DatabaseBody;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
  if (body.test_mode) return NextResponse.json({ error: 'Sandbox launch does not create a real database. Use provider-backed launch.' }, { status: 400 });

  const authGate = await requirePositiveWallet(req, 'database:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const name = (body.name || '').trim();
  const region = (body.region || 'aws-ap-southeast-1').trim();
  const engine = body.engine === 'vector' ? 'vector' : 'postgres';
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{2,39}$/.test(name)) return NextResponse.json({ error: 'Name must be 3-40 characters and start with a letter.' }, { status: 400 });
  if (!REGIONS.has(region)) return NextResponse.json({ error: 'Unsupported database region.' }, { status: 400 });
  if (authGate.wallet.balance < HOURLY_RATE) return NextResponse.json({ error: `A minimum wallet balance of ₹${HOURLY_RATE.toFixed(2)} is required.` }, { status: 402 });

  const apiKey = process.env.NEON_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Neon provider is not configured. No database was created.' }, { status: 503 });

  let created: any;
  try {
    const response = await fetch('https://console.neon.tech/api/v2/projects', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ project: { name, region_id: region } }), cache: 'no-store', signal: AbortSignal.timeout(20000),
    });
    created = await response.json().catch(() => ({}));
    if (!response.ok || !created.project?.id) return NextResponse.json({ error: 'Neon provisioning failed; no local resource was recorded.', provider_status: response.status, provider_error: created?.message || undefined }, { status: 502 });
  } catch { return NextResponse.json({ error: 'Neon API request failed; no local resource was recorded.' }, { status: 502 }); }

  const projectId = String(created.project.id);
  const branchId = String(created.branch?.id || '');
  const databaseName = String(created.databases?.[0]?.name || 'neondb');
  if (!branchId) {
    return NextResponse.json({ error: 'Neon project created but branch ID missing. Provider resource needs reconciliation.', provider_project_id: projectId }, { status: 503 });
  }

  let roleJson: any;
  try {
    const roleResponse = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}/roles`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ role: { name: `cws_${name.toLowerCase().replace(/[^a-z0-9_]/g, '_')}` } }),
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
    roleJson = await roleResponse.json().catch(() => ({}));
    if (!roleResponse.ok || !roleJson.role?.name || !roleJson.role?.password) {
      return NextResponse.json({ error: 'Neon created project but database credentials could not be provisioned. Reconcile/delete provider project.', provider_project_id: projectId, provider_status: roleResponse.status }, { status: 503 });
    }
  } catch {
    return NextResponse.json({ error: 'Neon project created but role request failed. Reconcile provider project.', provider_project_id: projectId }, { status: 503 });
  }

  let endpoint = created.endpoints?.find((item: { host?: unknown }) => typeof item.host === 'string');
  if (!endpoint?.host) {
    try {
      const response = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(projectId)}/endpoints`, { headers: { Authorization: `Bearer ${apiKey}` }, cache: 'no-store', signal: AbortSignal.timeout(12000) });
      const json = await response.json().catch(() => ({}));
      if (response.ok) endpoint = json.endpoints?.find((item: { host?: unknown }) => typeof item.host === 'string');
    } catch { /* handled below */ }
  }
  if (!endpoint?.host) return NextResponse.json({ error: 'Neon project and role created but endpoint host missing. Reconcile provider project.', provider_project_id: projectId }, { status: 503 });

  const connectionUri = `postgresql://${encodeURIComponent(roleJson.role.name)}:${encodeURIComponent(roleJson.role.password)}@${endpoint.host}/${encodeURIComponent(databaseName)}?sslmode=require`;
  let resource;
  try {
    resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name, kind: 'database', region, size: engine === 'vector' ? 'Neon PostgreSQL + pgvector' : 'Neon PostgreSQL',
      hourly_rate: HOURLY_RATE, status: 'running', status_detail: 'Provider confirmed · Neon PostgreSQL', external_id: projectId,
    });
  } catch {
    return NextResponse.json({ error: 'Neon created database but local persistence failed. Reconcile provider project.', provider_project_id: projectId }, { status: 503 });
  }

  await recordUsageResilient(authGate.supabase, authGate.userId, {
    amount: HOURLY_RATE, description: `Launch managed database ${name} — first hour`,
    service: 'database', quantity: 1, unit: 'hour', resource_id: resource.id,
  });
  return NextResponse.json({ resource, connection_uri: connectionUri }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'database:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource || resource.kind !== 'database') return NextResponse.json({ error: 'Database resource not found.' }, { status: 404 });
  if (!resource.external_id || resource.external_id.startsWith('cws-sql-')) return NextResponse.json({ error: 'Resource has no verified Neon provider ID; refusing local-only deletion.' }, { status: 409 });
  const apiKey = process.env.NEON_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Neon provider is not configured. Resource was not deleted.' }, { status: 503 });
  let response: Response;
  try {
    response = await fetch(`https://console.neon.tech/api/v2/projects/${encodeURIComponent(resource.external_id)}`, { method: 'DELETE', headers: { Authorization: `Bearer ${apiKey}` }, cache: 'no-store', signal: AbortSignal.timeout(12000) });
  } catch { return NextResponse.json({ error: 'Neon delete request failed; local resource retained.' }, { status: 502 }); }
  if (!response.ok && response.status !== 404) return NextResponse.json({ error: 'Neon refused deletion; local resource retained.', provider_status: response.status }, { status: 502 });
  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  return NextResponse.json({ ok: true, provider_deleted: true });
}


export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'database:read');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const { data, error } = await authGate.supabase!.from('resources')
    .select('id,name,kind,region,size,hourly_rate,status,status_detail,external_id,created_at')
    .eq('user_id',authGate.userId).eq('kind','database').order('created_at',{ascending:false});
  if (error) return NextResponse.json({error:'Could not list managed databases.'},{status:503});
  return NextResponse.json({databases:data||[]});
}
