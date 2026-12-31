import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  appendAuditLogResilient,
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  listResourcesResilient,
} from '@/lib/consoleDb';
import {
  addCustomHostname,
  createPullZone,
  deletePullZone,
  getPullZone,
  loadFreeSslCertificate,
  purgePullZone,
  removeCustomHostname,
  updatePullZoneConfig,
} from '@/lib/providers/bunny';
import { isProviderError } from '@/lib/providers/http';
import { checkResourceQuotaAndBudget } from '@/lib/quotas';

export const dynamic = 'force-dynamic';

interface CdnBody {
  name?: string;
  origin?: string;
}

function normalizeOrigin(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const withProto = /^https?:\/\//.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withProto);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    return host;
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const zones = await listResourcesResilient(authGate.supabase, authGate.userId, { kinds: ['cdn'] });
  return NextResponse.json({ resources: zones }, { headers: { 'Cache-Control': 'private, no-store' } });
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
  if (!/^[a-zA-Z0-9._-]{3,40}$/.test(name)) {
    return NextResponse.json({ error: 'Pull zone name must be 3-40 valid characters.' }, { status: 400 });
  }
  if (!origin) {
    return NextResponse.json({ error: 'A valid public origin hostname is required.' }, { status: 400 });
  }

  const quota = await checkResourceQuotaAndBudget(authGate.supabase, authGate.userId, 'cdn', 0);
  if (!quota.allowed) {
    return NextResponse.json({ error: quota.error }, { status: quota.status });
  }

  let zone;
  try {
    zone = await createPullZone(name, origin);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Bunny.net pull zone creation failed.' }, { status: 502 });
  }

  const primaryHost = zone.hostnames[0] || `${name}.b-cdn.net`;
  let resource;
  try {
    resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind: 'cdn',
      region: 'global',
      size: 'Bunny.net Pull Zone',
      hourly_rate: 0,
      status: zone.enabled ? 'running' : 'paused',
      status_detail: `Bunny.net · origin ${origin} · ${primaryHost}`,
      external_id: zone.id,
    });
  } catch (error) {
    return NextResponse.json({
      error: error instanceof Error ? error.message : 'Pull zone provisioned but database persistence failed.',
      provider_resource_id: zone.id,
      reconciliation_required: true,
    }, { status: 503 });
  }

  return NextResponse.json({ resource, provider_zone: zone }, { status: 201 });
}

