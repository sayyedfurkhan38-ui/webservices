import { NextResponse } from 'next/server';
import { requireInteractiveUser } from '@/lib/apiWallet';
import {
  ensureProfileAndWallet,
  listAuditLogsResilient,
  listResourcesResilient,
  listTransactionsResilient,
} from '@/lib/consoleDb';

export const dynamic = 'force-dynamic';

export async function GET() {
  const headers = { 'Cache-Control': 'private, no-store' };
  const authGate = await requireInteractiveUser();
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status, headers });
  }

  const { supabase, userId, email, fullName } = authGate;

  const [{ profile, wallet, usingFallback }, resources, transactions, auditLogs] = await Promise.all([
    ensureProfileAndWallet(supabase, userId, email, fullName),
    listResourcesResilient(supabase, userId),
    listTransactionsResilient(supabase, userId, 40),
    listAuditLogsResilient(supabase, userId, 40),
  ]);

  return NextResponse.json({
    profile: { ...profile, wallet_balance: Number(profile.wallet_balance) },
    wallet: {
      ...wallet,
      balance: Number(wallet.balance),
      low_balance_threshold: Number(wallet.low_balance_threshold),
    },
    wallet_balance: Number(wallet.balance),
    resources,
    transactions,
    audit_logs: auditLogs,
    fallback: usingFallback,
  }, { headers });
}
