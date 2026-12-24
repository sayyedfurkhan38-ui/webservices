import { NextResponse } from 'next/server';
import { requireAuthenticatedUser, withConsoleApi } from '@/lib/apiWallet';
import { listAuditLogsResilient } from '@/lib/consoleDb';

export const dynamic = 'force-dynamic';

export const GET = withConsoleApi(async (req: Request) => {
  const authGate = await requireAuthenticatedUser(req);
  if ('response' in authGate) return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  const events = await listAuditLogsResilient(authGate.supabase, authGate.userId, 200);
  return NextResponse.json({ events }, { headers: { 'Cache-Control': 'private, no-store' } });
});
