import { assertEnv, providerFetch, ProviderError, readJsonSafe } from '@/lib/providers/http';

const NEON_BASE_URL = 'https://console.neon.tech/api/v2';

function requireNeonKey(): string {
  assertEnv('Neon PostgreSQL', { NEON_API_KEY: process.env.NEON_API_KEY });
  return process.env.NEON_API_KEY!.trim();
}

export interface NeonProjectSummary {
  id: string;
  name: string;
  region_id: string;
  pg_version?: number;
  connection_uri?: string;
}

export async function listNeonProjects(): Promise<NeonProjectSummary[]> {
  const apiKey = requireNeonKey();
  const res = await providerFetch('Neon PostgreSQL', `${NEON_BASE_URL}/projects?limit=100`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    retries: 1,
  });
  const body = await readJsonSafe<{ projects?: Record<string, unknown>[]; message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Neon PostgreSQL', body?.message || `Neon list projects failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return (body && Array.isArray(body.projects) ? body.projects : [])
    .filter((p) => typeof p?.id === 'string')
    .map((p) => ({
      id: String(p.id),
      name: String(p.name || p.id),
      region_id: String(p.region_id || ''),
      pg_version: typeof p.pg_version === 'number' ? p.pg_version : undefined,
    }));
}

export async function createNeonPostgresProject(name: string, region: string): Promise<NeonProjectSummary> {
  const apiKey = requireNeonKey();
  const createResponse = await providerFetch('Neon PostgreSQL', `${NEON_BASE_URL}/projects`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ project: { name, region_id: region } }),
    timeoutMs: 20_000,
  });
  const created = await readJsonSafe<{
    project?: { id?: string; name?: string; region_id?: string; pg_version?: number };
    branch?: { id?: string };
    databases?: { name?: string }[];
    endpoints?: { host?: string }[];
    message?: string;
  }>(createResponse);

  if (!createResponse.ok || !created?.project?.id) {
    throw new ProviderError(
      'Neon PostgreSQL',
      created?.message || `Neon PostgreSQL provisioning failed (HTTP ${createResponse.status}).`,
      { status: 502, upstreamStatus: createResponse.status }
    );
  }

  const projectId = String(created.project.id);
  const branchId = String(created.branch?.id || '');
  const databaseName = String(created.databases?.[0]?.name || 'neondb');
  const endpointHost = created.endpoints?.find((item) => typeof item.host === 'string')?.host;

  let connectionUri: string | undefined;
  if (branchId && endpointHost) {
    const roleName = `cws_${name.toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40)}`;
    const roleRes = await providerFetch(
      'Neon PostgreSQL',
      `${NEON_BASE_URL}/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}/roles`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ role: { name: roleName } }),
        timeoutMs: 15_000,
      }
    );
    const roleJson = await readJsonSafe<{ role?: { name?: string; password?: string }; message?: string }>(roleRes);
    if (!roleRes.ok || !roleJson?.role?.name || !roleJson?.role?.password) {
      // Attempt cleanup so we don't leak an orphaned Neon project without returned credentials
      await providerFetch('Neon PostgreSQL', `${NEON_BASE_URL}/projects/${encodeURIComponent(projectId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${apiKey}` },
      }).catch(() => null);
      throw new ProviderError(
        'Neon PostgreSQL',
        roleJson?.message || 'Neon created the project but role creation failed. The project was rolled back.',
        { status: 502, upstreamStatus: roleRes.status }
      );
    }
    connectionUri = `postgresql://${encodeURIComponent(roleJson.role.name)}:${encodeURIComponent(roleJson.role.password)}@${endpointHost}/${encodeURIComponent(databaseName)}?sslmode=require`;
  }

  return {
    id: projectId,
    name: String(created.project.name || name),
    region_id: String(created.project.region_id || region),
    pg_version: created.project.pg_version,
    connection_uri: connectionUri,
  };
}

