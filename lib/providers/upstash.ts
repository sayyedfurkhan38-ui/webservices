import { assertEnv, providerFetch, ProviderError, readJsonSafe } from '@/lib/providers/http';

const UPSTASH_BASE_URL = 'https://api.upstash.com/v2/redis';

function requireUpstashAuth(): string {
  assertEnv('Upstash Redis', {
    UPSTASH_EMAIL: process.env.UPSTASH_EMAIL,
    UPSTASH_API_KEY: process.env.UPSTASH_API_KEY,
  });
  return `Basic ${Buffer.from(`${process.env.UPSTASH_EMAIL!.trim()}:${process.env.UPSTASH_API_KEY!.trim()}`).toString('base64')}`;
}

export interface UpstashDatabaseSummary {
  database_id: string;
  database_name: string;
  region: string;
  endpoint: string;
  connection_uri?: string;
}

export async function listUpstashDatabases(): Promise<UpstashDatabaseSummary[]> {
  const auth = requireUpstashAuth();
  const res = await providerFetch('Upstash Redis', `${UPSTASH_BASE_URL}/databases`, {
    method: 'GET',
    headers: { Authorization: auth },
    retries: 1,
  });
  const body = await readJsonSafe<Record<string, unknown>[] | { error?: string }>(res);
  if (!res.ok) {
    throw new ProviderError(
      'Upstash Redis',
      (!Array.isArray(body) && body?.error) || `Upstash list databases failed (HTTP ${res.status}).`,
      { status: 502, upstreamStatus: res.status }
    );
  }
  return (Array.isArray(body) ? body : [])
    .filter((db) => typeof db?.database_id === 'string')
    .map((db) => ({
      database_id: String(db.database_id),
      database_name: String(db.database_name || db.database_id),
      region: String(db.region || ''),
      endpoint: String(db.endpoint || ''),
    }));
}

export async function createUpstashDatabase(name: string, region: string): Promise<UpstashDatabaseSummary> {
  const auth = requireUpstashAuth();
  const res = await providerFetch('Upstash Redis', `${UPSTASH_BASE_URL}/database`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: auth },
    body: JSON.stringify({ name, region, tls: true, eviction: false }),
    timeoutMs: 20_000,
  });
  const created = await readJsonSafe<{
    database_id?: string;
    database_name?: string;
    region?: string;
    endpoint?: string;
    username?: string;
    password?: string;
    error?: string;
  }>(res);

  if (!res.ok || !created?.database_id || !created?.endpoint || !created?.password) {
    throw new ProviderError(
      'Upstash Redis',
      created?.error || `Upstash Redis provisioning failed (HTTP ${res.status}).`,
      { status: 502, upstreamStatus: res.status }
    );
  }

  const username = created.username || 'default';
  const connectionUri = `rediss://${encodeURIComponent(username)}:${encodeURIComponent(created.password)}@${created.endpoint}:6379`;

  return {
    database_id: created.database_id,
    database_name: created.database_name || name,
    region: created.region || region,
    endpoint: created.endpoint,
    connection_uri: connectionUri,
  };
}

export async function deleteUpstashDatabase(databaseId: string) {
  const auth = requireUpstashAuth();
  const res = await providerFetch('Upstash Redis', `${UPSTASH_BASE_URL}/database/${encodeURIComponent(databaseId)}`, {
    method: 'DELETE',
    headers: { Authorization: auth },
  });
  if (res.status === 404) return { deleted: true, alreadyMissing: true };
  if (!res.ok) {
    const body = await readJsonSafe<{ error?: string }>(res);
    throw new ProviderError('Upstash Redis', body?.error || `Upstash Redis deletion failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { deleted: true };
}

export interface UpstashDatabaseStats {
  database_id: string;
  total_monthly_requests: number;
  total_monthly_read_requests: number;
  total_monthly_write_requests: number;
  current_storage_bytes: number;
  current_connections: number;
}

export async function getUpstashDatabaseStats(databaseId: string): Promise<UpstashDatabaseStats> {
  const auth = requireUpstashAuth();
  const res = await providerFetch(
    'Upstash Redis',
    `${UPSTASH_BASE_URL}/stats/${encodeURIComponent(databaseId)}`,
    { method: 'GET', headers: { Authorization: auth }, retries: 1 }
  );
  const body = await readJsonSafe<Record<string, unknown>>(res);
  if (!res.ok || !body) {
    throw new ProviderError(
      'Upstash Redis',
      (typeof body?.error === 'string' && body.error) || `Upstash Redis stats lookup failed (HTTP ${res.status}).`,
      { status: 502, upstreamStatus: res.status }
    );
  }
  return {
    database_id: databaseId,
    total_monthly_requests: Number(body.total_monthly_requests ?? body.monthly_requests ?? 0) || 0,
    total_monthly_read_requests: Number(body.total_monthly_read_requests ?? 0) || 0,
    total_monthly_write_requests: Number(body.total_monthly_write_requests ?? 0) || 0,
    current_storage_bytes: Number(body.current_storage ?? body.data_size ?? 0) || 0,
    current_connections: Number(body.connections ?? 0) || 0,
  };
}

