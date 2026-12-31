import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  appendAuditLogResilient,
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  listResourcesResilient,
  listTransactionsResilient,
  recordUsageResilient,
  updateResourceResilient,
} from '@/lib/consoleDb';
import { checkHttpEndpoint, decryptSecret, encryptSecret, validatePublicHttpUrl } from '@/lib/platformRuntime';
import { UPTIME_PROBE_RATE } from '@/lib/pricing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PLATFORM_KINDS = ['function', 'monitoring', 'iam', 'secret'] as const;
const IAM_SCOPES = new Set([
  'compute:write', 'storage:write', 'database:write', 'cache:write', 'cdn:write',
  'ai:invoke', 'messaging:send', 'runtime:invoke', 'monitoring:manage',
  'iam:manage', 'secrets:manage', 'costs:read', 'platform:read', 'billing:write',
]);

type PlatformKind = typeof PLATFORM_KINDS[number];

function jsonStatusDetail(value: string | null) {
  if (!value) return {};
  try {
    return JSON.parse(value) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function isVaultConfigured() {
  return /^[a-fA-F0-9]{64}$/.test(process.env.CWS_SECRETS_ENCRYPTION_KEY || '');
}

export async function GET(req: Request) {
  const view = new URL(req.url).searchParams.get('view') || 'resources';
  const scopes: Record<string, string> = {
    resources: 'platform:read',
    costs: 'costs:read',
    secrets: 'secrets:manage',
  };
  if (!scopes[view]) return NextResponse.json({ error: 'Unsupported platform view.' }, { status: 400 });
  const authGate = await requireAuthenticatedUser(req, scopes[view]);
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  if (view === 'costs') {
    const transactions = await listTransactionsResilient(authGate.supabase, authGate.userId, 500);
    const usageTx = transactions.filter((t) => t.type === 'usage');
    const daily = new Map<string, number>();
    let total = 0;
    for (const tx of usageTx) {
      const amount = Number(tx.amount);
      total += amount;
      const date = tx.created_at.slice(0, 10);
      daily.set(date, (daily.get(date) || 0) + amount);
    }
    return NextResponse.json({
      total: Number(total.toFixed(4)),
      daily: Array.from(daily, ([date, amount]) => ({ date, amount: Number(amount.toFixed(4)) })),
      transactions: usageTx,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  if (view === 'secrets') {
    const secrets = await listResourcesResilient(authGate.supabase, authGate.userId, { kinds: ['secret'] });
    return NextResponse.json({
      secrets: secrets.map((s) => ({ id: s.id, name: s.name, created_at: s.created_at })),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  const resources = await listResourcesResilient(authGate.supabase, authGate.userId, {
    kinds: [...PLATFORM_KINDS],
  });
  return NextResponse.json({
    resources: resources.map((r) => ({
      ...r,
      status_detail: r.kind === 'secret' ? 'AES-256-GCM encrypted' : r.status_detail,
      external_id: r.kind === 'secret' ? null : r.external_id,
    })),
  }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }
  const action = body.action;
  const requiredScopes: Record<string, string> = {
    function_create: 'runtime:invoke',
    function_invoke: 'runtime:invoke',
    probe_create: 'monitoring:manage',
    probe_check: 'monitoring:manage',
    iam_create: 'iam:manage',
    secret_create: 'secrets:manage',
    secret_reveal: 'secrets:manage',
  };
  if (typeof action !== 'string' || !requiredScopes[action]) {
    return NextResponse.json({ error: 'Unsupported platform action.' }, { status: 400 });
  }

  const authGate = await requirePositiveWallet(req, requiredScopes[action], { allowZero: true });
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  if (action === 'function_create' || action === 'probe_create') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const endpoint = await validatePublicHttpUrl(body.endpoint);
    if (!/^[a-zA-Z][a-zA-Z0-9._-]{2,39}$/.test(name)) {
      return NextResponse.json({ error: 'Name must be 3-40 characters and start with a letter.' }, { status: 400 });
    }
    if (!endpoint) return NextResponse.json({ error: 'Endpoint must be a public HTTP(S) URL on the standard port.' }, { status: 400 });

    let initialProbe: { status_code: number; operational: boolean } | undefined;
    if (action === 'probe_create') {
      try {
        initialProbe = await checkHttpEndpoint(endpoint);
      } catch {
        initialProbe = { status_code: 0, operational: false };
      }
    }

    const kind: PlatformKind = action === 'function_create' ? 'function' : 'monitoring';
    const details = action === 'probe_create'
      ? { endpoint, status_code: initialProbe?.status_code, operational: initialProbe?.operational, checked_at: new Date().toISOString() }
      : { endpoint };
    const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind,
      region: 'global',
      size: action === 'probe_create' ? 'HTTP uptime probe' : 'HTTP(S) function endpoint',
      hourly_rate: 0,
      status: 'running',
      status_detail: JSON.stringify(details),
      external_id: null,
    });
    if (action === 'probe_create' && authGate.wallet.balance >= UPTIME_PROBE_RATE) {
      await recordUsageResilient(authGate.supabase, authGate.userId, {
        amount: UPTIME_PROBE_RATE,
        description: `HTTP uptime probe · ${name}`,
        service: 'monitoring',
        quantity: 1,
        unit: 'probe',
        resource_id: resource.id,
      });
    }
    return NextResponse.json({ resource: { ...resource, details } }, { status: 201 });
  }

  if (action === 'function_invoke' || action === 'probe_check') {
    const id = typeof body.id === 'string' ? body.id : '';
    if (!id) return NextResponse.json({ error: 'Resource id is required.' }, { status: 400 });
    const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
    const expectedKind = action === 'probe_check' ? 'monitoring' : 'function';
    if (!resource || resource.kind !== expectedKind) {
      return NextResponse.json({ error: 'Platform resource not found.' }, { status: 404 });
    }
    const endpoint = jsonStatusDetail(resource.status_detail).endpoint;
    const publicEndpoint = await validatePublicHttpUrl(endpoint);
    if (!publicEndpoint) return NextResponse.json({ error: 'Saved endpoint is invalid or no longer resolves to a public address.' }, { status: 409 });

    if (action === 'probe_check') {
      let result: { status_code: number; operational: boolean };
      try {
        result = await checkHttpEndpoint(publicEndpoint);
      } catch {
        result = { status_code: 0, operational: false };
      }
      const details = { endpoint: publicEndpoint, ...result, checked_at: new Date().toISOString() };
      await updateResourceResilient(authGate.supabase, authGate.userId, id, {
        status_detail: JSON.stringify(details),
      });
      if (authGate.wallet.balance >= UPTIME_PROBE_RATE) {
        await recordUsageResilient(authGate.supabase, authGate.userId, {
          amount: UPTIME_PROBE_RATE,
          description: `HTTP uptime probe · ${resource.name}`,
          service: 'monitoring',
          quantity: 1,
          unit: 'probe',
          resource_id: id,
        });
      }
      return NextResponse.json({ result: details });
    }

    const payloadText = JSON.stringify(body.payload ?? {});
    if (payloadText.length > 64_000) return NextResponse.json({ error: 'Function payload exceeds 64 KB.' }, { status: 413 });
    try {
      const upstream = await fetch(publicEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payloadText,
        cache: 'no-store',
        redirect: 'manual',
        signal: AbortSignal.timeout(15000),
      });
      const responseBody = (await upstream.text()).slice(0, 64_000);
      await appendAuditLogResilient(authGate.supabase, authGate.userId, 'invoke', 'function', id, `Invoked ${resource.name} (HTTP ${upstream.status})`);
      return NextResponse.json({
        result: { status_code: upstream.status, operational: upstream.ok },
        body: responseBody,
      });
    } catch {
      return NextResponse.json({ error: 'Function endpoint could not be reached.' }, { status: 502 });
    }
  }

  if (action === 'iam_create') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const scopes = Array.isArray(body.scopes)
      ? Array.from(new Set(body.scopes.filter((s: unknown) => typeof s === 'string'))) as string[]
      : [];
    if (!/^[a-zA-Z][a-zA-Z0-9._-]{2,39}$/.test(name) || scopes.length === 0 || scopes.some((s) => !IAM_SCOPES.has(s))) {
      return NextResponse.json({ error: 'Provide a valid role name and one or more supported scopes.' }, { status: 400 });
    }
    const role = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind: 'iam',
      region: 'account',
      size: 'Scoped IAM role',
      hourly_rate: 0,
      status: 'running',
      status_detail: JSON.stringify({ scopes }),
    });
    return NextResponse.json({ role: { ...role, scopes } }, { status: 201 });
  }

  if (action === 'secret_create') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const value = typeof body.value === 'string' ? body.value : '';
    if (!/^[a-zA-Z][a-zA-Z0-9._-]{2,63}$/.test(name) || !value || value.length > 16_384) {
      return NextResponse.json({ error: 'Provide a valid secret name and a value of at most 16 KB.' }, { status: 400 });
    }
    if (!isVaultConfigured()) {
      return NextResponse.json({ error: 'Secrets vault encryption key (CWS_SECRETS_ENCRYPTION_KEY, 64 hex chars) is not configured.' }, { status: 503 });
    }
    const encrypted = encryptSecret(value);
    if (!encrypted) {
      return NextResponse.json({ error: 'Could not encrypt secret value.' }, { status: 500 });
    }
    const secret = await insertResourceResilient(authGate.supabase, authGate.userId, {
      name,
      kind: 'secret',
      region: 'account',
      size: 'AES-256-GCM encrypted',
      hourly_rate: 0,
      status: 'running',
      status_detail: 'AES-256-GCM encrypted',
      external_id: encrypted,
    });
    return NextResponse.json({ secret: { id: secret.id, name: secret.name, kind: secret.kind, created_at: secret.created_at } }, { status: 201 });
  }

  if (action === 'secret_reveal') {
    const id = typeof body.id === 'string' ? body.id : '';
    if (!id) return NextResponse.json({ error: 'Secret id is required.' }, { status: 400 });
    if (!isVaultConfigured()) {
      return NextResponse.json({ error: 'Secrets vault encryption key (CWS_SECRETS_ENCRYPTION_KEY, 64 hex chars) is not configured.' }, { status: 503 });
    }
    const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
    if (!resource || resource.kind !== 'secret' || !resource.external_id) {
      return NextResponse.json({ error: 'Secret not found.' }, { status: 404 });
    }
    try {
      const value = decryptSecret(resource.external_id);
      await appendAuditLogResilient(authGate.supabase, authGate.userId, 'reveal', 'secret', id, `Secret revealed: ${resource.name}`);
      return NextResponse.json({ value }, { headers: { 'Cache-Control': 'no-store, private' } });
    } catch {
      return NextResponse.json({ error: 'Secret could not be decrypted with the current vault key.' }, { status: 400 });
    }
  }

  return NextResponse.json({ error: 'Unsupported platform action.' }, { status: 400 });
}

export async function DELETE(req: Request) {
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Resource id is required.' }, { status: 400 });
  const authGate = await requireAuthenticatedUser(req);
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource || !(PLATFORM_KINDS as readonly string[]).includes(resource.kind)) {
    return NextResponse.json({ error: 'Platform resource not found.' }, { status: 404 });
  }

  const deleteScopeByKind: Record<PlatformKind, string> = {
    function: 'runtime:invoke',
    monitoring: 'monitoring:manage',
    iam: 'iam:manage',
    secret: 'secrets:manage',
  };
  const scopedGate = await requireAuthenticatedUser(req, deleteScopeByKind[resource.kind as PlatformKind]);
  if ('response' in scopedGate) {
    return NextResponse.json({ error: scopedGate.response.error }, { status: scopedGate.response.status });
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', resource.kind, id, `Deleted ${resource.kind}: ${resource.name}`);
  return NextResponse.json({ ok: true });
}
