import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { ClerkProvider } from '@clerk/nextjs';
import { ClerkStatusProvider } from '@/components/ClerkGuard';
import { SupabaseAuthProvider } from '@/components/SupabaseAuthProvider';
import SiteFooter from '@/components/SiteFooter';
import SupportChatWidget from '@/components/SupportChatWidget';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'CrunchWebServices — Enterprise Cloud by CrunchWebServices',
  description:
    'Provider-backed compute and GPU instances, object storage, CDN pull zones, AI inference, wallet billing, and scoped API keys.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const clerkEnabled = Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
  );

  const appTree = (
    <html lang="en" className="dark">
      <body className={inter.className}>
        <ClerkStatusProvider enabled={clerkEnabled}>
          <SupabaseAuthProvider>
            {children}
            <SiteFooter />
            <SupportChatWidget />
          </SupabaseAuthProvider>
        </ClerkStatusProvider>
      </body>
    </html>
  );

  return clerkEnabled ? <ClerkProvider>{appTree}</ClerkProvider> : appTree;
}
