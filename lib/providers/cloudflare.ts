import { assertEnv, providerFetch, ProviderError, readJsonSafe } from '@/lib/providers/http';
import { getR2Credentials, parseListObjectsV2Xml, requestR2, type R2ObjectSummary } from '@/lib/r2';

export function isValidObjectKey(rawKey: string): boolean {
  if (!rawKey || rawKey.length > 512) return false;
  if (rawKey.startsWith('/') || rawKey.includes('\\') || rawKey.includes('\0')) return false;
  const parts = rawKey.split('/');
  return parts.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
}

export async function createR2Bucket(name: string, tier: 'standard' | 'archive') {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const providerToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const r2Credentials = getR2Credentials();

  if (!accountId || (!providerToken && !r2Credentials)) {
    const missing = [
      ...(!accountId ? ['CLOUDFLARE_ACCOUNT_ID'] : []),
      ...(!providerToken && !r2Credentials ? ['CLOUDFLARE_API_TOKEN or CLOUDFLARE_R2_ACCESS_KEY + CLOUDFLARE_R2_SECRET_KEY'] : []),
    ];
    throw new ProviderError(
      'Cloudflare R2',
      `Cloudflare R2 is not configured. Missing: ${missing.join(', ')}.`,
      { status: 503, missingEnv: missing }
    );
  }

  if (providerToken) {
    const res = await providerFetch(
      'Cloudflare R2',
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${providerToken}` },
        body: JSON.stringify({ name, storageClass: tier === 'archive' ? 'InfrequentAccess' : 'Standard' }),
      }
    );
    const json = await readJsonSafe<{ success?: boolean; errors?: { message?: string }[] }>(res);
    if (!res.ok || json?.success !== true) {
      const msg = json?.errors?.[0]?.message || `Cloudflare R2 bucket creation failed (HTTP ${res.status}).`;
      throw new ProviderError('Cloudflare R2', msg, { status: 502, upstreamStatus: res.status });
    }
    return { bucket: name, via: 'cloudflare_api_v4' as const };
  }

  const res = await requestR2(accountId, r2Credentials!, 'PUT', name);
  if (!res.ok) {
    throw new ProviderError(
      'Cloudflare R2',
      `Cloudflare R2 bucket creation failed (HTTP ${res.status}).`,
      { status: res.status === 409 ? 409 : 502, upstreamStatus: res.status }
    );
  }
  return { bucket: name, via: 'r2_s3_api' as const };
}

export async function deleteR2Bucket(name: string) {
  const accountId = (process.env.CLOUDFLARE_ACCOUNT_ID || '').trim();
  const providerToken = (process.env.CLOUDFLARE_API_TOKEN || '').trim();
  const r2Credentials = getR2Credentials();

  if (!accountId || (!providerToken && !r2Credentials)) {
    const missing = [
      ...(!accountId ? ['CLOUDFLARE_ACCOUNT_ID'] : []),
      ...(!providerToken && !r2Credentials ? ['CLOUDFLARE_API_TOKEN or CLOUDFLARE_R2_ACCESS_KEY + CLOUDFLARE_R2_SECRET_KEY'] : []),
    ];
    throw new ProviderError(
      'Cloudflare R2',
      `Cloudflare R2 is not configured. Missing: ${missing.join(', ')}.`,
      { status: 503, missingEnv: missing }
    );
  }

  if (providerToken) {
    const res = await providerFetch(
      'Cloudflare R2',
      `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/r2/buckets/${encodeURIComponent(name)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${providerToken}` },
      }
    );
    if (res.status === 404) return { deleted: true, alreadyMissing: true };
    const json = await readJsonSafe<{ success?: boolean; errors?: { message?: string }[] }>(res);
    if (!res.ok || json?.success === false) {
      throw new ProviderError(
        'Cloudflare R2',
        json?.errors?.[0]?.message || `Cloudflare R2 bucket deletion failed (HTTP ${res.status}).`,
        { status: 502, upstreamStatus: res.status }
      );
    }
    return { deleted: true };
  }

  const res = await requestR2(accountId, r2Credentials!, 'DELETE', name);
  if (res.status === 404) return { deleted: true, alreadyMissing: true };
  if (!res.ok) {
    throw new ProviderError('Cloudflare R2', `Cloudflare R2 bucket deletion failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { deleted: true };
}

function requireS3Credentials() {
  assertEnv('Cloudflare R2 S3', {
    CLOUDFLARE_ACCOUNT_ID: process.env.CLOUDFLARE_ACCOUNT_ID,
  });
  const credentials = getR2Credentials();
  if (!credentials) {
    throw new ProviderError(
      'Cloudflare R2 S3',
      'Cloudflare R2 object access is not configured. Missing: CLOUDFLARE_R2_ACCESS_KEY and CLOUDFLARE_R2_SECRET_KEY.',
      { status: 503, missingEnv: ['CLOUDFLARE_R2_ACCESS_KEY', 'CLOUDFLARE_R2_SECRET_KEY'] }
    );
  }
  return { accountId: process.env.CLOUDFLARE_ACCOUNT_ID!.trim(), credentials };
}

export async function listR2Objects(bucket: string, prefix = ''): Promise<R2ObjectSummary[]> {
  const { accountId, credentials } = requireS3Credentials();
  const query: Record<string, string> = { 'list-type': '2', 'max-keys': '1000' };
  if (prefix) query.prefix = prefix;
  const res = await requestR2(accountId, credentials, 'GET', bucket, { query });
  if (!res.ok) {
    throw new ProviderError('Cloudflare R2 S3', `Failed to list objects in R2 bucket (HTTP ${res.status}).`, {
      status: res.status === 404 ? 404 : 502,
      upstreamStatus: res.status,
    });
  }
  const xml = await res.text();
  return parseListObjectsV2Xml(xml);
}

export async function putR2Object(bucket: string, key: string, bytes: Uint8Array, contentType: string) {
  const { accountId, credentials } = requireS3Credentials();
  const res = await requestR2(accountId, credentials, 'PUT', bucket, {
    key,
    body: bytes,
    contentType: contentType || 'application/octet-stream',
    timeoutMs: 25_000,
  });
  if (!res.ok) {
    throw new ProviderError('Cloudflare R2 S3', `Failed to upload object to R2 (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return {
    key,
    size_bytes: bytes.byteLength,
    content_type: contentType || 'application/octet-stream',
    uploaded_at: new Date().toISOString(),
    etag: res.headers.get('etag')?.replace(/^"|"$/g, '') || undefined,
  };
}

export async function getR2Object(bucket: string, key: string) {
  const { accountId, credentials } = requireS3Credentials();
  const res = await requestR2(accountId, credentials, 'GET', bucket, { key, timeoutMs: 25_000 });
  if (res.status === 404) {
    throw new ProviderError('Cloudflare R2 S3', 'Object not found in R2 bucket.', { status: 404, upstreamStatus: 404 });
  }
  if (!res.ok) {
    throw new ProviderError('Cloudflare R2 S3', `Failed to download object from R2 (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  return {
    bytes: buffer,
    contentType: res.headers.get('content-type') || 'application/octet-stream',
  };
}

export async function deleteR2Object(bucket: string, key: string) {
  const { accountId, credentials } = requireS3Credentials();
  const res = await requestR2(accountId, credentials, 'DELETE', bucket, { key });
  if (res.status === 404) return { deleted: true, alreadyMissing: true };
  if (!res.ok) {
    throw new ProviderError('Cloudflare R2 S3', `Failed to delete object from R2 (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { deleted: true };
}

function requireCloudflareApiToken(): string {
  assertEnv('Cloudflare DNS', { CLOUDFLARE_API_TOKEN: process.env.CLOUDFLARE_API_TOKEN });
  return process.env.CLOUDFLARE_API_TOKEN!.trim();
}

export interface CloudflareDnsZone {
  id: string;
  name: string;
  status: string;
  name_servers: string[];
}

export interface CloudflareDnsRecord {
  id: string;
  zone_id: string;
  type: string;
  name: string;
  content: string;
  ttl: number;
  proxied: boolean;
}

export async function listDnsZones(): Promise<CloudflareDnsZone[]> {
  const token = requireCloudflareApiToken();
  const res = await providerFetch('Cloudflare DNS', 'https://api.cloudflare.com/client/v4/zones?per_page=50', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
    retries: 1,
  });
  const json = await readJsonSafe<{ success?: boolean; result?: Record<string, unknown>[]; errors?: { message?: string }[] }>(res);
  if (!res.ok || json?.success !== true) {
    throw new ProviderError('Cloudflare DNS', json?.errors?.[0]?.message || `Cloudflare list zones failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const rows = Array.isArray(json.result) ? json.result : [];
  return rows
    .filter((row) => typeof row?.id === 'string' && typeof row?.name === 'string')
    .map((row) => ({
      id: String(row.id),
      name: String(row.name),
      status: String(row.status || 'unknown'),
      name_servers: Array.isArray(row.name_servers) ? row.name_servers.filter((ns): ns is string => typeof ns === 'string') : [],
    }));
}

export async function listDnsRecords(zoneId: string): Promise<CloudflareDnsRecord[]> {
  const token = requireCloudflareApiToken();
  const res = await providerFetch(
    'Cloudflare DNS',
    `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records?per_page=100`,
    { method: 'GET', headers: { Authorization: `Bearer ${token}` }, retries: 1 }
  );
  const json = await readJsonSafe<{ success?: boolean; result?: Record<string, unknown>[]; errors?: { message?: string }[] }>(res);
  if (!res.ok || json?.success !== true) {
    throw new ProviderError('Cloudflare DNS', json?.errors?.[0]?.message || `Cloudflare list DNS records failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const rows = Array.isArray(json.result) ? json.result : [];
  return rows
    .filter((row) => typeof row?.id === 'string')
    .map((row) => ({
      id: String(row.id),
      zone_id: zoneId,
      type: String(row.type || ''),
      name: String(row.name || ''),
      content: String(row.content || ''),
      ttl: typeof row.ttl === 'number' ? row.ttl : 1,
      proxied: Boolean(row.proxied),
    }));
}

export async function createDnsRecord(
  zoneId: string,
  input: { type: 'A' | 'AAAA' | 'CNAME' | 'TXT' | 'MX' | 'NS'; name: string; content: string; ttl?: number; proxied?: boolean; priority?: number }
): Promise<CloudflareDnsRecord> {
  const token = requireCloudflareApiToken();
  const payload: Record<string, unknown> = {
    type: input.type,
    name: input.name,
    content: input.content,
    ttl: input.ttl ?? 1,
  };
  if (input.type === 'A' || input.type === 'AAAA' || input.type === 'CNAME') {
    payload.proxied = Boolean(input.proxied);
  }
  if (input.type === 'MX') {
    payload.priority = input.priority ?? 10;
  }
  const res = await providerFetch(
    'Cloudflare DNS',
    `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }
  );
  const json = await readJsonSafe<{ success?: boolean; result?: Record<string, unknown>; errors?: { message?: string }[] }>(res);
  if (!res.ok || json?.success !== true || !json?.result?.id) {
    throw new ProviderError('Cloudflare DNS', json?.errors?.[0]?.message || `Cloudflare create DNS record failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const r = json.result;
  return {
    id: String(r.id),
    zone_id: zoneId,
    type: String(r.type || input.type),
    name: String(r.name || input.name),
    content: String(r.content || input.content),
    ttl: typeof r.ttl === 'number' ? r.ttl : (input.ttl ?? 1),
    proxied: Boolean(r.proxied),
  };
}

export async function updateDnsRecord(
  zoneId: string,
  recordId: string,
  input: { type: 'A' | 'AAAA' | 'CNAME' | 'TXT' | 'MX' | 'NS'; name: string; content: string; ttl?: number; proxied?: boolean; priority?: number }
): Promise<CloudflareDnsRecord> {
  const token = requireCloudflareApiToken();
  const payload: Record<string, unknown> = {
    type: input.type,
    name: input.name,
    content: input.content,
    ttl: input.ttl ?? 1,
  };
  if (input.type === 'A' || input.type === 'AAAA' || input.type === 'CNAME') {
    payload.proxied = Boolean(input.proxied);
  }
  if (input.type === 'MX') {
    payload.priority = input.priority ?? 10;
  }
  const res = await providerFetch(
    'Cloudflare DNS',
    `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(recordId)}`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
    }
  );
  const json = await readJsonSafe<{ success?: boolean; result?: Record<string, unknown>; errors?: { message?: string }[] }>(res);
  if (!res.ok || json?.success !== true || !json?.result?.id) {
    throw new ProviderError('Cloudflare DNS', json?.errors?.[0]?.message || `Cloudflare update DNS record failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const r = json.result;
  return {
    id: String(r.id),
    zone_id: zoneId,
    type: String(r.type || input.type),
    name: String(r.name || input.name),
    content: String(r.content || input.content),
    ttl: typeof r.ttl === 'number' ? r.ttl : (input.ttl ?? 1),
    proxied: Boolean(r.proxied),
  };
}

export async function deleteDnsRecord(zoneId: string, recordId: string) {
  const token = requireCloudflareApiToken();
  const res = await providerFetch(
    'Cloudflare DNS',
    `https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(zoneId)}/dns_records/${encodeURIComponent(recordId)}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
  );
  if (res.status === 404) return { deleted: true, alreadyMissing: true };
  const json = await readJsonSafe<{ success?: boolean; errors?: { message?: string }[] }>(res);
  if (!res.ok || json?.success === false) {
    throw new ProviderError('Cloudflare DNS', json?.errors?.[0]?.message || `Cloudflare delete DNS record failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { deleted: true };
}
