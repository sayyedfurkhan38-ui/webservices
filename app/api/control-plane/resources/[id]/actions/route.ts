import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';
import {
  executeResourceAction,
  findResourceForControlPlane,
  isControlPlaneAction,
  verifyControlPlaneToken,
} from '@/lib/controlPlane';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const headers = { 'Cache-Control': 'no-store' };
  const authCheck = verifyControlPlaneToken(req);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status, headers });
  }

  const supabase = getServiceRoleClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  const { id } = await context.params;
  if (!id || !id.trim()) {
    return NextResponse.json({ error: 'Resource identifier is required.' }, { status: 400, headers });
  }

  const body = await req.json().catch(() => ({}));
  if (!isControlPlaneAction(body.action)) {
    return NextResponse.json({ error: 'Unsupported control-plane action.' }, { status: 400, headers });
  }

  const resource = await findResourceForControlPlane(supabase, id.trim());
  if (!resource) {
    return NextResponse.json({ error: 'Resource not found.' }, { status: 404, headers });
  }

  const reason = typeof body.reason === 'string' ? body.reason.trim().slice(0, 120) : undefined;
  const result = await executeResourceAction(supabase, resource.user_id, resource, body.action, {
    actor: 'control_plane',
    reason,
  });

  return NextResponse.json(result.body, { status: result.status, headers });
}
