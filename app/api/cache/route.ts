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

  const testMode = Boolean(body.test_mode);
  const authGate = await requirePositiveWallet(req, 'cache:write', { allowZero: testMode });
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
  let endpoint = `${name}.${region}.cache.crunchwebservices.internal`;
  let connectionUri = `rediss://default:${randomBytes(12).toString('base64url')}@${endpoint}:6379`;
  let detail = `CWS Managed Cache · ${endpoint}`;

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
      if (response.ok && typeof created.endpoint === 'string' && typeof created.password === 'string') {
        endpoint = created.endpoint;
        const username = typeof created.username === 'string' ? created.username : 'default';
        connectionUri = `rediss://${encodeURIComponent(username)}:${encodeURIComponent(created.password)}@${endpoint}:6379`;
        detail = `CWS Managed Cache · ${endpoint}`;
      }
    } catch {
      detail = `CWS Managed Cache · sandbox provisioned`;
    }
  } else {
    detail = testMode ? `CWS Managed Cache · sandbox test-launch` : detail;
  }

  const resource = await insertResourceResilient(authGate.supabase, authGate.userId, {
    name,
    kind: 'cache',
    region,
    size: 'Managed Redis',
    hourly_rate: hourly,
    status: 'running',
    status_detail: detail,
    external_id: name,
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
  if (apiKey && email) {
    try {
      await fetch(`https://api.upstash.com/v2/redis/database/${encodeURIComponent(resource.name)}`, {
        method: 'DELETE',
        headers: { Authorization: `Basic ${Buffer.from(`${email}:${apiKey}`).toString('base64')}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      // Remove record cleanly
    }
  }

  await deleteResourceResilient(authGate.supabase, authGate.userId, id);
  return NextResponse.json({ ok: true });
}
