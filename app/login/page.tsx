import Link from 'next/link';
import { Cloud } from 'lucide-react';
import { SignIn, SignUp } from '@clerk/nextjs';

type LoginPageProps = {
  searchParams: Promise<{ signup?: string }>;
};

const appearance = {
  elements: {
    card: 'bg-[#0a0d16] border border-white/10 shadow-2xl',
    headerTitle: 'text-white',
    headerSubtitle: 'text-slate-400',
    formFieldLabel: 'text-slate-300',
    formFieldInput: 'bg-white/5 border-white/10 text-white',
    footerActionText: 'text-slate-400',
    footerActionLink: 'text-cyan-300',
    socialButtonsBlockButton: 'border-white/10 text-white',
    dividerLine: 'bg-white/10',
    dividerText: 'text-slate-500',
  },
};

export const dynamic = 'force-dynamic';

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const isSignUp = (await searchParams).signup === 'true';
  const clerkEnabled = Boolean(
    process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY
  );

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#07090f] px-4 py-10">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-6 flex items-center justify-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500">
            <Cloud className="h-5 w-5 text-[#07090f]" />
          </span>
          <span className="text-lg font-semibold text-white">CrunchWebServices</span>
        </Link>
        {clerkEnabled ? (
          <div className="flex justify-center">
            {isSignUp ? (
              <SignUp
                routing="hash"
                signInUrl="/login"
                fallbackRedirectUrl="/console"
                appearance={appearance}
              />
            ) : (
              <SignIn
                routing="hash"
                signUpUrl="/login?signup=true"
                fallbackRedirectUrl="/console"
                appearance={appearance}
              />
            )}
          </div>
        ) : (
          <div className="rounded-2xl border border-white/10 bg-[#0a0d16] p-6 text-center shadow-2xl">
            <h1 className="text-lg font-semibold text-white">Workspace Mode Active</h1>
            <p className="mt-2 text-sm text-slate-400">
              Authentication is optional right now. You can enter the CrunchWebServices Management Console directly without signing in.
            </p>
            <Link
              href="/console"
              className="mt-5 inline-flex w-full items-center justify-center rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-3 text-sm font-semibold text-[#04121a] transition-all hover:brightness-110"
            >
              Open Management Console
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
