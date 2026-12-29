'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Activity, BarChart3, ClipboardCheck, Code, Cpu, Database, Globe, HardDrive, Cloud,
  LifeBuoy, Mail, Network, RefreshCw, Route, Search, ShieldCheck, Sparkles,
  Store, Users, Wallet, Workflow, Zap, ArrowRight,
} from 'lucide-react';
import { useUser } from '@clerk/nextjs';
import { useClerkEnabled } from '@/components/ClerkGuard';
import { useSupabaseAuth } from '@/components/SupabaseAuthProvider';
import { useConsoleData } from '@/hooks/useConsoleData';
import { SERVICE_CATEGORIES, getServiceConsoleHref } from '@/lib/services';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Activity, BarChart3, ClipboardCheck, Code, Cpu, Database, Globe, HardDrive,
  LifeBuoy, Mail, Network, RefreshCw, Route, ShieldCheck, Sparkles, Store, Cloud,
  Users, Wallet, Workflow, Zap,
};

const WORKSPACE_LINKS: Record<string, { href: string; label: string }> = {
  compute: { href: '/console/compute', label: 'Open compute launcher' },
  storage: { href: '/console/storage', label: 'Open storage manager' },
  database: { href: '/console/database', label: 'Open managed SQL & cache' },
  networking: { href: '/console/cdn', label: 'Open CDN manager' },
  'ai-ml': { href: '/console/ai', label: 'Open AI playground' },
  'serverless-functions': { href: '/console/platform', label: 'Open function runtime' },
  monitoring: { href: '/console/platform', label: 'Open uptime monitoring' },
  devops: { href: '/console/compute', label: 'Open compute launcher' },
  messaging: { href: '/console/messaging', label: 'Open messaging' },
  billing: { href: '/console/billing', label: 'Open wallet & billing' },
  security: { href: '/console/platform', label: 'Open IAM & secrets vault' },
};

function ClerkProfileCard() {
  const { user } = useUser();
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Signed-in profile</p>
      <p className="mt-2 truncate text-sm font-semibold text-white">{user?.fullName || 'Enterprise User'}</p>
      <p className="mt-1 truncate text-xs text-slate-500">{user?.primaryEmailAddress?.emailAddress || 'Loading profile…'}</p>
    </div>
  );
}

export default function ConsoleModulePage() {
  const params = useParams<{ category: string }>();
  const category = SERVICE_CATEGORIES.find((item) => item.id === params.category);
  const { wallet, resources, loading } = useConsoleData(10000);
  const clerkEnabled = useClerkEnabled();
  const { user: sbUser } = useSupabaseAuth();
  const [query, setQuery] = useState('');
  const [selectedService, setSelectedService] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text || !category) return category?.items ?? [];
    return category.items.filter((item) =>
      item.name.toLowerCase().includes(text) || item.desc.toLowerCase().includes(text)
    );
  }, [category, query]);

  if (!category) {
    return (
      <div className="p-8">
        <h1 className="text-xl font-semibold text-white">Module not found</h1>
        <Link href="/console" className="mt-3 inline-block text-sm text-cyan-300 hover:text-cyan-200">Back to console</Link>
      </div>
    );
  }

  const Icon = ICONS[category.icon] || Cpu;
  const selected = category.items.find((item) => item.name === selectedService);
  const workspaceLink = WORKSPACE_LINKS[category.id];

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-7 flex flex-wrap items-start justify-between gap-5">
        <div className="flex items-start gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
            <Icon className="h-5 w-5 text-cyan-300" />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Cloud service module</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">{category.name}</h1>
            <p className="mt-1 max-w-2xl text-sm text-slate-400">{category.blurb}</p>
          </div>
        </div>
        {workspaceLink && (
          <Link href={workspaceLink.href} className="inline-flex items-center gap-2 rounded-lg bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-cyan-200">
            {workspaceLink.label} <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </header>

      <section className="mb-7 grid gap-4 md:grid-cols-3">
        {sbUser ? (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Signed-in profile</p>
            <p className="mt-2 truncate text-sm font-semibold text-white">{sbUser.full_name}</p>
            <p className="mt-1 truncate text-xs text-slate-500">{sbUser.email} · {sbUser.provider.replace('_oidc', '')}</p>
          </div>
        ) : clerkEnabled ? (
          <ClerkProfileCard />
        ) : (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Workspace profile</p>
            <p className="mt-2 truncate text-sm font-semibold text-white">CrunchWebServices Workspace</p>
            <p className="mt-1 truncate text-xs text-slate-500">Sign in to view your account details</p>
          </div>
        )}
        <Link href="/console/billing" className="rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-cyan-400/30">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Your prepaid wallet</p>
          <p className="mt-2 flex items-center gap-2 text-xl font-bold text-emerald-300">
            <Wallet className="h-5 w-5" /> {loading ? 'Loading…' : `₹${(wallet?.balance ?? 0).toFixed(2)}`}
          </p>
          <p className="mt-1 text-xs text-slate-500">Account-scoped balance · add funds and view usage</p>
        </Link>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Account resources</p>
          <p className="mt-2 text-xl font-bold text-white">{loading ? '…' : resources.length}</p>
          <p className="mt-1 text-xs text-slate-500">Active resources and services linked to your account</p>
        </div>
      </section>

      {selected && (
        <section className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-cyan-400/30 bg-cyan-400/[0.06] p-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">Selected service</p>
            <p className="mt-1 font-semibold text-white">{selected.name}</p>
            <p className="mt-1 text-sm text-slate-400">{selected.desc} · {selected.price}</p>
          </div>
          <Link href={workspaceLink ? workspaceLink.href : getServiceConsoleHref(category.id, selected.name)} className="rounded-lg border border-cyan-300/40 px-4 py-2 text-sm font-semibold text-cyan-200 hover:bg-cyan-300/10">
            {workspaceLink ? workspaceLink.label : 'Open service page'}
          </Link>
        </section>
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">Available services</h2>
          <p className="mt-1 text-xs text-slate-500">{category.items.length} catalog entries · select one to open it in the console launcher.</p>
        </div>
        <label className="relative block w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter this module…"
            className="w-full rounded-lg border border-white/10 bg-white/5 py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-400/50"
          />
        </label>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {filtered.map((item) => (
          <article key={item.name} className="rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-cyan-400/30">
            <div className="flex items-start justify-between gap-3">
              <h3 className="text-sm font-semibold text-white">{item.name}</h3>
              <span className="shrink-0 rounded-full bg-emerald-400/10 px-2 py-1 text-[11px] font-medium text-emerald-300">{item.price}</span>
            </div>
            <p className="mt-2 min-h-10 text-xs leading-relaxed text-slate-400">{item.desc}</p>
            <button
              onClick={() => setSelectedService(item.name)}
              className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:border-cyan-400/40 hover:text-cyan-200"
            >
              Select service <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </article>
        ))}
        {filtered.length === 0 && (
          <p className="col-span-full rounded-xl border border-white/10 p-8 text-center text-sm text-slate-500">No services match that search.</p>
        )}
      </div>
    </div>
  );
}
