import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { requireInteractiveUser, withConsoleApi } from '@/lib/apiWallet';
import { createSshKeyResilient, deleteSshKeyResilient, listSshKeysResilient } from '@/lib/consoleDb';

export const dynamic = 'force-dynamic';

export const GET = withConsoleApi(async (_req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const keys = await listSshKeysResilient(authGate.supabase, authGate.userId);
  return NextResponse.json({ keys }, { headers: { 'Cache-Control': 'private, no-store' } });
});

export const POST = withConsoleApi(async (req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const body = await req.json().catch(() => ({}));
  const publicKey = typeof body.public_key === 'string' ? body.public_key.trim() : '';
  const match = /^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp256)\s+([A-Za-z0-9+/]+={0,2})(?:\s+.{0,200})?$/.exec(publicKey);
  if (!match) return NextResponse.json({ error: 'Paste a valid ssh-ed25519, ssh-rsa, or ecdsa-sha2-nistp256 public key. Private keys are not accepted.' }, { status: 400 });
  const keyType = match[1];
  const encoded = match[2];
  const decoded = Buffer.from(encoded, 'base64');
  if (!decoded.length || decoded.toString('base64').replace(/=+$/, '') !== encoded.replace(/=+$/, '')) {
    return NextResponse.json({ error: 'The SSH public key is not valid base64.' }, { status: 400 });
  }
  const fingerprint = `SHA256:${createHash('sha256').update(decoded).digest('base64').replace(/=+$/, '')}`;
  const result = await createSshKeyResilient(authGate.supabase, authGate.userId, {
    key_type: keyType,
    fingerprint,
    public_key: publicKey,
  });
  if ('duplicate' in result) return NextResponse.json({ error: 'This SSH public key is already registered.' }, { status: 409 });
  return NextResponse.json({ key: result.key }, { status: 201 });
});

export const DELETE = withConsoleApi(async (req: Request) => {
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'SSH key id is required.' }, { status: 400 });
  const deleted = await deleteSshKeyResilient(authGate.supabase, authGate.userId, id);
  if (!deleted) return NextResponse.json({ error: 'SSH key not found.' }, { status: 404 });
  return NextResponse.json({ ok: true });
});