export async function deleteNeonProject(projectId: string) {
  const apiKey = requireNeonKey();
  const res = await providerFetch('Neon PostgreSQL', `${NEON_BASE_URL}/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${apiKey}` },
  });
  if (res.status === 404) return { deleted: true, alreadyMissing: true };
  if (!res.ok) {
    const body = await readJsonSafe<{ message?: string }>(res);
    throw new ProviderError('Neon PostgreSQL', body?.message || `Neon project deletion failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { deleted: true };
}

export interface NeonBranchSummary {
  id: string;
  name: string;
  project_id: string;
  current_state: string;
  primary: boolean;
  created_at?: string;
}

export async function listNeonBranches(projectId: string): Promise<NeonBranchSummary[]> {
  const apiKey = requireNeonKey();
  const res = await providerFetch('Neon PostgreSQL', `${NEON_BASE_URL}/projects/${encodeURIComponent(projectId)}/branches`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${apiKey}` },
    retries: 1,
  });
  const body = await readJsonSafe<{ branches?: Record<string, unknown>[]; message?: string }>(res);
  if (!res.ok) {
    throw new ProviderError('Neon PostgreSQL', body?.message || `Neon list branches failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const rows = body && Array.isArray(body.branches) ? body.branches : [];
  return rows
    .filter((b) => typeof b?.id === 'string')
    .map((b) => ({
      id: String(b.id),
      name: String(b.name || b.id),
      project_id: projectId,
      current_state: String(b.current_state || 'unknown'),
      primary: Boolean(b.primary),
      created_at: typeof b.created_at === 'string' ? b.created_at : undefined,
    }));
}

export async function createNeonBranch(projectId: string, name: string, parentBranchId?: string): Promise<NeonBranchSummary> {
  const apiKey = requireNeonKey();
  const payload: { branch: { name: string; parent_id?: string }; endpoints: { type: 'read_write' }[] } = {
    branch: { name, ...(parentBranchId ? { parent_id: parentBranchId } : {}) },
    endpoints: [{ type: 'read_write' }],
  };
  const res = await providerFetch('Neon PostgreSQL', `${NEON_BASE_URL}/projects/${encodeURIComponent(projectId)}/branches`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(payload),
    timeoutMs: 20_000,
  });
  const body = await readJsonSafe<{ branch?: Record<string, unknown>; message?: string }>(res);
  if (!res.ok || typeof body?.branch?.id !== 'string') {
    throw new ProviderError('Neon PostgreSQL', body?.message || `Neon branch creation failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  const b = body.branch;
  return {
    id: String(b.id),
    name: String(b.name || name),
    project_id: projectId,
    current_state: String(b.current_state || 'init'),
    primary: Boolean(b.primary),
    created_at: typeof b.created_at === 'string' ? b.created_at : undefined,
  };
}

export async function deleteNeonBranch(projectId: string, branchId: string) {
  const apiKey = requireNeonKey();
  const res = await providerFetch(
    'Neon PostgreSQL',
    `${NEON_BASE_URL}/projects/${encodeURIComponent(projectId)}/branches/${encodeURIComponent(branchId)}`,
    { method: 'DELETE', headers: { Authorization: `Bearer ${apiKey}` } }
  );
  if (res.status === 404) return { deleted: true, alreadyMissing: true };
  if (!res.ok) {
    const body = await readJsonSafe<{ message?: string }>(res);
    throw new ProviderError('Neon PostgreSQL', body?.message || `Neon branch deletion failed (HTTP ${res.status}).`, {
      status: 502,
      upstreamStatus: res.status,
    });
  }
  return { deleted: true };
}

export interface NeonProjectConsumption {
  project_id: string;
  compute_time_seconds: number;
  compute_cu_hours: number;
  storage_bytes: number;
  storage_gb: number;
  written_data_bytes: number;
  consumption_period_start?: string;
  consumption_period_end?: string;
}

export async function getNeonProjectConsumption(projectId: string): Promise<NeonProjectConsumption> {
  const apiKey = requireNeonKey();
  const res = await providerFetch(
    'Neon PostgreSQL',
    `${NEON_BASE_URL}/projects/${encodeURIComponent(projectId)}`,
    { method: 'GET', headers: { Authorization: `Bearer ${apiKey}` }, retries: 1 }
  );
  const body = await readJsonSafe<{ project?: Record<string, unknown>; message?: string }>(res);
  if (!res.ok || !body?.project) {
    throw new ProviderError(
      'Neon PostgreSQL',
      body?.message || `Neon project usage lookup failed (HTTP ${res.status}).`,
      { status: 502, upstreamStatus: res.status }
    );
  }
  const p = body.project;
  const computeSeconds = Number(p.compute_time_seconds ?? p.active_time_seconds ?? 0) || 0;
  const storageBytes = Number(p.synthetic_storage_size ?? p.data_storage_bytes_hour ?? 0) || 0;
  return {
    project_id: projectId,
    compute_time_seconds: computeSeconds,
    compute_cu_hours: Number((computeSeconds / 3600).toFixed(4)),
    storage_bytes: storageBytes,
    storage_gb: Number((storageBytes / (1024 ** 3)).toFixed(4)),
    written_data_bytes: Number(p.written_data_bytes ?? 0) || 0,
    consumption_period_start: typeof p.consumption_period_start === 'string' ? p.consumption_period_start : undefined,
    consumption_period_end: typeof p.consumption_period_end === 'string' ? p.consumption_period_end : undefined,
  };
}

