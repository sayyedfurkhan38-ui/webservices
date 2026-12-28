import { NextResponse } from 'next/server';
import { SERVICE_CATEGORIES } from '@/lib/services';
import { getCatalogReadinessSummary, getServiceReadiness } from '@/lib/service-readiness';

/**
 * Public catalog readiness endpoint. This reports code-level adapter coverage,
 * not provider health or a promise that resources can be created right now.
 */
export async function GET() {
  const summary = getCatalogReadinessSummary();
  const services = SERVICE_CATEGORIES.flatMap(category =>
    category.items.map(item => ({
      category: category.id,
      name: item.name,
      price: item.price,
      ...getServiceReadiness(category.id, item.name),
    })),
  );

  return NextResponse.json({
    success: true,
    checkedAt: new Date().toISOString(),
    summary,
    services,
  }, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
