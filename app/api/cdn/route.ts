import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import { deleteResourceResilient, getResourceResilient, insertResourceResilient } from '@/lib/consoleDb';

interface CdnBody { name?: string; origin?: string; test_mode?: boolean; }

function normalizeOrigin(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL((value.startsWith('https://') || value.startsWith('http://')) ? value : `https://${value}`);
    if (!['https:', 'http:'].includes(url.protocol)) return null;
    return url.hostname;
  } catch { return null; }
}

export async function POST(req: Request) {
  let body: CdnBody;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }

  if (body.test_mode) return NextResponse.json({ error: 'Sandbox CDN creation is not a real provider resource. Use provider-backed launch.' }, { status: 400 });
  const authGate = await requirePositiveWallet(req, 'cdn:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const name = (body.name || '').trim();
  const origin = normalizeOrigin(body.origin || '');
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) return NextResponse.json({ error: 'Pull zone name must be 3-40 valid characters.' }, { status: 400 });
  if (!origin) return NextResponse.json({ error: 'A valid origin hostname is required.' }, { status: 400 });

  const apiKey = process.env.BUNNY_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Bunny CDN provider is not configured. No resource was created.' }, { status: 503 });

  let response: Response;
  try {
    response = await fetch('https://api.bunny.net/pullzone', {
      method: 'POST', headers: { 'Content-Type': 'application/json', AccessKey: apiKey },
      body: JSON.stringify({ Name: name, OriginUrl: `https://${origin}` }),
      cache: 'no-store', signal: AbortSignal.timeout(15000),
    });
  } catch {
    return NextResponse.json({ error: 'Bunny API request failed. No local resource was recorded.' }, { status: 502 });
  }
  const provider = await response.json().catch(() => ({}));
  if (!response.ok || !provider?.Id) {
    return NextResponse.json({ error: 'Bunny rejected CDN provisioning.', provider_status: response.status, provider_error: provider?.Message || provider?.ErrorKey || undefined }, { status: 502 });
  }

  try {
    const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name, kind: 'cdn', region: 'global', size: 'Bunny Pull Zone', hourly_rate: 0,
      status: 'running', status_detail: `Provider confirmed · origin ${origin}`, external_id: String(provider.Id),
    });
    return NextResponse.json({ resource, provider_resource_id: provider.Id }, { status: 201 });
  } catch {
    // Provider resource exists but local persistence failed; expose ID for reconciliation, never fake success.
    return NextResponse.json({ error: 'Bunny created the pull zone, but local database save failed. Reconcile provider resource.', provider_resource_id: provider.Id }, { status: 503 });
  }
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const zone = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!zone || zone.kind !== 'cdn') return NextResponse.json({ error: 'Pull zone not found' }, { status: 404 });
  if (!zone.external_id || !/^\d+$/.test(zone.external_id)) return NextResponse.json({ error: 'Resource has no verified Bunny provider ID; refusing local-only deletion.' }, { status: 409 });
  const apiKey = process.env.BUNNY_API_KEY;
  if (!apiKey) return NextResponse.json({ error: 'Bunny CDN provider is not configured. Resource was not deleted.' }, { status: 503 });

  let response: Response;
  try {
    response = await fetch(`https://api.bunny.net/pullzone/${encodeURIComponent(zone.external_id)}`, {
      method: 'DELETE', headers: { AccessKey: apiKey }, cache: 'no-store', signal: AbortSignal.timeout(12000),
    });
  } catch { return NextResponse.json({ error: 'Bunny delete request failed; local resource retained.' }, { status: 502 }); }
  if (!response.ok && response.status !== 404) return NextResponse.json({ error: 'Bunny refused deletion; local resource retained.', provider_status: response.status }, { status: 502 });
  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  return NextResponse.json({ ok: true, provider_deleted: true });
}


export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:read');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const resources = await import('@/lib/consoleDb').then(({listResourcesResilient})=>listResourcesResilient(authGate.supabase,authGate.userId,{kinds:['cdn']}));
  return NextResponse.json({pull_zones:resources});
}
