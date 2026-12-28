import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
    .from('notifications')
    .select('id, category, severity, title, body, read_at, created_at')
    .eq('user_id', authGate.userId)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) {
    return NextResponse.json({
      notifications: [],
      table_ready: false,
      error: 'Notifications table is not migrated yet. Apply supabase/migrations/20261228140000_enterprise_control_plane_and_lifecycle.sql.',
    }, { status: 503, headers });
  }
  return NextResponse.json({ notifications: data || [], table_ready: true }, { headers });
}

export async function PATCH(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'resources:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }
  if (!authGate.supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }
  const body = await req.json().catch(() => ({})) as { id?: unknown };
  const id = typeof body.id === 'string' ? body.id.trim() : '';
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: 'Valid notification id is required.' }, { status: 400, headers });
  }
  const { error } = await authGate.supabase
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', authGate.userId);
  if (error) {
    return NextResponse.json({ error: 'Could not update notification.' }, { status: 503, headers });
  }
  return NextResponse.json({ ok: true }, { headers });
}
