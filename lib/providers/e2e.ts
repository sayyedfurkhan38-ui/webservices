import { assertEnv, providerFetch, ProviderError, readJsonSafe } from '@/lib/providers/http';

const E2E_BASE_URL = 'https://api.e2enetworks.com/myaccount/api/v1';

export interface E2EConfig {
  apiKey: string;
  bearerToken: string;
  projectId: string;
  location: string;
}

export function getE2EConfig(): E2EConfig | null {
  const apiKey = (process.env.E2E_API_KEY || '').trim();
  const bearerToken = (process.env.E2E_API_TOKEN || '').trim();
  const projectId = (process.env.E2E_PROJECT_ID || '').trim();
  const location = (process.env.E2E_LOCATION || 'Delhi').trim();
  if (!apiKey || !bearerToken || !projectId) return null;
  return { apiKey, bearerToken, projectId, location };
}

export function requireE2EConfig(): E2EConfig {
  assertEnv('E2E Networks', {
    E2E_API_KEY: process.env.E2E_API_KEY,
    E2E_API_TOKEN: process.env.E2E_API_TOKEN,
    E2E_PROJECT_ID: process.env.E2E_PROJECT_ID,
  });
  return getE2EConfig()!;
}

function buildUrl(path: string, config: E2EConfig, extraParams: Record<string, string> = {}) {
  const params = new URLSearchParams({
    apikey: config.apiKey,
    project_id: config.projectId,
    location: config.location,
    ...extraParams,
  });
  return `${E2E_BASE_URL}${path}?${params.toString()}`;
}

function authHeaders(config: E2EConfig): HeadersInit {
  return {
    Authorization: `Bearer ${config.bearerToken}`,
    'Content-Type': 'application/json',
  };
}

export interface E2ENodeSummary {
  id: string;
  name: string;
  status: string;
  public_ip?: string | null;
  private_ip?: string | null;
  plan?: string | null;
}

function mapNode(raw: Record<string, unknown>): E2ENodeSummary | null {
  const id = raw.id ?? raw.node_id;
  if (id === undefined || id === null || String(id).trim() === '') return null;
  return {
    id: String(id),
    name: String(raw.name || raw.label || id),
    status: String(raw.status || 'unknown'),
    public_ip: typeof raw.public_ip_address === 'string' ? raw.public_ip_address : (typeof raw.public_ip === 'string' ? raw.public_ip : null),
    private_ip: typeof raw.private_ip_address === 'string' ? raw.private_ip_address : (typeof raw.private_ip === 'string' ? raw.private_ip : null),
    plan: typeof raw.plan === 'string' ? raw.plan : null,
  };
}

export async function listE2ENodes(): Promise<E2ENodeSummary[]> {
  const config = requireE2EConfig();
  const response = await providerFetch('E2E Networks', buildUrl('/nodes/', config), {
    method: 'GET',
    headers: authHeaders(config),
    retries: 1,
  });
  const body = await readJsonSafe<{ data?: unknown[]; message?: string }>(response);
  if (!response.ok) {
    throw new ProviderError(
      'E2E Networks',
      body?.message || `E2E Networks list nodes failed (HTTP ${response.status}).`,
      { status: 502, upstreamStatus: response.status }
    );
  }
  const rows = body && Array.isArray(body.data) ? body.data : [];
  return rows
    .map((item) => (item && typeof item === 'object' ? mapNode(item as Record<string, unknown>) : null))
    .filter((item): item is E2ENodeSummary => item !== null);
}

export async function getE2ENode(nodeId: string): Promise<E2ENodeSummary> {
  const config = requireE2EConfig();
  const response = await providerFetch('E2E Networks', buildUrl(`/nodes/${encodeURIComponent(nodeId)}/`, config), {
    method: 'GET',
    headers: authHeaders(config),
    retries: 1,
  });
  const body = await readJsonSafe<{ data?: Record<string, unknown>; message?: string }>(response);
  if (!response.ok) {
    throw new ProviderError(
      'E2E Networks',
      body?.message || `E2E Networks node lookup failed (HTTP ${response.status}).`,
      { status: response.status === 404 ? 404 : 502, upstreamStatus: response.status }
    );
  }
  const node = body?.data ? mapNode(body.data) : null;
  if (!node) {
    throw new ProviderError('E2E Networks', 'E2E Networks returned an invalid node payload.', { status: 502 });
  }
  return node;
}

