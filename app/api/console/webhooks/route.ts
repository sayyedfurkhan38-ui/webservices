import { NextResponse } from 'next/server';
import { requireInteractiveUser, withConsoleApi } from '@/lib/apiWallet';
import { createWebhookResilient, deleteWebhookResilient, listWebhooksResilient } from '@/lib/consoleDb';

export const dynamic = 'force-dynamic';

const ALLOWED_EVENTS = new Set([
  'resource.created',
  'resource.updated',
  'resource.terminated',
  'billing.usage',
  'billing.deposit',
]);

export const GET = withConsoleApi(async (_req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const webhooks = await listWebhooksResilient(authGate.supabase, authGate.userId);
  return NextResponse.json({ webhooks }, { headers: { 'Cache-Control': 'private, no-store' } });
});

export const POST = withConsoleApi(async (req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  const endpointUrl = typeof body.endpoint_url === 'string' ? body.endpoint_url.trim() : '';
  let url: URL;
  try {
    url = new URL(endpointUrl);
  } catch {
    return NextResponse.json({ error: 'Enter a valid HTTPS endpoint URL.' }, { status: 400 });
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hostname === 'localhost' || url.hostname.endsWith('.localhost')) {
    return NextResponse.json({ error: 'Webhook endpoint must use HTTPS and cannot include credentials or localhost.' }, { status: 400 });
  }
  const events = Array.isArray(body.events)
    ? body.events.filter((event: unknown): event is string => typeof event === 'string' && ALLOWED_EVENTS.has(event))
    : [];
  if (!events.length) return NextResponse.json({ error: 'Select at least one supported event.' }, { status: 400 });

  const webhook = await createWebhookResilient(authGate.supabase, authGate.userId, {
    endpoint_url: url.toString(),
    events,
  });
  return NextResponse.json({ webhook, delivery_enabled: false }, { status: 201 });
});

export const DELETE = withConsoleApi(async (req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Webhook id is required.' }, { status: 400 });
  const deleted = await deleteWebhookResilient(authGate.supabase, authGate.userId, id);
  if (!deleted) return NextResponse.json({ error: 'Webhook endpoint not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
});
