import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { appendAuditLogResilient, getResourceResilient } from '@/lib/consoleDb';
import { createNeonBranch, deleteNeonBranch, listNeonBranches } from '@/lib/providers/neon';
import { isProviderError } from '@/lib/providers/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function mapNeonError(error: unknown, fallback: string) {
  if (isProviderError(error)) {
    return NextResponse.json(
      { error: error.message, provider: error.provider, missing: error.missingEnv },
      { status: error.status }
    );
  }
  return NextResponse.json({ error: fallback }, { status: 502 });
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'database:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const params = new URL(req.url).searchParams;
  const databaseId = (params.get('database_id') || params.get('resource_id') || '').trim();
  if (!databaseId) return NextResponse.json({ error: 'database_id is required.' }, { status: 400 });

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, databaseId);
  if (!resource || resource.kind !== 'database' || !resource.external_id || resource.external_id.startsWith('cws-sql-')) {
    return NextResponse.json({ error: 'Verified Neon database resource not found.' }, { status: 404 });
  }

  try {
    const branches = await listNeonBranches(resource.external_id);
    return NextResponse.json({ branches }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return mapNeonError(error, 'Could not list Neon database branches.');
  }
}

export async function POST(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'database:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const databaseId =
    typeof body.database_id === 'string' && body.database_id.trim()
      ? body.database_id.trim()
      : typeof body.resource_id === 'string'
        ? body.resource_id.trim()
        : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const parentId = typeof body.parent_id === 'string' && body.parent_id.trim() ? body.parent_id.trim() : undefined;

  if (!databaseId || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,48}$/.test(name)) {
    return NextResponse.json({ error: 'Provide database_id and a valid branch name (2-49 chars).' }, { status: 400 });
  }

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, databaseId);
  if (!resource || resource.kind !== 'database' || !resource.external_id || resource.external_id.startsWith('cws-sql-')) {
    return NextResponse.json({ error: 'Verified Neon database resource not found.' }, { status: 404 });
  }

  try {
    const branch = await createNeonBranch(resource.external_id, name, parentId);
    await appendAuditLogResilient(authGate.supabase, authGate.userId, 'create', 'database_branch', branch.id, `Created branch ${branch.name} on ${resource.name}`);
    return NextResponse.json({ branch }, { status: 201 });
  } catch (error) {
    return mapNeonError(error, 'Could not create Neon database branch.');
  }
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'database:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const { searchParams } = new URL(req.url);
  const databaseId = (searchParams.get('database_id') || searchParams.get('resource_id') || '').trim();
  const branchId = searchParams.get('branch_id')?.trim() || '';
  if (!databaseId || !branchId) {
    return NextResponse.json({ error: 'database_id and branch_id are required.' }, { status: 400 });
  }

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, databaseId);
  if (!resource || resource.kind !== 'database' || !resource.external_id || resource.external_id.startsWith('cws-sql-')) {
    return NextResponse.json({ error: 'Verified Neon database resource not found.' }, { status: 404 });
  }

  try {
    await deleteNeonBranch(resource.external_id, branchId);
    await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', 'database_branch', branchId, `Deleted branch ${branchId} from ${resource.name}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapNeonError(error, 'Could not delete Neon database branch.');
  }
}
