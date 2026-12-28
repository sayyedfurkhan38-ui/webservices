import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { appendAuditLogResilient, getResourceResilient, updateResourceResilient } from '@/lib/consoleDb';

const ACTIONS = new Set(['start', 'stop', 'reboot', 'copy_endpoint', 'view_logs', 'terminate']);

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const authGate = await requireAuthenticatedUser(req, 'compute:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const { id } = await context.params;
  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (typeof action !== 'string' || !ACTIONS.has(action)) {
    return NextResponse.json({ error: 'Unsupported resource action.' }, { status: 400 });
  }

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource) return NextResponse.json({ error: 'Resource not found.' }, { status: 404 });
  if (resource.kind !== 'compute' && resource.kind !== 'gpu') {
    return NextResponse.json({ error: 'Use the resource module for this resource type.' }, { status: 409 });
  }

  const providerId = resource.external_id;
  const placeholder = /^cws-(?:vm|gpu)-[0-9a-f]{8}$/.test(providerId ?? '');
  const sandbox = placeholder && resource.hourly_rate === 0 && resource.status_detail?.endsWith(' · sandbox test-launch');
  const isReadAction = action === 'copy_endpoint' || action === 'view_logs';
  const nextStatus = action === 'stop' ? 'paused' : action === 'terminate' ? 'terminated' : 'running';
  let statusDetail: string;

  if (sandbox) {
    if (isReadAction) return NextResponse.json({ error: 'Sandbox resources have no provider endpoint or logs.' }, { status: 409 });
    statusDetail = `Local simulation: ${action} · sandbox test-launch`;
  } else {
    if (!providerId || placeholder) {
      return NextResponse.json({ error: 'The provider resource ID is not confirmed.' }, { status: 409 });
    }
    const controlPlane = process.env.CWS_CONTROL_PLANE_URL?.replace(/\/+$/, '');
    const controlToken = process.env.CWS_CONTROL_PLANE_TOKEN;
    if (!controlPlane || !controlToken) {
      return NextResponse.json({ error: 'Provider lifecycle operation is unavailable.' }, { status: 503 });
    }
    try {
      const path = action === 'view_logs' ? 'logs' : action === 'copy_endpoint' ? 'endpoint' : 'actions';
      const response = await fetch(`${controlPlane}/v1/resources/${encodeURIComponent(providerId)}/${path}`, {
        method: isReadAction ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${controlToken}`,
          ...(isReadAction ? {} : { 'Content-Type': 'application/json' }),
        },
        ...(isReadAction ? {} : { body: JSON.stringify({ action }) }),
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('Lifecycle request failed');
      const result = await response.json();
      if (action === 'copy_endpoint' && typeof result?.endpoint === 'string' && result.endpoint) {
        return NextResponse.json({ endpoint: result.endpoint });
      }
      if (action === 'view_logs' && typeof result?.logs === 'string') return NextResponse.json({ logs: result.logs });
      if (isReadAction || result?.status !== nextStatus) throw new Error('Lifecycle result unconfirmed');
      statusDetail = `Provider confirmed: ${action}`;
    } catch {
      return NextResponse.json({ error: 'Provider action could not be confirmed.' }, { status: 502 });
    }
  }

  const updated = await updateResourceResilient(authGate.supabase, authGate.userId, resource.id, {
    status: nextStatus,
    status_detail: statusDetail,
  });
  if (!updated) return NextResponse.json({ error: 'The local resource status could not be updated.' }, { status: 500 });
  await appendAuditLogResilient(authGate.supabase, authGate.userId, action, resource.kind, resource.id, `${statusDetail} (${resource.name})`);
  return NextResponse.json({ ok: true, status: nextStatus, status_detail: statusDetail, mode: sandbox ? 'sandbox' : 'provider' });
}
