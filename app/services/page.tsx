'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Cpu, Database, HardDrive, Sparkles, Globe, ShieldCheck, BarChart3, Workflow,
  Activity, Network, Zap, Mail, Route, Wallet, Users, RefreshCw, LifeBuoy,
  Code, ClipboardCheck, Store, Search, ArrowLeft, ArrowRight, Cloud,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import SiteHeader from '@/components/SiteHeader';
import { BASE_PLATFORM_FEATURES, SERVICE_CATEGORIES, TOTAL_SERVICES, getServiceConsoleHref } from '@/lib/services';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Cpu, Database, HardDrive, Sparkles, Globe, ShieldCheck, BarChart3, Workflow,
  Activity, Network, Zap, Mail, Route, Wallet, Users, RefreshCw, LifeBuoy,
  Code, ClipboardCheck, Store, Cloud,
};

export default function ServicesPage() {
  const router = useRouter();
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return SERVICE_CATEGORIES;
    return SERVICE_CATEGORIES.map((c) => ({
      ...c,
      items: c.items.filter(
        (i) => i.name.toLowerCase().includes(q) || i.desc.toLowerCase().includes(q)
      ),
    })).filter((c) => c.items.length > 0);
  }, [query]);

  const resultCount = filtered.reduce((s, c) => s + c.items.length, 0);

  return (
    <div className="min-h-screen bg-[#07090f] text-slate-200">
      <SiteHeader />
      <div className="mx-auto max-w-7xl px-4 pb-20 pt-28 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-cyan-300">
          <ArrowLeft className="h-4 w-4" /> Back to home
        </Link>

        <div className="mt-6 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-white">{TOTAL_SERVICES} cloud workflows</h1>
            <p className="mt-2 text-slate-400">
              Capabilities with matching console and API implementations. Usage pricing is shown before you launch.
            </p>
          </div>
          <div className="relative w-full md:w-96">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder='Filter — "H100", "Storage", "CDN"...'
              className="w-full rounded-lg border border-white/10 bg-white/5 py-2.5 pl-9 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
            />
          </div>
        </div>

        <p className="mt-4 text-xs font-medium text-slate-500">
          {query ? `${resultCount} matching services` : `${resultCount} services across ${filtered.length} categories`}
        </p>

        <section className="mt-8 rounded-xl border border-white/10 bg-white/[0.025] p-5">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-white">Base Platform</h2>
            <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] text-slate-400">Included · no marginal usage charge</span>
          </div>
          <p className="mb-4 text-sm text-slate-400">Account, billing, access, developer and support capabilities are included in the platform layer and are not metered SKUs.</p>
          <div className="flex flex-wrap gap-2">{BASE_PLATFORM_FEATURES.map((feature) => <span key={feature.name} className="rounded-md border border-white/10 bg-white/[0.035] px-2.5 py-1.5 text-xs text-slate-300">{feature.name}</span>)}</div>
        </section>

        <div className="mt-8 space-y-12">
          {filtered.map((cat) => {
            const Icon = ICONS[cat.icon] || Cpu;
            return (
              <section key={cat.id} id={cat.id} className="scroll-mt-24">
                <div className="mb-4 flex items-center gap-3">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
                    <Icon className="h-4.5 w-4.5 text-cyan-300" />
                  </span>
                  <h2 className="text-xl font-semibold text-white">{cat.name}</h2>
                  <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] text-slate-400">
                    {cat.items.length} services
                  </span>
                </div>
                <div className="overflow-hidden rounded-xl border border-white/10">
                  <table className="w-full text-sm">
                    <thead className="bg-white/[0.04] text-left text-xs uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-medium">Service</th>
                        <th className="hidden px-4 py-3 font-medium md:table-cell">Provider &amp; Status</th>
                        <th className="hidden px-4 py-3 font-medium lg:table-cell">Description</th>
                        <th className="px-4 py-3 text-right font-medium">Pay-as-you-go</th>
                        <th className="px-4 py-3 text-right font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {cat.items.map((item) => {
                        const serviceHref = getServiceConsoleHref(cat.id, item.name);
                        const statusStyle = item.readiness === 'PARTIALLY_LIVE'
                          ? 'bg-cyan-400/10 text-cyan-300 border-cyan-400/20'
                          : item.readiness === 'BLOCKED'
                            ? 'bg-amber-400/10 text-amber-300 border-amber-400/20'
                            : 'bg-slate-400/10 text-slate-400 border-slate-400/20';
                        const statusLabel = item.readiness.replace('_', ' ');
                        return (
                        <tr
                          key={item.name}
                          role="link"
                          tabIndex={0}
                          onClick={() => router.push(serviceHref)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' || event.key === ' ') {
                              event.preventDefault();
                              router.push(serviceHref);
                            }
                          }}
                          className="cursor-pointer transition-colors hover:bg-white/[0.03] focus:outline-none focus-visible:bg-white/[0.06]"
                        >
                          <td className="px-4 py-3 font-medium text-slate-200">
                            <Link href={serviceHref} onClick={(event) => event.stopPropagation()} className="hover:text-cyan-200">
                              {item.name}
                            </Link>
                            {item.popular && (
                              <span className="ml-2 inline-flex items-center rounded-full bg-cyan-400/10 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                                <Zap className="mr-1 h-3 w-3" />popular
                              </span>
                            )}
                            {item.isVariant && (
                              <span className="ml-2 inline-flex items-center rounded-full border border-white/10 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                                variant
                              </span>
                            )}
                            <span className="mt-0.5 block text-[12px] font-normal text-slate-500 md:hidden">
                              {item.provider} · {statusLabel}
                            </span>
                          </td>
                          <td className="hidden px-4 py-3 md:table-cell">
                            <div className="text-xs text-slate-300">{item.provider}</div>
                            <span className={`mt-1 inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${statusStyle}`}>
                              {statusLabel}
                            </span>
                          </td>
                          <td className="hidden px-4 py-3 text-slate-500 lg:table-cell">{item.desc}</td>
                          <td className="px-4 py-3 text-right font-mono text-[13px] text-emerald-400">{item.price}</td>
                          <td className="px-4 py-3 text-right">
                            <Link
                              href={serviceHref}
                              onClick={(event) => event.stopPropagation()}
                              className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/30 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/10"
                            >
                              <ArrowRight className="h-3.5 w-3.5" /> Open console
                            </Link>
                          </td>
                        </tr>
                      )})}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
