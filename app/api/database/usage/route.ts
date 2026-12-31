import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { getResourceResilient } from '@/lib/consoleDb';
import { getNeonProjectConsumption } from '@/lib/providers/neon';
import { isProviderError } from '@/lib/providers/http';
import {
  calculateGst,
  DATABASE_HOURLY_RATE,
  POSTGRES_STORAGE_GB_MONTH_RATE,
} from '@/lib/pricing';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'database:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }

  const resourceId = new URL(req.url).searchParams.get('resource_id')?.trim();
  if (!resourceId) {
    return NextResponse.json({ error: 'resource_id is required.' }, { status: 400 });
  }

  const resource = await getResourceResilient(authGate.supabase, authGate.userId, resourceId);
  if (!resource || resource.kind !== 'database') {
    return NextResponse.json({ error: 'Database resource not found.' }, { status: 404 });
  }
  if (!resource.external_id || resource.external_id.startsWith('cws-sql-')) {
    return NextResponse.json({ error: 'Database resource does not have a verified upstream project ID.' }, { status: 409 });
  }

  try {
    const consumption = await getNeonProjectConsumption(resource.external_id);
    const computeCostInr = Number((consumption.compute_cu_hours * DATABASE_HOURLY_RATE).toFixed(4));
    const storageCostInr = Number((consumption.storage_gb * POSTGRES_STORAGE_GB_MONTH_RATE).toFixed(4));
    const subtotalInr = Number((computeCostInr + storageCostInr).toFixed(2));
    const gstBreakdown = calculateGst(subtotalInr);

    return NextResponse.json(
      {
        resource_id: resource.id,
        resource_name: resource.name,
        consumption,
        pricing: {
          compute_rate_per_cu_hour_inr: DATABASE_HOURLY_RATE,
          storage_rate_per_gb_month_inr: POSTGRES_STORAGE_GB_MONTH_RATE,
          gst_rate: 0.18,
          compute_label: '₹12.00 / CU-hr (+18% GST: ₹14.16)',
          storage_label: '₹40.00 / GB-mo (+18% GST: ₹47.20)',
        },
        cost: {
          compute_cost_inr: computeCostInr,
          storage_cost_inr: storageCostInr,
          subtotal_inr: gstBreakdown.base,
          gst_inr: gstBreakdown.gst,
          total_incl_gst_inr: gstBreakdown.total,
        },
      },
      { headers: { 'Cache-Control': 'private, no-store' } }
    );
  } catch (error) {
    if (isProviderError(error)) {
      return NextResponse.json(
        { error: error.message, provider: error.provider, missing: error.missingEnv },
        { status: error.status }
      );
    }
    return NextResponse.json({ error: 'Could not fetch PostgreSQL usage statistics.' }, { status: 502 });
  }
}