export async function PATCH(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const id = typeof body.id === 'string' ? body.id : '';
  const action = typeof body.action === 'string' ? body.action : '';
  const supported = new Set(['purge', 'add_hostname', 'remove_hostname', 'enable_ssl', 'update_config', 'inspect']);
  if (!id || !supported.has(action)) {
    return NextResponse.json({ error: 'Provide a zone id and a valid action (purge, inspect, add_hostname, remove_hostname, enable_ssl, update_config).' }, { status: 400 });
  }

  const zone = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!zone || zone.kind !== 'cdn') return NextResponse.json({ error: 'Pull zone not found.' }, { status: 404 });
  if (!zone.external_id || !/^\d+$/.test(zone.external_id)) {
    return NextResponse.json({ error: 'Pull zone does not have a verified Bunny.net ID.' }, { status: 409 });
  }

  const mapBunnyError = (error: unknown, fallback: string) => {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: fallback }, { status: 502 });
  };

  if (action === 'inspect') {
    try {
      const providerZone = await getPullZone(zone.external_id);
      return NextResponse.json({ ok: true, provider_zone: providerZone }, { headers: { 'Cache-Control': 'private, no-store' } });
    } catch (error) {
      return mapBunnyError(error, 'Could not fetch Bunny.net pull zone configuration.');
    }
  }

  if (action === 'purge') {
    try {
      await purgePullZone(zone.external_id);
      await appendAuditLogResilient(authGate.supabase, authGate.userId, 'purge', 'cdn', id, `Purged cache for ${zone.name}`);
      return NextResponse.json({ ok: true, purged: true });
    } catch (error) {
      return mapBunnyError(error, 'Could not purge Bunny.net cache.');
    }
  }

  if (action === 'add_hostname' || action === 'remove_hostname' || action === 'enable_ssl') {
    const hostname = typeof body.hostname === 'string' ? normalizeOrigin(body.hostname) : null;
    if (!hostname) {
      return NextResponse.json({ error: 'A valid public hostname is required.' }, { status: 400 });
    }
    try {
      if (action === 'add_hostname') {
        const res = await addCustomHostname(zone.external_id, hostname);
        await appendAuditLogResilient(authGate.supabase, authGate.userId, 'add_hostname', 'cdn', id, `Added hostname ${hostname} to ${zone.name}`);
        return NextResponse.json({ ok: true, ...res });
      }
      if (action === 'remove_hostname') {
        const res = await removeCustomHostname(zone.external_id, hostname);
        await appendAuditLogResilient(authGate.supabase, authGate.userId, 'remove_hostname', 'cdn', id, `Removed hostname ${hostname} from ${zone.name}`);
        return NextResponse.json({ ok: true, ...res });
      }
      const res = await loadFreeSslCertificate(hostname);
      await appendAuditLogResilient(authGate.supabase, authGate.userId, 'enable_ssl', 'cdn', id, `Issued free SSL certificate for ${hostname} on ${zone.name}`);
      return NextResponse.json({ ok: true, ...res });
    } catch (error) {
      return mapBunnyError(error, `Bunny.net ${action} failed.`);
    }
  }

  // update_config
  const originHostname = typeof body.origin === 'string' ? (normalizeOrigin(body.origin) || undefined) : undefined;
  if (typeof body.origin === 'string' && body.origin.trim() && !originHostname) {
    return NextResponse.json({ error: 'Invalid origin hostname.' }, { status: 400 });
  }
  const cacheMaxAge = body.cache_control_max_age_override;
  if (cacheMaxAge !== undefined && (typeof cacheMaxAge !== 'number' || !Number.isInteger(cacheMaxAge) || cacheMaxAge < -1 || cacheMaxAge > 31536000)) {
    return NextResponse.json({ error: 'cache_control_max_age_override must be an integer between -1 and 31536000.' }, { status: 400 });
  }
  try {
    const updated = await updatePullZoneConfig(zone.external_id, {
      originHostname,
      forceSsl: typeof body.force_ssl === 'boolean' ? body.force_ssl : undefined,
      enableGeoZoneUs: typeof body.enable_geo_zone_us === 'boolean' ? body.enable_geo_zone_us : undefined,
      enableGeoZoneEurope: typeof body.enable_geo_zone_europe === 'boolean' ? body.enable_geo_zone_europe : undefined,
      enableGeoZoneAsia: typeof body.enable_geo_zone_asia === 'boolean' ? body.enable_geo_zone_asia : undefined,
      cacheControlMaxAgeOverride: typeof cacheMaxAge === 'number' ? cacheMaxAge : undefined,
    });
    await appendAuditLogResilient(authGate.supabase, authGate.userId, 'update_config', 'cdn', id, `Updated CDN config for ${zone.name}`);
    return NextResponse.json({ ok: true, provider_zone: updated });
  } catch (error) {
    return mapBunnyError(error, 'Could not update Bunny.net pull zone configuration.');
  }
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const zone = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!zone || zone.kind !== 'cdn') return NextResponse.json({ error: 'Pull zone not found' }, { status: 404 });
  if (!zone.external_id || !/^\d+$/.test(zone.external_id)) {
    return NextResponse.json({ error: 'Pull zone does not have a verified Bunny.net ID.' }, { status: 409 });
  }

  try {
    await deletePullZone(zone.external_id);
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not delete Bunny.net pull zone.' }, { status: 502 });
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', 'cdn', id, `Deleted pull zone ${zone.name}`);
  return NextResponse.json({ ok: true });
}
