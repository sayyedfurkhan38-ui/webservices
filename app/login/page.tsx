'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Cloud, Github, Loader2, Mail } from 'lucide-react';
import { getBrowserSupabaseClient, isBrowserSupabaseAuthConfigured } from '@/lib/supabaseBrowser';
import { useSupabaseAuth } from '@/components/SupabaseAuthProvider';

type OAuthProviderId = 'google' | 'github' | 'linkedin_oidc';

function GoogleIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.2-.9 2.3-2 3l3.2 2.5c1.9-1.7 3-4.3 3-7.4 0-.7-.1-1.4-.2-2H12z" />
      <path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2.1 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6C4.7 19.8 8.1 22 12 22z" />
      <path fill="#4A90E2" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1C2.4 8.8 2 10.4 2 12s.4 3.2 1.1 4.6L6.4 14z" />
      <path fill="#FBBC05" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9C17 2.9 14.7 2 12 2 8.1 2 4.7 4.2 3.1 7.4L6.4 10c.8-2.3 3-4.1 5.6-4.1z" />
    </svg>
  );
}

function LinkedInIcon() {
  return (
    <svg className="h-4 w-4 fill-[#0A66C2]" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19 3A2 2 0 0 1 21 5V19A2 2 0 0 1 19 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3H19M18.5 18.5V13.2A3.26 3.26 0 0 0 15.24 9.94C14.39 9.94 13.4 10.46 12.92 11.24V10.13H10.13V18.5H12.92V13.57C12.92 12.8 13.54 12.17 14.31 12.17A1.4 1.4 0 0 1 15.71 13.57V18.5H18.5M6.88 8.56A1.68 1.68 0 0 0 8.56 6.88C8.56 5.95 7.81 5.19 6.88 5.19A1.69 1.69 0 0 0 5.19 6.88C5.19 7.81 5.95 8.56 6.88 8.56M8.27 18.5V10.13H5.5V18.5H8.27Z" />
    </svg>
  );
}

function LoginFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialSignUp = searchParams.get('signup') === 'true';
  const { user, refreshSession } = useSupabaseAuth();
  const configured = isBrowserSupabaseAuthConfigured();

  const [mode, setMode] = useState<'signin' | 'signup'>(initialSignUp ? 'signup' : 'signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState<OAuthProviderId | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    if (user) {
      router.replace('/console');
    }
  }, [user, router]);

  const handleOAuth = async (provider: OAuthProviderId) => {
    const client = getBrowserSupabaseClient();
    if (!client) {
      setMessage({ ok: false, text: 'Supabase Auth is not configured in this deployment.' });
      return;
    }
    setOauthBusy(provider);
    setMessage(null);
    try {
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent('/console')}`;
      const { error } = await client.auth.signInWithOAuth({
        provider,
        options: { redirectTo },
      });
      if (error) throw error;
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'OAuth sign-in failed.';
      const friendly = raw.toLowerCase().includes('provider')
        ? `${provider.replace('_oidc', '')} login is not enabled yet in Supabase Dashboard → Authentication → Providers.`
        : raw;
      setMessage({ ok: false, text: friendly });
      setOauthBusy(null);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const client = getBrowserSupabaseClient();
    if (!client) {
      setMessage({ ok: false, text: 'Supabase Auth is not configured in this deployment.' });
      return;
    }
    if (!email.trim() || !password) {
      setMessage({ ok: false, text: 'Enter your email address and password.' });
      return;
    }
    if (mode === 'signup' && password.length < 8) {
      setMessage({ ok: false, text: 'Password must be at least 8 characters.' });
      return;
    }

    setBusy(true);
    setMessage(null);

    try {
      if (mode === 'signup') {
        const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent('/console')}`;
        const { data, error } = await client.auth.signUp({
          email: email.trim().toLowerCase(),
          password,
          options: {
            emailRedirectTo: redirectTo,
            data: { full_name: fullName.trim() || email.trim().split('@')[0] },
          },
        });
        if (error) throw error;
        if (data.session?.access_token) {
          await fetch('/api/auth/session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ access_token: data.session.access_token }),
          });
          await refreshSession();
          router.replace('/console');
          return;
        }
        setMessage({
          ok: true,
          text: 'Account created! Check your email to verify your address, then sign in.',
        });
        setMode('signin');
      } else {
        const { data, error } = await client.auth.signInWithPassword({
          email: email.trim().toLowerCase(),
          password,
        });
        if (error) throw error;
        if (!data.session?.access_token) {
          throw new Error('Sign-in succeeded but no session token was returned.');
        }
        const syncRes = await fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: data.session.access_token }),
        });
        if (!syncRes.ok) {
          const payload = await syncRes.json().catch(() => ({})) as { error?: string };
          throw new Error(payload.error || 'Could not start console session.');
        }
        await refreshSession();
        router.replace('/console');
      }
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Authentication failed.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#07090f] px-4 py-10 text-slate-200">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500">
            <Cloud className="h-5 w-5 text-[#07090f]" />
          </span>
          <span className="text-lg font-semibold text-white">CrunchWebServices</span>
        </Link>

        {!configured ? (
          <div className="rounded-2xl border border-amber-400/25 bg-[#0a0d16] p-6 text-center shadow-2xl">
            <h1 className="text-lg font-semibold text-white">Supabase Auth Setup Required</h1>
            <p className="mt-2 text-sm text-slate-400">
              Set <code className="text-cyan-300">NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
              <code className="text-cyan-300">NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in your deployment environment variables to enable Email, Google, GitHub, and LinkedIn sign-in.
            </p>
            <Link
              href="/console"
              className="mt-5 inline-flex w-full items-center justify-center rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-3 text-sm font-semibold text-[#04121a] transition-all hover:brightness-110"
            >
              Open Management Console
            </Link>
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#0a0d16] p-6 shadow-2xl sm:p-7">
            <div className="text-center">
              <h1 className="text-xl font-bold text-white">
                {mode === 'signin' ? 'Sign in to CrunchWebServices' : 'Create your cloud account'}
              </h1>
              <p className="mt-1.5 text-xs text-slate-400">
                Use Google, GitHub, LinkedIn, or email &amp; password.
              </p>
            </div>

            <div className="mt-5 space-y-2.5">
              <button
                type="button"
                onClick={() => void handleOAuth('google')}
                disabled={busy || oauthBusy !== null}
                className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/[0.08] disabled:opacity-50"
              >
                {oauthBusy === 'google' ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleIcon />}
                Continue with Google
              </button>
              <button
                type="button"
                onClick={() => void handleOAuth('github')}
                disabled={busy || oauthBusy !== null}
                className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/[0.08] disabled:opacity-50"
              >
                {oauthBusy === 'github' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Github className="h-4 w-4" />}
                Continue with GitHub
              </button>
              <button
                type="button"
                onClick={() => void handleOAuth('linkedin_oidc')}
                disabled={busy || oauthBusy !== null}
                className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-white/15 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/[0.08] disabled:opacity-50"
              >
                {oauthBusy === 'linkedin_oidc' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LinkedInIcon />}
                Continue with LinkedIn
              </button>
            </div>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-white/10" />
              <span className="text-[11px] uppercase tracking-wider text-slate-500">or email</span>
              <div className="h-px flex-1 bg-white/10" />
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
              {mode === 'signup' && (
                <label className="block text-xs text-slate-300">
                  Full name
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    autoComplete="name"
                    className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/60"
                  />
                </label>
              )}
              <label className="block text-xs text-slate-300">
                Email address
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  autoComplete="email"
                  className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/60"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Password
                <input
                  type="password"
                  required
                  minLength={mode === 'signup' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'Minimum 8 characters' : 'Your password'}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  className="mt-1 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white outline-none focus:border-cyan-400/60"
                />
              </label>

              {message && (
                <div
                  role="alert"
                  className={`rounded-lg border px-3 py-2.5 text-xs ${
                    message.ok
                      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                      : 'border-rose-400/30 bg-rose-400/10 text-rose-200'
                  }`}
                >
                  {message.text}
                </div>
              )}

              <button
                type="submit"
                disabled={busy || oauthBusy !== null}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-4 py-2.5 text-sm font-semibold text-[#04121a] transition-all hover:brightness-110 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                {mode === 'signin' ? 'Sign in with Email' : 'Create Account'}
              </button>
            </form>

            <p className="mt-5 text-center text-xs text-slate-400">
              {mode === 'signin' ? "Don't have an account? " : 'Already have an account? '}
              <button
                type="button"
                onClick={() => {
                  setMode(mode === 'signin' ? 'signup' : 'signin');
                  setMessage(null);
                }}
                className="font-semibold text-cyan-300 hover:text-cyan-200"
              >
                {mode === 'signin' ? 'Sign up' : 'Sign in'}
              </button>
            </p>
          </div>
        )}
      </div>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#07090f]" />}>
      <LoginFormInner />
    </Suspense>
  );
}
