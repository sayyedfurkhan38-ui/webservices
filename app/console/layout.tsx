import type { ReactNode } from 'react';
import ConsoleSidebar from '@/components/ConsoleSidebar';

export const dynamic = 'force-dynamic';

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-[#07090f]">
      <ConsoleSidebar />
      <div className="lg:pl-64">{children}</div>
    </div>
  );
}
