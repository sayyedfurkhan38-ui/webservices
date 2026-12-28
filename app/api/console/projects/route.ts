import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { appendAuditLogResilient } from '@/lib/consoleDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function slugifyProject(value: string): string {
  return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
}

export async function GET(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'resources:read');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }
  const { data, error } = await authGate.supabase
    .from('projects')
    .select('id, name, slug, environment, description, created_at, updated_at')
    .eq('user_id', authGate.userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) {
    return NextResponse.json({
      projects: [],
      table_ready: false,
      error: 'Projects table is not migrated yet. Apply supabase/migrations/20261228140000_enterprise_control_plane_and_lifecycle.sql.',
    }, { status: 503, headers });
  }
  return NextResponse.json({ projects: data || [], table_ready: true }, { headers });
}

export async function POST(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'resources:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const environment = typeof body.environment === 'string' ? body.environment.trim() : 'production';
  const description = typeof body.description === 'string' ? body.description.trim().slice(0, 300) : null;
  const slug = slugifyProject(typeof body.slug === 'string' && body.slug.trim() ? body.slug : name);

  if (name.length < 2 || name.length > 80 || slug.length < 2) {
    return NextResponse.json({ error: 'Project name must be between 2 and 80 characters.' }, { status: 400, headers });
  }
  if (!['production', 'staging', 'development'].includes(environment)) {
    return NextResponse.json({ error: 'Environment must be production, staging, or development.' }, { status: 400, headers });
  }

  const { data, error } = await authGate.supabase
    .from('projects')
    .insert({ user_id: authGate.userId, name, slug, environment, description })
    .select('id, name, slug, environment, description, created_at, updated_at')
    .single();
  if (error) {
    if (error.code === '23505') {
      return NextResponse.json({ error: 'A project with that slug already exists in your account.' }, { status: 409, headers });
    }
    return NextResponse.json({ error: 'Could not create project. Ensure enterprise control-plane migration is applied.' }, { status: 503, headers });
  }

  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'create', 'project', data.id, `Created project ${name} (${environment})`);
  return NextResponse.json({ project: data }, { status: 201, headers });
}

export async function DELETE(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'resources:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }
  const id = new URL(req.url).searchParams.get('id')?.trim() || '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Valid project id is required.' }, { status: 400, headers });
  }
  const { error } = await authGate.supabase
    .from('projects')
    .delete()
    .eq('id', id)
    .eq('user_id', authGate.userId);
  if (error) {
    return NextResponse.json({ error: 'Could not delete project.' }, { status: 503, headers });
  }
  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', 'project', id, `Deleted project ${id}`);
  return NextResponse.json({ ok: true }, { headers });
}
