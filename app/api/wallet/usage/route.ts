import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { recordUsageResilient } from '@/lib/consoleDb';

export async function POST(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'billing:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  let body: {
    amount?: unknown;
    description?: unknown;
    service?: unknown;
    quantity?: unknown;
    unit?: unknown;
    resource_id?: unknown;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const service = body.service ?? 'other';
  const quantity = body.quantity ?? 1;
  const unit = body.unit ?? 'charge';
  const resourceId = body.resource_id ?? null;
  const supportedServices = ['compute', 'gpu', 'database', 'cache', 'storage', 'cdn', 'ai', 'runtime', 'monitoring', 'other'];
  const supportedUnits = ['hour', 'resource_hour', 'gb', 'token', 'probe', 'invocation', 'charge'];
  if (
    typeof body.amount !== 'number' || !Number.isFinite(body.amount) || body.amount <= 0 || body.amount > 100000 ||
    typeof body.description !== 'string' || !body.description.trim() ||
    typeof service !== 'string' || !supportedServices.includes(service) ||
    typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0 ||
    typeof unit !== 'string' || !supportedUnits.includes(unit)
  ) {
    return NextResponse.json({ error: 'Provide a positive charge, supported service and unit, and valid usage quantity.' }, { status: 400 });
  }

  const data = await recordUsageResilient(authGate.supabase, authGate.userId, {
    amount: body.amount,
    description: body.description.trim(),
    service,
    quantity,
    unit,
    resource_id: typeof resourceId === 'string' ? resourceId : null,
  });

  return NextResponse.json(data);
}
