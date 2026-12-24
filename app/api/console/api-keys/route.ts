import { createHash, randomBytes } from 'crypto';
import { NextResponse } from 'next/server';
import { requireInteractiveUser, withConsoleApi } from '@/lib/apiWallet';
import {
  createApiKeyResilient,
  listApiKeysResilient,
  revokeApiKeyResilient,
} from '@/lib/consoleDb';

export const dynamic = 'force-dynamic';

const ALLOWED_SCOPES = new Set([
  'compute:write', 'storage:write', 'database:write', 'cache:write', 'cdn:write',
  'ai:invoke', 'messaging:send', 'runtime:invoke', 'monitoring:manage',
  'iam:manage', 'secrets:manage', 'costs:read', 'platform:read', 'billing:write',
  '*',
]);

export const GET = withConsoleApi(async (_req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const keys = await listApiKeysResilient(authGate.supabase, authGate.userId);
  return NextResponse.json({ keys }, { headers: { 'Cache-Control': 'private, no-store' } });
});

export const POST = withConsoleApi(async (req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const body = await req.json().catch(() => null);
  if (!body) return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (!name || name.length > 80) return NextResponse.json({ error: 'Key name must be 1–80 characters.' }, { status: 400 });
  const scopes = Array.isArray(body.scopes)
    ? Array.from(new Set(body.scopes.filter((scope: unknown) => typeof scope === 'string'))) as string[]
    : ['compute:write', 'storage:write'];
  if (scopes.length === 0 || scopes.some((scope) => !ALLOWED_SCOPES.has(scope))) {
    return NextResponse.json({ error: 'Select one or more supported API key scopes.' }, { status: 400 });
  }

  const secret = `cws_live_${randomBytes(32).toString('base64url')}`;
  const keyPrefix = secret.slice(0, 16);
  const keyHash = createHash('sha256').update(secret).digest('hex');
  const key = await createApiKeyResilient(authGate.supabase, authGate.userId, { name, scopes, keyPrefix, keyHash });
  return NextResponse.json({ key, secret }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
});

export const DELETE = withConsoleApi(async (req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'API key id is required.' }, { status: 400 });
  const revoked = await revokeApiKeyResilient(authGate.supabase, authGate.userId, id);
  if (!revoked) return NextResponse.json({ error: 'Active API key not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
});
