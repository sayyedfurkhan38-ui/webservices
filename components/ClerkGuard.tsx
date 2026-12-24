'use client';

import { createContext, useContext, type ReactNode } from 'react';
import { UserButton } from '@clerk/nextjs';

const ClerkEnabledContext = createContext(false);

export function ClerkStatusProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  return <ClerkEnabledContext.Provider value={enabled}>{children}</ClerkEnabledContext.Provider>;
}

export function useClerkEnabled(): boolean {
  return useContext(ClerkEnabledContext);
}

export function SafeUserButton() {
  const enabled = useClerkEnabled();
  if (!enabled) {
    return (
      <span
        className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-cyan-400/30 bg-cyan-400/10 text-[11px] font-semibold text-cyan-200"
        title="Local Workspace Session"
      >
        CW
      </span>
    );
  }
  return <UserButton />;
}
