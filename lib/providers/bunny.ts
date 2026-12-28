import { assertEnv, providerFetch, ProviderError, readJsonSafe } from '@/lib/providers/http';

const BUNNY_BASE_URL = 'https://api.bunny.net';

function requireBunnyKey(): string {
  assertEnv('Bunny.net CDN', { BUNNY_API_KEY: process.env.BUNNY_API_KEY });
  return process.env.BUNNY_API_KEY!.trim();
}

export interface BunnyPullZone {
  id: string;
  name: string;
  originUrl: string;
  hostnames: string[];
  enabled: boolean;
}

function mapPullZone(raw: Record<string, unknown>): BunnyPullZone | null {
  if (raw.Id === undefined || raw.Id === null) return null;
  const hostnames = Array.isArray(raw.Hostnames)
    ? raw.Hostnames
        .map((item) => (item && typeof item === 'object' && typeof (item as { Value?: unknown }).Value === 'string'
          ? String((item as { Value: string }).Value)
          : null))
        .filter((v): v is string => Boolean(v))
    : [];
  return {
    id: String(raw.Id),
    name: String(raw.Name || raw.Id),
    originUrl: String(raw.OriginUrl || ''),
    hostnames,
    enabled: Boolean(raw.Enabled ?? true),
  };
}

export async function listPullZones(): Promise<BunnyPullZone[]> {
  const apiKey = requireBunnyKey();
  const res = await providerFetch('Bunny.net CDN', `${BUNNY_BASE_URL}/pullzone?page=1&perPage=100`, {
    method: 'GET',
    headers: { AccessKey: apiKey },
    retries: 1,
  });
  const body = await readJsonSafe<{ Items?: unknown[]; Message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', body?.Message || `Bunny.net list pull zones failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const items = body && Array.isArray(body.Items) ? body.Items : [];
  return items
    .map((item) => (item && typeof item === 'object' ? mapPullZone(item as Record<string, unknown>) : null))
    .filter((item): item is BunnyPullZone => item !== null);
}

export async function createPullZone(name: string, originHostname: string): Promise<BunnyPullZone> {
  const apiKey = requireBunnyKey();
  const res = await providerFetch('Bunny.net CDN', `${BUNNY_BASE_URL}/pullzone`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', AccessKey: apiKey },
    body: JSON.stringify({ Name: name, OriginUrl: `https://${originHostname}` }),
  });
  const body = await readJsonSafe<Record<string, unknown> & { Message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', body?.Message || `Bunny.net pull zone creation failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const zone = body ? mapPullZone(body) : null;
  if (!zone) {
    throw new ProviderError('Bunny.net CDN', 'Bunny.net did not return a pull zone ID.', { status: 502 });
  }
  return zone;
}

export async function purgePullZone(zoneId: string) {
  const apiKey = requireBunnyKey();
  const res = await providerFetch('Bunny.net CDN', `${BUNNY_BASE_URL}/pullzone/${encodeURIComponent(zoneId)}/purgeCache`, {
    method: 'POST',
    headers: { AccessKey: apiKey },
  });
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', `Bunny.net cache purge failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { purged: true };
}

export async function getPullZone(zoneId: string): Promise<BunnyPullZone> {
  const apiKey = requireBunnyKey();
  const res = await providerFetch('Bunny.net CDN', `${BUNNY_BASE_URL}/pullzone/${encodeURIComponent(zoneId)}`, {
    method: 'GET',
    headers: { AccessKey: apiKey },
    retries: 1,
  });
  const body = await readJsonSafe<Record<string, unknown> & { Message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', body?.Message || `Bunny.net pull zone lookup failed (HTTP ${res.status}).`, {
      status: res.status === 404 ? 404 : 502,
      upstreamStatus: res.status,
    });
  }
  const zone = body ? mapPullZone(body) : null;
  if (!zone) {
    throw new ProviderError('Bunny.net CDN', 'Bunny.net returned an invalid pull zone payload.', { status: 502 });
  }
  return zone;
}

