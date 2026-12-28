import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { evaluateProviderRegistry } from '@/lib/providers/registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireAuthenticatedUser(req, 'resources:read');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }

  const providers = evaluateProviderRegistry();
  const configuredCount = providers.filter((p) => p.configured).length;
  return NextResponse.json({
    total: providers.length,
    configured_count: configuredCount,
    providers,
    checked_at: new Date().toISOString(),
  }, { headers });
}
