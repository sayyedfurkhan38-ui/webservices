import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { getResourceResilient } from '@/lib/consoleDb';
import { executeResourceAction, isControlPlaneAction } from '@/lib/controlPlane';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const authGate = await requireAuthenticatedUser(req, 'compute:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const { id } = await context.params;
  const body = await req.json().catch(() => ({}));
  if (!isControlPlaneAction(body.action)) {
    return NextResponse.json({ error: 'Unsupported resource action.' }, { status: 400 });
  }

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource) {
    return NextResponse.json({ error: 'Resource not found.' }, { status: 404 });
  }

  const result = await executeResourceAction(authGate.supabase, authGate.userId, resource, body.action, {
    actor: 'user',
  });
  return NextResponse.json(result.body, { status: result.status });
}
