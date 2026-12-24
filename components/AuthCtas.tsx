'use client';

import Link from 'next/link';
import { Show, SignInButton, SignUpButton, UserButton } from '@clerk/nextjs';
import { ArrowRight, LayoutDashboard } from 'lucide-react';
import { useClerkEnabled } from '@/components/ClerkGuard';

type AuthCtasProps = {
  variant: 'header' | 'hero' | 'footer';
};

const STYLES = {
  header: {
    container: 'flex items-center gap-2',
    primary: 'rounded-lg bg-gradient-to-r from-cyan-400 to-cyan-300 px-4 py-2 text-sm font-semibold text-[#04121a] shadow-lg shadow-cyan-500/20 hover:brightness-110',
    secondary: 'rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 hover:border-cyan-400/40 hover:text-white',
  },
  hero: {
    container: 'flex flex-wrap items-center gap-4',
    primary: 'group inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-6 py-3 text-[15px] font-semibold text-[#04121a] shadow-xl shadow-cyan-500/25 transition-all hover:shadow-cyan-400/40 hover:brightness-110',
    secondary: 'inline-flex items-center gap-2 rounded-lg border border-white/15 px-6 py-3 text-[15px] font-semibold text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-white',
  },
  footer: {
    container: 'mt-8 flex justify-center gap-3',
    primary: 'inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-7 py-3.5 text-[15px] font-semibold text-[#04121a] shadow-xl shadow-cyan-500/25 hover:brightness-110',
    secondary: 'inline-flex items-center gap-2 rounded-lg border border-white/15 px-6 py-3 text-[15px] font-semibold text-slate-200 hover:border-cyan-400/40 hover:text-white',
  },
} as const;

function ClerkAuthCtas({ variant }: AuthCtasProps) {
  const styles = STYLES[variant];

  return (
    <div className={styles.container}>
      <Show when="signed-in">
        <Link href="/console" className={styles.primary}>
          {variant === 'header' && <LayoutDashboard className="h-4 w-4" />}
          Console
          {variant !== 'header' && <ArrowRight className="h-4 w-4" />}
        </Link>
        <UserButton />
      </Show>
      <Show when="signed-out">
        <>
          <SignInButton mode="modal">
            <button type="button" className={styles.secondary}>Login</button>
          </SignInButton>
          <SignUpButton mode="modal">
            <button type="button" className={styles.primary}>
              Sign Up
              {variant === 'hero' && <ArrowRight className="h-4 w-4" />}
            </button>
          </SignUpButton>
        </>
      </Show>
    </div>
  );
}

export default function AuthCtas({ variant }: AuthCtasProps) {
  const clerkEnabled = useClerkEnabled();
  if (clerkEnabled) return <ClerkAuthCtas variant={variant} />;

  const styles = STYLES[variant];
  return (
    <div className={styles.container}>
      <Link href="/services" className={styles.secondary}>
        Services
      </Link>
      <Link href="/console" className={styles.primary}>
        {variant === 'header' && <LayoutDashboard className="h-4 w-4" />}
        Open Console
        {variant !== 'header' && <ArrowRight className="h-4 w-4" />}
      </Link>
    </div>
  );
}
