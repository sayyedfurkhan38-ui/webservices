'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { UserButton } from '@clerk/nextjs';
import { LogOut, ShieldCheck, User } from 'lucide-react';
import { useSupabaseAuth } from '@/components/SupabaseAuthProvider';

const ClerkEnabledContext = createContext(false);

export function ClerkStatusProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <ClerkEnabledContext.Provider value={enabled}>{children}</ClerkEnabledContext.Provider>;
}

export function useClerkEnabled(): boolean {
  return useContext(ClerkEnabledContext);
}

export function SafeUserButton() {
  const router = useRouter();
  const clerkEnabled = useClerkEnabled();
  const { user, signOut } = useSupabaseAuth();
  const [open, setOpen] = useState(false);

  if (user) {
    const initials = (user.full_name || user.email || 'CW')
      .split(/\s+/)
      .map((part) => part[0])
      .filter(Boolean)
      .slice(0, 2)
      .join('')
      .toUpperCase();

    return (
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-8 w-8 items-center justify-center overflow-hidden rounded-full border border-cyan-400/40 bg-cyan-400/15 text-[11px] font-semibold text-cyan-200 hover:brightness-110"
          title={`${user.full_name} (${user.email})`}
          aria-label="Account menu"
        >
          {user.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.avatar_url} alt={user.full_name} className="h-full w-full object-cover" />
          ) : (
            initials
          )}
        </button>
        {open && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div className="absolute bottom-10 right-0 z-50 w-60 rounded-xl border border-white/10 bg-[#0b101a] p-3 shadow-2xl">
              <div className="border-b border-white/10 pb-2.5">
                <p className="truncate text-xs font-semibold text-white">{user.full_name}</p>
                <p className="truncate text-[11px] text-slate-400">{user.email}</p>
                <span className="mt-1 inline-flex items-center rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-medium capitalize text-cyan-200">
                  Signed in via {user.provider.replace('_oidc', '')}
                </span>
              </div>
              <div className="mt-2 space-y-1">
                <Link
                  href="/console/settings"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-white/5 hover:text-white"
                >
                  <User className="h-3.5 w-3.5" /> Account &amp; IAM
                </Link>
                <Link
                  href="/admin"
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-slate-300 hover:bg-white/5 hover:text-white"
                >
                  <ShieldCheck className="h-3.5 w-3.5" /> Admin Dashboard
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    void signOut().then(() => router.push('/login'));
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-rose-300 hover:bg-rose-500/10"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    );
  }

  if (clerkEnabled) {
    return <UserButton />;
  }

  return (
    <Link
      href="/login"
      className="inline-flex h-7 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 text-[11px] font-semibold text-cyan-200 hover:bg-cyan-400/20"
      title="Sign in"
    >
      Sign in
    </Link>
  );
}
