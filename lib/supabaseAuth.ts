import { cookies } from 'next/headers';
import { createClient } from '@supabase/supabase-js';

export const SUPABASE_ACCESS_COOKIE = 'cws_sb_access_token';

export interface SupabaseVerifiedUser {
  userId: string;
  email: string;
  fullName: string;
  provider: string;
  emailVerified: boolean;
  avatarUrl: string;
  lastSignInAt: string | null;
}

export function isSupabaseAuthConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  return Boolean(url && anonKey && !anonKey.includes('placeholder'));
}

function getSupabasePublicClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey || anonKey.includes('placeholder')) return null;
  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export async function verifySupabaseAccessToken(token: string | null | undefined): Promise<SupabaseVerifiedUser | null> {
  if (!token || typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (trimmed.length < 20 || trimmed.startsWith('cws_live_')) return null;

  const client = getSupabasePublicClient();
  if (!client) return null;

  try {
    const { data, error } = await client.auth.getUser(trimmed);
    if (error || !data?.user?.id) return null;
    const user = data.user;
    const meta = (user.user_metadata || {}) as Record<string, unknown>;
    const appMeta = (user.app_metadata || {}) as Record<string, unknown>;
    const fullName =
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      [meta.given_name, meta.family_name].filter((v): v is string => typeof v === 'string' && Boolean(v.trim())).join(' ') ||
      (typeof user.email === 'string' ? user.email.split('@')[0] : '') ||
      'CrunchWebServices Customer';

    const provider =
      (typeof appMeta.provider === 'string' && appMeta.provider.trim()) ||
      (Array.isArray(appMeta.providers) && typeof appMeta.providers[0] === 'string' ? appMeta.providers[0] : '') ||
      'email';

    const avatarUrl =
      (typeof meta.avatar_url === 'string' && meta.avatar_url.trim()) ||
      (typeof meta.picture === 'string' && meta.picture.trim()) ||
      '';

    return {
      userId: user.id,
      email: (user.email || '').toLowerCase(),
      fullName,
      provider: provider.toLowerCase(),
      emailVerified: Boolean(user.email_confirmed_at),
      avatarUrl,
      lastSignInAt: user.last_sign_in_at || new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function getSupabaseSessionUser(req?: Request): Promise<SupabaseVerifiedUser | null> {
  if (!isSupabaseAuthConfigured()) return null;

  const headerAuth = req?.headers.get('authorization') || '';
  if (headerAuth.startsWith('Bearer ')) {
    const bearer = headerAuth.slice(7).trim();
    if (!bearer.startsWith('cws_live_')) {
      const fromBearer = await verifySupabaseAccessToken(bearer);
      if (fromBearer) return fromBearer;
    }
  }

  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SUPABASE_ACCESS_COOKIE)?.value;
    if (token) {
      return await verifySupabaseAccessToken(token);
    }
  } catch {
    // Request context may not expose cookies
  }

  return null;
}

export function isSameOriginRequest(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) {
    // Allow requests without Origin header (same-origin curl/server checks) only if Sec-Fetch-Site is not cross-site
    return request.headers.get('sec-fetch-site') !== 'cross-site';
  }
  const forwardedHost = request.headers.get('x-forwarded-host');
  const host = (forwardedHost || request.headers.get('host') || '').split(',')[0].trim();
  if (!host) return false;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

export function isSecureRequest(request: Request): boolean {
  const proto = (request.headers.get('x-forwarded-proto') || '').split(',')[0].trim();
  if (proto) return proto === 'https';
  return request.url.startsWith('https://');
}

export function buildSessionCookieHeader(token: string, request: Request, maxAgeSec = 60 * 60 * 24 * 7): string {
  const base = `${SUPABASE_ACCESS_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Max-Age=${maxAgeSec}`;
  if (isSecureRequest(request)) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}

export function buildClearSessionCookieHeader(request: Request): string {
  const base = `${SUPABASE_ACCESS_COOKIE}=; Path=/; HttpOnly; Max-Age=0`;
  if (isSecureRequest(request)) {
    return `${base}; Secure; SameSite=None; Partitioned`;
  }
  return `${base}; SameSite=Lax`;
}
