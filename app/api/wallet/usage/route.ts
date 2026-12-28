import { timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';
import { recordUsageResilient } from '@/lib/consoleDb';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return NextResponse.json({ error: 'Server-side usage metering endpoint requires CRON_SECRET.' }, { status: 503 });
  }

  const supplied = Buffer.from(req.headers.get('authorization') || '');
  const expected = Buffer.from(`Bearer ${cronSecret}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return NextResponse.json({ error: 'Direct client usage deductions are disabled. Usage is metered server-side.' }, { status: 403 });
  }

  let body: {
    user_id?: unknown;
    amount?: unknown;
    description?: unknown;
    service?: unknown;
    quantity?: unknown;
    unit?: unknown;
    resource_id?: unknown;
    idempotency_key?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const userId = typeof body.user_id === 'string' ? body.user_id.trim() : '';
  const service = body.service ?? 'other';
  const quantity = body.quantity ?? 1;
  const unit = body.unit ?? 'charge';
  const resourceId = body.resource_id ?? null;
  const idempotencyKey = typeof body.idempotency_key === 'string' ? body.idempotency_key.trim().slice(0, 128) : null;
  const supportedServices = ['compute', 'gpu', 'database', 'cache', 'storage', 'cdn', 'ai', 'runtime', 'monitoring', 'other'];
  const supportedUnits = ['hour', 'resource_hour', 'gb', 'token', 'probe', 'invocation', 'charge'];
  if (
    !userId ||
    typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount <= 0 || body.amount > 100000 ||
    typeof body.description !== 'string' || !body.description.trim() ||
    typeof service !== 'string' || !supportedServices.includes(service) ||
    typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0 ||
    typeof unit !== 'string' || !supportedUnits.includes(unit)
  ) {
    return NextResponse.json({ error: 'Provide user_id, a positive charge, supported service and unit, and valid usage quantity.' }, { status: 400 });
  }

  const supabase = getServiceRoleClient();
  const data = await recordUsageResilient(supabase, userId, {
    amount: body.amount,
    description: body.description.trim(),
    service,
    quantity,
    unit,
    resource_id: typeof resourceId === 'string' ? resourceId : null,
    idempotency_key: idempotencyKey || null,
  });

  return NextResponse.json(data);
}
