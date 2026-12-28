import { NextResponse } from 'next/server';
import { buildServiceActivationAudit, summarizeServiceActivationAudit } from '@/lib/service-activation-audit';

/**
 * Audits every advertised service against known provider route coverage.
 * Does not provision resources, spend provider credits, or mark entries live
 * without actual E2E evidence.
 */
export async function GET() {
  const services = buildServiceActivationAudit();
  return NextResponse.json({
    success: true,
    auditType: 'catalog-and-code-coverage',
    checkedAt: new Date().toISOString(),
    summary: summarizeServiceActivationAudit(services),
    services,
  }, { headers: { 'Cache-Control': 'no-store' } });
}
