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
  const testMode = Boolean(body.test_mode);
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) {
    return NextResponse.json({ error: 'Pull zone name must be 3-40 valid characters.' }, { status: 400 });
  }
  if (!origin) {
    return NextResponse.json({ error: 'A valid origin hostname is required.' }, { status: 400 });
  }

  const apiKey = process.env.BUNNY_API_KEY;
  let externalId = '';
  let detail = `CWS Edge origin ${origin}${testMode ? ' · sandbox' : ''}`;
  if (!testMode && !apiKey) return NextResponse.json({ error: 'Real CDN provisioning unavailable: BUNNY_API_KEY is not configured. Sandbox only with test_mode=true.' }, { status: 503 });

  if (!testMode && apiKey) {
    try {
      const res = await fetch('https://api.bunny.net/pullzone', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', AccessKey: apiKey },
        body: JSON.stringify({ Name: name, OriginUrl: `https://${origin}` }),
        signal: AbortSignal.timeout(12000),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.Id) {
        externalId = String(json.Id);
        detail = `CWS Edge origin ${origin} · active`;
      } else {
        console.error('Bunny CDN provisioning failed.', { status: res.status });
        return NextResponse.json({ error: 'Bunny could not provision the pull zone. No resource marked running.' }, { status: 502 });
      }
    } catch (error) {
      console.error('Bunny CDN provisioning request failed.', error);
      return NextResponse.json({ error: 'Bunny CDN provider unreachable. No resource marked running.' }, { status: 502 });
    }
  } else {
    externalId = `sandbox-cdn-${randomUUID().slice(0,8)}`;
    detail = `${detail} · sandbox test-launch`;
  }

  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: 'cdn',
    region: 'global',
    size: '14 PoPs',
    hourly_rate: 0,
    status: testMode ? 'paused' : 'running',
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

  const apiKey = process.env.BUNNY_API_KEY;
  if (apiKey && zone.external_id && /^\d+$/.test(zone.external_id)) {
    try {
      await fetch(`https://api.bunny.net/pullzone/${zone.external_id}`, {
        method: 'DELETE',
        headers: { AccessKey: apiKey },
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      // Remove record cleanly
    }
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  return NextResponse.json({ ok: true });
}
