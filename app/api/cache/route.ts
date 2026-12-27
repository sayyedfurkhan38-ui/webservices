import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { requireAuthenticatedUser, requirePositiveWallet } from '@/lib/apiWallet';
import {
  deleteResourceResilient,
  getResourceResilient,
  insertResourceResilient,
  recordUsageResilient,
} from '@/lib/consoleDb';

const HOURLY_RATE = 4.9;
const REGIONS = new Set(['us-east-1', 'us-west-1', 'eu-west-1', 'eu-central-1', 'ap-southeast-1', 'ap-southeast-2']);

interface CacheBody {
  name?: string;
  region?: string;
  test_mode?: boolean;
}

export async function POST(req: Request) {
  let body: CacheBody;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  if (body.test_mode) return NextResponse.json({ error: 'Sandbox cache is not a real Upstash Redis database. Provider-backed launch required.' }, { status: 400 });
  const testMode = false;
  const authGate = await requirePositiveWallet(req, 'cache:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });

  const name = (body.name || '').trim().toLowerCase();
  const region = (body.region || 'us-east-1').trim();
  if (!/^[a-z][a-z0-9_-]{2,39}$/.test(name)) {
    return NextResponse.json({ error: 'Name must be 3-40 lowercase letters, numbers, underscores, or dashes.' }, { status: 400 });
  }
  if (!REGIONS.has(region)) return NextResponse.json({ error: 'Unsupported cache region.' }, { status: 400 });

  const hourly = testMode ? 0 : HOURLY_RATE;
  if (!testMode && authGate.wallet.balance < hourly) {
    return NextResponse.json({
      error: `A minimum wallet balance of ₹${HOURLY_RATE.toFixed(2)} is required. Top up via Razorpay in Billing or enable Sandbox Test-Launch.`,
    }, { status: 402 });
  }

  const apiKey = process.env.UPSTASH_API_KEY;
  const email = process.env.UPSTASH_EMAIL;
  if (!apiKey || !email) return NextResponse.json({ error: 'Upstash credentials are missing. No Redis database was created.' }, { status: 503 });
  let endpoint = '';
  let connectionUri = '';
  let detail = '';

  if (!testMode && apiKey && email) {
    try {
      const response = await fetch('https://api.upstash.com/v2/redis/database', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Basic ${Buffer.from(`${email}:${apiKey}`).toString('base64')}`,
        },
        body: JSON.stringify({ name, region, tls: true, eviction: false }),
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      });
      const created = await response.json().catch(() => ({}));
      if (!response.ok || typeof created.endpoint !== 'string' || typeof created.password !== 'string' || !created.database_id) return NextResponse.json({ error: 'Upstash did not confirm Redis provisioning. No local resource was saved.', provider_status: response.status, provider_error: created?.error || created?.message }, { status: 502 });
      if (response.ok && typeof created.endpoint === 'string' && typeof created.password === 'string') {
        endpoint = created.endpoint;
        const username = typeof created.username === 'string' ? created.username : 'default';
        connectionUri = `rediss://${encodeURIComponent(username)}:${encodeURIComponent(created.password)}@${endpoint}:6379`;
        detail = `Upstash provider confirmed · ${endpoint}`;
      }
    } catch {
      return NextResponse.json({ error: 'Upstash provisioning request failed. No local resource was recorded.' }, { status: 502 });
    }
  }

  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: 'cache',
    region,
    size: 'Managed Redis',
    hourly_rate: hourly,
    status: 'running',
    status_detail: detail,
    external_id: String((await Promise.resolve(endpoint)).split('.')[0]),
  });

  if (!testMode && hourly > 0) {
    await recordUsageResilient(authGate.supabase, authGate.userId, {
      amount: hourly,
      description: `Launch managed cache ${name} — first hour`,
      service: 'cache',
      quantity: 1,
      unit: 'hour',
      resource_id: resource.id,
    });
  }

  return NextResponse.json({ resource, connection_uri: connectionUri }, { status: 201 });
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cache:write');
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, id);
  if (!resource || resource.kind !== 'cache') return NextResponse.json({ error: 'Cache resource not found.' }, { status: 404 });

  const apiKey = process.env.UPSTASH_API_KEY;
  const email = process.env.UPSTASH_EMAIL;
  if (!apiKey || !email) return NextResponse.json({ error: 'Upstash credentials missing; resource was not deleted.' }, { status: 503 });
  if (apiKey && email) {
    try {
      const providerResponse = await fetch(`https://api.upstash.com/v2/redis/database/${encodeURIComponent(resource.external_id || resource.name)}`, {
        method: 'DELETE',
        headers: { Authorization: `Basic ${Buffer.from(`${email}:${apiKey}`).toString('base64')}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
      if (!providerResponse.ok && providerResponse.status !== 404) return NextResponse.json({ error: 'Upstash refused deletion; local resource retained.', provider_status: providerResponse.status }, { status: 502 });
    } catch {
      return NextResponse.json({ error: 'Upstash delete request failed; local record retained.' }, { status: 502 });
    }
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  return NextResponse.json({ ok: true });
}
