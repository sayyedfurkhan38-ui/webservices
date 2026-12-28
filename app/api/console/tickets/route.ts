import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { appendAuditLogResilient } from '@/lib/consoleDb';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CATEGORIES = new Set(['general', 'billing', 'provisioning', 'security', 'outage']);
const PRIORITIES = new Set(['low', 'normal', 'high', 'urgent']);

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
    .from('support_tickets')
    .select('id, subject, category, priority, description, status, resource_id, created_at, updated_at')
    .eq('user_id', authGate.userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) {
    return NextResponse.json({
      tickets: [],
      table_ready: false,
      error: 'Support tickets table is not migrated yet. Apply supabase/migrations/20261228140000_enterprise_control_plane_and_lifecycle.sql.',
    }, { status: 503, headers });
  }
  return NextResponse.json({ tickets: data || [], table_ready: true }, { headers });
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
  const subject = typeof body.subject === 'string' ? body.subject.trim() : '';
  const description = typeof body.description === 'string' ? body.description.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : 'general';
  const priority = typeof body.priority === 'string' ? body.priority.trim() : 'normal';
  const resourceId = typeof body.resource_id === 'string' && body.resource_id.trim() ? body.resource_id.trim().slice(0, 100) : null;

  if (subject.length < 4 || subject.length > 140) {
    return NextResponse.json({ error: 'Subject must be between 4 and 140 characters.' }, { status: 400, headers });
  }
  if (description.length < 10 || description.length > 4000) {
    return NextResponse.json({ error: 'Description must be between 10 and 4,000 characters.' }, { status: 400, headers });
  }
  if (!CATEGORIES.has(category) || !PRIORITIES.has(priority)) {
    return NextResponse.json({ error: 'Invalid ticket category or priority.' }, { status: 400, headers });
  }

  const { data, error } = await authGate.supabase
    .from('support_tickets')
    .insert({
      user_id: authGate.userId,
      subject,
      description,
      category,
      priority,
      status: 'open',
      resource_id: resourceId,
    })
    .select('id, subject, category, priority, description, status, resource_id, created_at, updated_at')
    .single();
  if (error) {
    return NextResponse.json({ error: 'Could not create support ticket. Ensure enterprise migration is applied.' }, { status: 503, headers });
  }

  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'create', 'support_ticket', data.id, `Opened ticket: ${subject}`);
  return NextResponse.json({ ticket: data }, { status: 201, headers });
}
