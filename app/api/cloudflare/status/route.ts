import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';

export const dynamic = 'force-dynamic';

type CfEnvelope<T> = { success?: boolean; result?: T; errors?: Array<{ code?: number; message?: string }> };

async function cfGet<T>(token: string, path: string): Promise<CfEnvelope<T>> {
  const response = await fetch(`https://api.cloudflare.com/client/v4${path}`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  const payload = await response.json().catch(() => ({})) as CfEnvelope<T>;
  if (!response.ok || payload.success !== true) {
    const reason = payload.errors?.map((e) => e.message).filter(Boolean).join('; ') || `Cloudflare HTTP ${response.status}`;
    throw new Error(reason);
  }
  return payload;
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cloudflare:read');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  // Keep compatibility with the legacy misspelled Vercel variable while it is migrated.
  const token = process.env.CLOUDFLARE_API_TOKEN || process.env.cloudfare_api_tocken;
  if (!accountId) return NextResponse.json({ error: 'CLOUDFLARE_ACCOUNT_ID is not configured.' }, { status: 503 });
  if (!token) return NextResponse.json({ error: 'Cloudflare API token is not configured.' }, { status: 503 });

  try {
    const [r2, kv, d1, workers, zones] = await Promise.all([
      cfGet<{ buckets?: Array<{ name: string; creation_date?: string; location?: string }> }>(token, `/accounts/${accountId}/r2/buckets`),
      cfGet<Array<{ id: string; title: string }>>(token, `/accounts/${accountId}/storage/kv/namespaces`),
      cfGet<Array<{ uuid: string; name: string }>>(token, `/accounts/${accountId}/d1/database`),
      cfGet<Array<{ id: string }>>(token, `/accounts/${accountId}/workers/scripts`),
      cfGet<Array<{ id: string; name: string; status: string; plan?: { name?: string } }>>(token, '/zones?per_page=50'),
    ]);

    const zoneResults = await Promise.all((zones.result || []).map(async (zone) => {
      const [ssl, https, security, dns] = await Promise.allSettled([
        cfGet<{ value?: string; certificate_status?: string }>(token, `/zones/${zone.id}/settings/ssl`),
        cfGet<{ value?: string }>(token, `/zones/${zone.id}/settings/always_use_https`),
        cfGet<{ value?: string }>(token, `/zones/${zone.id}/settings/security_level`),
        cfGet<unknown[]>(token, `/zones/${zone.id}/dns_records?per_page=1`),
      ]);
      return {
        id: zone.id,
        name: zone.name,
        status: zone.status,
        plan: zone.plan?.name || null,
        ssl: ssl.status === 'fulfilled' ? ssl.value.result?.value || 'unknown' : 'unavailable',
        certificate: ssl.status === 'fulfilled' ? ssl.value.result?.certificate_status || 'unknown' : 'unavailable',
        always_https: https.status === 'fulfilled' ? https.value.result?.value || 'unknown' : 'unavailable',
        security_level: security.status === 'fulfilled' ? security.value.result?.value || 'unknown' : 'unavailable',
        dns_readable: dns.status === 'fulfilled',
      };
    }));

    return NextResponse.json({
      provider: 'Cloudflare',
      checked_at: new Date().toISOString(),
      account: { connected: true, account_id: accountId },
      services: {
        r2: { status: 'operational', buckets: (r2.result?.buckets || []).map((b) => ({ name: b.name, location: b.location || null })) },
        kv: { status: (kv.result || []).length ? 'operational' : 'available_no_namespaces', namespaces: (kv.result || []).map((x) => ({ id: x.id, title: x.title })) },
        d1: { status: (d1.result || []).length ? 'operational' : 'available_no_databases', databases: (d1.result || []).map((x) => ({ id: x.uuid, name: x.name })) },
        workers: { status: (workers.result || []).length ? 'operational' : 'available_no_workers', scripts: (workers.result || []).map((x) => x.id) },
        zones: zoneResults,
      },
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Cloudflare status check failed:', error);
    return NextResponse.json({
      provider: 'Cloudflare',
      checked_at: new Date().toISOString(),
      account: { connected: false },
      error: 'Cloudflare API authentication or account permission check failed.',
    }, { status: 502, headers: { 'Cache-Control': 'private, no-store' } });
  }
}
