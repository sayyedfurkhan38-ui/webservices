import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/apiWallet';
import { ensureProfileAndWallet } from '@/lib/consoleDb';
import {
  buildClearSessionCookieHeader,
  buildSessionCookieHeader,
  getSupabaseSessionUser,
  isSameOriginRequest,
  isSupabaseAuthConfigured,
  verifySupabaseAccessToken,
} from '@/lib/supabaseAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  const user = await getSupabaseSessionUser(request);
  if (!user) {
    return NextResponse.json({
      authenticated: false,
      supabase_auth_configured: isSupabaseAuthConfigured(),
      user: null,
    }, { headers });
  }
  return NextResponse.json({
    authenticated: true,
    supabase_auth_configured: isSupabaseAuthConfigured(),
    user: {
      id: user.userId,
      email: user.email,
      full_name: user.fullName,
      provider: user.provider,
      email_verified: user.emailVerified,
      avatar_url: user.avatarUrl,
      last_sign_in_at: user.lastSignInAt,
    },
  }, { headers });
}

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin session sync is not permitted.' }, { status: 403, headers });
  }
  if (!isSupabaseAuthConfigured()) {
    return NextResponse.json({ error: 'Supabase Auth is not configured for this deployment.' }, { status: 503, headers });
  }

  let body: { access_token?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400, headers });
  }

  const accessToken = typeof body.access_token === 'string' ? body.access_token.trim() : '';
  const verified = await verifySupabaseAccessToken(accessToken);
  if (!verified) {
    return NextResponse.json({ error: 'Invalid or expired Supabase session token.' }, { status: 401, headers });
  }

  const supabase = getServiceRoleClient();
  if (supabase) {
    try {
      const { error: rpcError } = await supabase.rpc('sync_auth_profile', {
        p_user_id: verified.userId,
        p_full_name: verified.fullName,
        p_email: verified.email,
        p_auth_provider: verified.provider,
        p_avatar_url: verified.avatarUrl,
        p_last_sign_in_at: verified.lastSignInAt || new Date().toISOString(),
      });
      if (rpcError) {
        // Fallback if migration 20261229100000 hasn't been applied yet
        await ensureProfileAndWallet(supabase, verified.userId, verified.email, verified.fullName);
      }
    } catch {
      await ensureProfileAndWallet(supabase, verified.userId, verified.email, verified.fullName);
    }
  }

  const response = NextResponse.json({
    ok: true,
    user: {
      id: verified.userId,
      email: verified.email,
      full_name: verified.fullName,
      provider: verified.provider,
      email_verified: verified.emailVerified,
      avatar_url: verified.avatarUrl,
      last_sign_in_at: verified.lastSignInAt,
    },
  }, { headers });
  response.headers.append('Set-Cookie', buildSessionCookieHeader(accessToken, request));
  return response;
}

export async function DELETE(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin sign-out is not permitted.' }, { status: 403, headers });
  }
  const response = NextResponse.json({ ok: true }, { headers });
  response.headers.append('Set-Cookie', buildClearSessionCookieHeader(request));
  return response;
}
