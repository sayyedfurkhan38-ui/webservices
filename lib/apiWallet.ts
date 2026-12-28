import { auth, currentUser } from '@clerk/nextjs/server';
import { createHash } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import {
  ensureProfileAndWallet,
  findApiKeyByHashResilient,
  getResilientSupabaseClient,
  isClerkConfigured,
} from '@/lib/consoleDb';

export function getServiceRoleClient(): SupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !serviceKey) return null;
  return getResilientSupabaseClient();
}

export type AuthFailure = { response: { error: string; status: number } };
export type AuthenticatedClient = {
  supabase: SupabaseClient | null;
  userId: string;
  email: string;
  fullName: string;
};

async function resolveClerkIdentity(userId: string): Promise<{ email: string; fullName: string }> {
  try {
    const user = await currentUser();
    if (user && user.id === userId) {
      const email = user.emailAddresses.find((a) => a.id === user.primaryEmailAddressId)?.emailAddress || '';
      const fullName = user.fullName || [user.firstName, user.lastName].filter(Boolean).join(' ') || 'CrunchWebServices Admin';
      return { email, fullName };
    }
  } catch {
    // Non-fatal: continue with verified userId
  }
  return { email: '', fullName: 'CrunchWebServices Admin' };
}

export async function requireInteractiveUser(): Promise<AuthFailure | AuthenticatedClient> {
  const supabase = getServiceRoleClient();

  if (!isClerkConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      return { response: { error: 'Authentication service is not configured for this deployment.', status: 503 } };
    }
    const userId = 'cws_workspace';
    await ensureProfileAndWallet(supabase, userId, 'workspace@crunchwebservices.local', 'CrunchWebServices Workspace');
    return { supabase, userId, email: 'workspace@crunchwebservices.local', fullName: 'CrunchWebServices Workspace' };
  }

  try {
    const { userId } = await auth();
    if (!userId) return { response: { error: 'Signed-in console session required.', status: 401 } };
    const { email, fullName } = await resolveClerkIdentity(userId);
    await ensureProfileAndWallet(supabase, userId, email, fullName);
    return { supabase, userId, email, fullName };
  } catch (error) {
    console.warn('Console session check warning:', error);
    return { response: { error: 'Signed-in console session required.', status: 401 } };
  }
}

export async function requireAuthenticatedUser(req?: Request, requiredScope?: string): Promise<AuthFailure | AuthenticatedClient> {
  const supabase = getServiceRoleClient();

  // Check API key first if explicitly supplied
  const authorization = req?.headers.get('authorization') || '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : '';
  if (/^cws_live_[A-Za-z0-9_-]{32,}$/.test(token)) {
    const keyHash = createHash('sha256').update(token).digest('hex');
    const key = await findApiKeyByHashResilient(supabase, keyHash);
    if (!key) return { response: { error: 'Invalid or revoked API key.', status: 401 } };
    if (requiredScope && !key.scopes?.includes('*') && !key.scopes?.includes(requiredScope)) {
      return { response: { error: `API key is missing the required ${requiredScope} scope.`, status: 403 } };
    }
    return { supabase, userId: key.user_id, email: '', fullName: 'API Client' };
  }

  if (!isClerkConfigured()) {
    if (process.env.NODE_ENV === 'production') {
      return { response: { error: 'Authentication service is not configured for this deployment.', status: 503 } };
    }
    const userId = 'cws_workspace';
    await ensureProfileAndWallet(supabase, userId, 'workspace@crunchwebservices.local', 'CrunchWebServices Workspace');
    return { supabase, userId, email: 'workspace@crunchwebservices.local', fullName: 'CrunchWebServices Workspace' };
  }

  try {
    const { userId } = await auth();
    if (!userId) return { response: { error: 'Authentication required', status: 401 } };
    const { email, fullName } = await resolveClerkIdentity(userId);
    await ensureProfileAndWallet(supabase, userId, email, fullName);
    return { supabase, userId, email, fullName };
  } catch (error) {
    console.warn('API authentication warning:', error);
    return { response: { error: 'Authentication required', status: 401 } };
  }
}

export async function requirePositiveWallet(
  req: Request,
  requiredScope?: string,
  options?: { allowZero?: boolean }
): Promise<AuthFailure | (AuthenticatedClient & { wallet: { balance: number; auto_paused: boolean } })> {
  const authGate = await requireAuthenticatedUser(req, requiredScope);
  if ('response' in authGate) return authGate;

  const { wallet } = await ensureProfileAndWallet(
    authGate.supabase,
    authGate.userId,
    authGate.email,
    authGate.fullName
  );

  if (!options?.allowZero && (wallet.auto_paused || Number(wallet.balance) <= 0)) {
    return { response: { error: 'Wallet balance must be greater than ₹0. Add funds via Razorpay in Wallet & Billing.', status: 402 } };
  }

  return { ...authGate, wallet: { balance: Number(wallet.balance), auto_paused: Boolean(wallet.auto_paused) } };
}

export function withConsoleApi<T extends unknown[]>(handler: (...args: T) => Promise<Response>) {
  return async (...args: T): Promise<Response> => {
    try {
      return await handler(...args);
    } catch (error) {
      console.error('Console API error:', error);
      return NextResponse.json({ error: 'Request could not be completed. Please retry.' }, { status: 500 });
    }
  };
}
