import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
} from '@/lib/consoleDb';

interface CdnBody {
  name?: string;
  origin?: string;
  test_mode?: boolean;
}

function normalizeOrigin(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const withProto = /^https?:\/\//.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    return u.hostname;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  let body: CdnBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const authGate = await requirePositiveWallet(req, 'cdn:write', { allowZero: true });
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const name = (body.name || '').trim();
  const origin = normalizeOrigin(body.origin || '');
  const testMode = body.test_mode === true;
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) {
    return NextResponse.json({ error: 'Pull zone name must be 3-40 valid characters.' }, { status: 400 });
  }
  if (!origin) {
    return NextResponse.json({ error: 'A valid origin hostname is required.' }, { status: 400 });
  }

  let externalId: string;
  const detail = `CWS Edge origin ${origin} · ${testMode ? 'sandbox' : 'active'}`;

  if (testMode) {
    externalId = `cws-cdn-${randomUUID().slice(0, 8)}`;
  } else {
    const apiKey = process.env.BUNNY_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Pull zone provisioning is unavailable.' }, { status: 503 });
    try {
      const res = await fetch('https://api.bunny.net/pullzone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', AccessKey: apiKey },
        body: JSON.stringify({ Name: name, OriginUrl: `https://${origin}` }),
        redirect: 'error',
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) throw new Error('Bunny pull zone creation failed');
      const json = await res.json();
      if (!Number.isSafeInteger(json?.Id) || json.Id <= 0) throw new Error('Missing Bunny pull zone ID');
      externalId = String(json.Id);
    } catch {
      return NextResponse.json({ error: 'Pull zone provisioning could not be confirmed.' }, { status: 502 });
    }
  }

  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: 'cdn',
    region: 'global',
    size: '14 PoPs',
    hourly_rate: 0,
    status: 'running',
    status_detail: detail,
    external_id: externalId,
  });

  return NextResponse.json({ resource }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const zone = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!zone || zone.kind !== 'cdn') return NextResponse.json({ error: 'Pull zone not found' }, { status: 404 });

  const zoneId = zone.external_id;
  const localOnly = zoneId?.startsWith('cws-cdn-') ?? false;
  if (!localOnly) {
    if (!zoneId || !/^[1-9]\d*$/.test(zoneId)) {
      return NextResponse.json({ error: 'Pull zone provider ID is missing or invalid.' }, { status: 409 });
    }
    const apiKey = process.env.BUNNY_API_KEY;
    if (!apiKey) return NextResponse.json({ error: 'Pull zone deletion is unavailable.' }, { status: 503 });
    try {
      const response = await fetch(`https://api.bunny.net/pullzone/${zoneId}`, {
        method: 'DELETE',
        headers: { AccessKey: apiKey },
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (response.status !== 204) throw new Error('Bunny pull zone deletion failed');
    } catch {
      return NextResponse.json({ error: 'Pull zone deletion could not be confirmed.' }, { status: 502 });
    }
  }

  const removed = await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  if (!removed) return NextResponse.json({ error: 'Could not remove the pull zone record.', upstream_deleted: !localOnly }, { status: 500 });
  return NextResponse.json({ ok: true, upstream_deleted: !localOnly });
}
