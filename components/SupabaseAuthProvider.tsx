'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getBrowserSupabaseClient, isBrowserSupabaseAuthConfigured } from '@/lib/supabaseBrowser';

export interface CwsAuthUser {
  id: string;
  email: string;
  full_name: string;
  provider: string;
  email_verified: boolean;
  avatar_url: string;
  last_sign_in_at: string | null;
}

interface SupabaseAuthContextValue {
  user: CwsAuthUser | null;
  loading: boolean;
  configured: boolean;
  refreshSession: () => Promise<void>;
  signOut: () => Promise<void>;
}

const SupabaseAuthContext = createContext<SupabaseAuthContextValue>({
  user: null,
  loading: false,
  configured: false,
  refreshSession: async () => {},
  signOut: async () => {},
});

export function useSupabaseAuth() {
  return useContext(SupabaseAuthContext);
}

export function SupabaseAuthProvider({ children }: { children: ReactNode }) {
  const configured = isBrowserSupabaseAuthConfigured();
  const [user, setUser] = useState<CwsAuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(configured);

  const syncToken = useCallback(async (accessToken: string | null | undefined) => {
    if (!accessToken) return null;
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access_token: accessToken }),
      });
      if (!res.ok) return null;
      const data = await res.json().catch(() => null) as { user?: CwsAuthUser } | null;
      return data?.user || null;
    } catch {
      return null;
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json().catch(() => null) as { authenticated?: boolean; user?: CwsAuthUser | null } | null;
        setUser(data?.authenticated ? (data.user || null) : null);
      }
    } catch {
      // Ignore network hiccup
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    const client = getBrowserSupabaseClient();
    if (!client) {
      setLoading(false);
      return;
    }

    let active = true;

    void (async () => {
      try {
        const { data } = await client.auth.getSession();
        if (data.session?.access_token) {
          const synced = await syncToken(data.session.access_token);
          if (active) setUser(synced);
        } else {
          await refreshSession();
        }
      } finally {
        if (active) setLoading(false);
      }
    })();

    const { data: subscription } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        setUser(null);
        void fetch('/api/auth/session', { method: 'DELETE' });
        return;
      }
      if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.access_token) {
        void syncToken(session.access_token).then((synced) => {
          if (active && synced) setUser(synced);
        });
      }
    });

    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, [configured, refreshSession, syncToken]);

  const signOut = useCallback(async () => {
    const client = getBrowserSupabaseClient();
    if (client) {
      await client.auth.signOut().catch(() => {});
    }
    await fetch('/api/auth/session', { method: 'DELETE' }).catch(() => {});
    setUser(null);
  }, []);

  return (
    <SupabaseAuthContext.Provider value={{ user, loading, configured, refreshSession, signOut }}>
      {children}
    </SupabaseAuthContext.Provider>
  );
}