export async function addCustomHostname(zoneId: string, hostname: string) {
  const apiKey = requireBunnyKey();
  const res = await providerFetch('Bunny.net CDN', `${BUNNY_BASE_URL}/pullzone/${encodeURIComponent(zoneId)}/addHostname`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', AccessKey: apiKey },
    body: JSON.stringify({ Hostname: hostname }),
  });
  const body = await readJsonSafe<{ Message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', body?.Message || `Bunny.net add hostname failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { added: true, hostname };
}

export async function removeCustomHostname(zoneId: string, hostname: string) {
  const apiKey = requireBunnyKey();
  const res = await providerFetch('Bunny.net CDN', `${BUNNY_BASE_URL}/pullzone/${encodeURIComponent(zoneId)}/removeHostname`, {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json', AccessKey: apiKey },
    body: JSON.stringify({ Hostname: hostname }),
  });
  const body = await readJsonSafe<{ Message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', body?.Message || `Bunny.net remove hostname failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { removed: true, hostname };
}

export async function loadFreeSslCertificate(hostname: string) {
  const apiKey = requireBunnyKey();
  const res = await providerFetch(
    'Bunny.net CDN',
    `${BUNNY_BASE_URL}/pullzone/loadFreeCertificate?hostname=${encodeURIComponent(hostname)}`,
    {
      method: 'GET',
      headers: { AccessKey: apiKey },
      timeoutMs: 25_000,
    }
  );
  const body = await readJsonSafe<{ Message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', body?.Message || `Bunny.net free SSL certificate setup failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { ssl_enabled: true, hostname };
}

export async function updatePullZoneConfig(
  zoneId: string,
  config: {
    originHostname?: string;
    forceSsl?: boolean;
    enableGeoZoneUs?: boolean;
    enableGeoZoneEurope?: boolean;
    enableGeoZoneAsia?: boolean;
    cacheControlMaxAgeOverride?: number;
  }
): Promise<BunnyPullZone> {
  const apiKey = requireBunnyKey();
  const payload: Record<string, unknown> = {};
  if (config.originHostname) payload.OriginUrl = `https://${config.originHostname}`;
  if (typeof config.forceSsl === 'boolean') payload.ForceSSL = config.forceSsl;
  if (typeof config.enableGeoZoneUs === 'boolean') payload.EnableGeoZoneUS = config.enableGeoZoneUs;
  if (typeof config.enableGeoZoneEurope === 'boolean') payload.EnableGeoZoneEU = config.enableGeoZoneEurope;
  if (typeof config.enableGeoZoneAsia === 'boolean') payload.EnableGeoZoneASIA = config.enableGeoZoneAsia;
  if (typeof config.cacheControlMaxAgeOverride === 'number' && Number.isInteger(config.cacheControlMaxAgeOverride)) {
    payload.CacheControlMaxAgeOverride = config.cacheControlMaxAgeOverride;
  }
  const res = await providerFetch('Bunny.net CDN', `${BUNNY_BASE_URL}/pullzone/${encodeURIComponent(zoneId)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', AccessKey: apiKey },
    body: JSON.stringify(payload),
  });
  const body = await readJsonSafe<Record<string, unknown> & { Message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', body?.Message || `Bunny.net pull zone update failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return (body ? mapPullZone(body) : null) || getPullZone(zoneId);
}

export async function deletePullZone(zoneId: string) {
  const apiKey = requireBunnyKey();
  const res = await providerFetch('Bunny.net CDN', `${BUNNY_BASE_URL}/pullzone/${encodeURIComponent(zoneId)}`, {
    method: 'DELETE',
    headers: { AccessKey: apiKey },
  });
  if (res.status === 404) return { deleted: true, alreadyMissing: true };
  if (!res.ok) {
    throw new ProviderError('Bunny.net CDN', `Bunny.net pull zone deletion failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { deleted: true };
}
