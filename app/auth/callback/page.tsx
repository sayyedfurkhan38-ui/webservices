'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Cloud, Loader2 } from 'lucide-react';
import { getBrowserSupabaseClient } from '@/lib/supabaseBrowser';

export default function AuthCallbackPage() {
  const router = useRouter();
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const completeAuth = async () => {
      const client = getBrowserSupabaseClient();
      if (!client) {
        if (active) setError('Supabase Auth is not configured in this deployment.');
        return;
      }

      try {
        const url = new URL(window.location.href);
        const providerError = url.searchParams.get('error_description') || url.searchParams.get('error');
        if (providerError) {
          throw new Error(providerError);
        }

        const code = url.searchParams.get('code');
        let accessToken: string | undefined;

        if (code) {
          const { data, error: exchangeError } = await client.auth.exchangeCodeForSession(code);
          if (exchangeError) throw exchangeError;
          accessToken = data.session?.access_token;
        } else {
          const { data } = await client.auth.getSession();
          accessToken = data.session?.access_token;
        }

        if (!accessToken) {
          throw new Error('Sign-in session was not returned. Please try again.');
        }

        const syncRes = await fetch('/api/auth/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ access_token: accessToken }),
        });
        if (!syncRes.ok) {
          const payload = await syncRes.json().catch(() => ({})) as { error?: string };
          throw new Error(payload.error || 'Could not activate your console session.');
        }

        const nextPath = url.searchParams.get('next');
        const safeNext = nextPath && nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/console';
        router.replace(safeNext);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Sign-in callback failed.');
        }
      }
    };

    void completeAuth();
    return () => { active = false; };
  }, [router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#07090f] px-4 text-slate-200">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0a0d16] p-8 text-center">
        <div className="mx-auto mb-4 flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500">
          <Cloud className="h-5 w-5 text-[#07090f]" />
        </div>
        {error ? (
          <>
            <h1 className="text-lg font-semibold text-white">Sign-in could not complete</h1>
            <p className="mt-2 text-sm text-rose-300">{error}</p>
            <Link
              href="/login"
              className="mt-5 inline-flex items-center justify-center rounded-lg bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-[#04121a] hover:brightness-110"
            >
              Back to Sign In
            </Link>
          </>
        ) : (
          <>
            <div className="flex items-center justify-center gap-2 text-white">
              <Loader2 className="h-4 w-4 animate-spin text-cyan-300" />
              <span className="text-base font-semibold">Completing sign-in…</span>
            </div>
            <p className="mt-2 text-xs text-slate-400">Syncing your CrunchWebServices account and wallet session.</p>
          </>
        )}
      </div>
    </main>
  );
}