export async function createE2ENode(input: {
  name: string;
  plan: string;
  image: string;
  region?: string;
}): Promise<E2ENodeSummary> {
  const config = requireE2EConfig();
  const response = await providerFetch('E2E Networks', buildUrl('/nodes/', config, {
    ...(input.region ? { location: input.region } : {}),
  }), {
    method: 'POST',
    headers: authHeaders(config),
    body: JSON.stringify({
      name: input.name,
      label: input.name,
      plan: input.plan,
      image: input.image,
      default_public_ip: true,
    }),
    timeoutMs: 20_000,
  });
  const body = await readJsonSafe<{ data?: Record<string, unknown>; message?: string; errors?: unknown }>(response);
  if (!response.ok) {
    throw new ProviderError(
      'E2E Networks',
      body?.message || `E2E Networks node provisioning failed (HTTP ${response.status}).`,
      { status: 502, upstreamStatus: response.status }
    );
  }
  const node = body?.data ? mapNode(body.data) : null;
  if (!node) {
    throw new ProviderError('E2E Networks', 'E2E Networks did not return a node ID.', { status: 502 });
  }
  return node;
}

function isStoppedState(status: string): boolean {
  const normalized = status.toLowerCase();
  return normalized.includes('off') || normalized.includes('stop') || normalized.includes('halt') || normalized.includes('shut') || normalized.includes('pause');
}

function isRunningState(status: string): boolean {
  const normalized = status.toLowerCase();
  return normalized.includes('running') || normalized.includes('active') || normalized === 'on';
}

export async function runE2ENodeAction(
  nodeId: string,
  action: 'power_on' | 'power_off' | 'reboot'
): Promise<{ ok: boolean; status: 'running' | 'paused' | 'unknown'; confirmed: boolean; provider_status: string }> {
  const config = requireE2EConfig();
  const response = await providerFetch('E2E Networks', buildUrl(`/nodes/${encodeURIComponent(nodeId)}/actions/`, config), {
    method: 'PUT',
    headers: authHeaders(config),
    body: JSON.stringify({ type: action }),
    timeoutMs: 15_000,
  });
  const body = await readJsonSafe<{ data?: { status?: string }; message?: string; status?: string }>(response);
  if (!response.ok) {
    throw new ProviderError(
      'E2E Networks',
      body?.message || `E2E Networks action "${action}" failed (HTTP ${response.status}).`,
      { status: 502, upstreamStatus: response.status }
    );
  }

  let providerStatus = String(body?.data?.status || body?.status || '').trim();
  if (!providerStatus || (action === 'power_off' && !isStoppedState(providerStatus)) || (action === 'power_on' && !isRunningState(providerStatus))) {
    try {
      const node = await getE2ENode(nodeId);
      providerStatus = node.status || providerStatus;
    } catch {
      // Keep providerStatus as returned; confirmed stays false if unverified.
    }
  }

  if (action === 'power_off') {
    const confirmed = isStoppedState(providerStatus);
    return {
      ok: confirmed,
      status: confirmed ? 'paused' : 'unknown',
      confirmed,
      provider_status: providerStatus || 'unconfirmed',
    };
  }

  if (action === 'power_on') {
    const confirmed = isRunningState(providerStatus);
    return {
      ok: true,
      status: confirmed ? 'running' : 'unknown',
      confirmed,
      provider_status: providerStatus || 'unconfirmed',
    };
  }

  return {
    ok: true,
    status: isStoppedState(providerStatus) ? 'paused' : 'running',
    confirmed: Boolean(providerStatus),
    provider_status: providerStatus || 'reboot_requested',
  };
}

export async function deleteE2ENode(nodeId: string): Promise<{ deleted: boolean; alreadyMissing?: boolean }> {
  const config = requireE2EConfig();
  const response = await providerFetch('E2E Networks', buildUrl(`/nodes/${encodeURIComponent(nodeId)}/`, config), {
    method: 'DELETE',
    headers: authHeaders(config),
    timeoutMs: 15_000,
  });
  if (response.status === 404) return { deleted: true, alreadyMissing: true };
  if (!response.ok) {
    const body = await readJsonSafe<{ message?: string }>(response);
    throw new ProviderError(
      'E2E Networks',
      body?.message || `E2E Networks node deletion failed (HTTP ${response.status}).`,
      { status: 502, upstreamStatus: response.status }
    );
  }
  return { deleted: true };
}
