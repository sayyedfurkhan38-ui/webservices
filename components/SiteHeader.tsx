'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ChevronDown, Search, Calculator, GraduationCap, Wallet,
  Cpu, Ship, Database, HardDrive, Sparkles, Globe, ShieldCheck, BarChart3,
  Workflow, Activity, Cloud, Server, Layers, X, Code, Menu, Settings,
} from 'lucide-react';
import { SERVICE_CATEGORIES, TOTAL_SERVICES, serviceSlug } from '@/lib/services';
import AuthCtas from '@/components/AuthCtas';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Cpu, Ship, Database, HardDrive, Sparkles, Globe, ShieldCheck, BarChart3, Workflow, Activity, Cloud,
};

const TOP_LINKS = [
  { href: '/academy', label: 'Training & Certification', icon: GraduationCap },
  { href: '/console/connect', label: 'Developer Connect', icon: Code },
  { href: '/pricing', label: 'Pay-As-You-Go Calculator', icon: Calculator },
  { href: '/console/billing', label: 'Wallet', icon: Wallet },
];

const MOBILE_LINKS = [
  { href: '/services', label: `Services (${TOTAL_SERVICES})`, icon: Server },
  { href: '/academy', label: 'Training & Certification', icon: GraduationCap },
  { href: '/console/connect', label: 'Developer Connect', icon: Code },
  { href: '/pricing', label: 'Pricing Calculator', icon: Calculator },
  { href: '/console/storage', label: 'S3 Storage', icon: HardDrive },
  { href: '/console/billing', label: 'Wallet', icon: Wallet },
  { href: '/console/settings', label: 'Settings', icon: Settings },
];

export default function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [query, setQuery] = useState('');
  const menuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (mobileMenuRef.current && !mobileMenuRef.current.contains(e.target as Node)) setMobileMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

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
    <header ref={mobileMenuRef} className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#07090f]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500">
            <Cloud className="h-4.5 w-4.5 text-[#07090f]" strokeWidth={2.5} />
          </span>
          <span className="text-[17px] font-semibold tracking-tight text-white">
            CrunchWebServices <span className="text-cyan-300">Cloud</span>
          </span>
          <span className="hidden text-[11px] font-medium text-slate-500 sm:inline">by CrunchWebServices</span>
        </Link>

        <nav className="hidden items-center gap-1 lg:flex">
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setMenuOpen((v) => !v)}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${menuOpen ? 'bg-white/10 text-white' : 'text-slate-300 hover:bg-white/5 hover:text-white'}`}
            >
              Services ({TOTAL_SERVICES})
              <ChevronDown className={`h-4 w-4 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
            </button>

            {menuOpen && (
              <div className="fixed inset-x-0 top-16 border-b border-white/10 bg-[#0a0d16]/98 shadow-2xl shadow-cyan-500/5 backdrop-blur-2xl">
                <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
                  <div className="mb-5 flex items-center justify-between gap-4">
                    <div className="relative w-full max-w-md">
                      <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                      <input
                        autoFocus
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={`Search ${TOTAL_SERVICES} workflows — "H100", "Storage", "CDN"...`}
                        className="w-full rounded-lg border border-white/10 bg-white/5 py-2.5 pl-9 pr-9 text-sm text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
                      />
                      {query && (
                        <button onClick={() => setQuery('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
                          <X className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                    <span className="hidden shrink-0 text-xs font-medium text-slate-400 sm:block">
                      {query ? `${resultCount} matching services` : `${TOTAL_SERVICES} services · ${SERVICE_CATEGORIES.length} categories`}
                    </span>
                  </div>

                  <div className="grid max-h-[70vh] grid-cols-2 gap-x-6 gap-y-6 overflow-y-auto pr-1 md:grid-cols-3 lg:grid-cols-5">
                    {filtered.map((cat) => {
                      const Icon = ICONS[cat.icon] || Server;
                      return (
                        <div key={cat.id}>
                          <div className="mb-2 flex items-center gap-2">
                            <Icon className="h-4 w-4 text-cyan-300" />
                            <span className="text-[13px] font-semibold text-white">{cat.name}</span>
                            <span className="ml-auto text-[10px] text-slate-500">{cat.items.length}</span>
                          </div>
                          <ul className="space-y-1">
                            {cat.items.slice(0, 6).map((item) => (
                              <li key={item.name}>
                                <Link
                                  href={`/console?service=${serviceSlug(item.name)}&category=${cat.id}`}
                                  onClick={() => setMenuOpen(false)}
                                  className="block rounded-md px-2 py-1.5 text-[12.5px] leading-snug text-slate-400 transition-colors hover:bg-white/5 hover:text-cyan-200"
                                  title={item.desc}
                                >
                                  {item.name}
                                </Link>
                              </li>
                            ))}
                            {cat.items.length > 6 && (
                              <li>
                                <Link
                                  href={`/services#${cat.id}`}
                                  onClick={() => setMenuOpen(false)}
                                  className="block px-2 py-1 text-[11px] font-medium text-cyan-400 hover:text-cyan-300"
                                >
                                  +{cat.items.length - 6} more
                                </Link>
                              </li>
                            )}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {TOP_LINKS.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white"
            >
              <Icon className="h-4 w-4 text-slate-500" />
              <span className="hidden xl:inline">{label}</span>
            </Link>
          ))}
          <Link
            href="/console/storage"
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-3 py-2 text-sm font-semibold text-cyan-200 transition-colors hover:bg-cyan-400/20"
          >
            <HardDrive className="h-4 w-4" />
            S3 Storage
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-3">
          <button
            type="button"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-navigation"
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-white/10 text-slate-200 transition-colors hover:bg-white/5 hover:text-white lg:hidden"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <Link
            href="/console/billing"
            className="hidden items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white sm:flex"
          >
            <Wallet className="h-4 w-4" />
          </Link>
          <AuthCtas variant="header" />
        </div>
      </div>
      {mobileMenuOpen && (
        <nav id="mobile-navigation" aria-label="Mobile navigation" className="border-t border-white/10 bg-[#0a0d16]/98 px-4 py-3 shadow-2xl lg:hidden">
          <ul className="mx-auto max-w-7xl space-y-1">
            {MOBILE_LINKS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium text-slate-200 transition-colors hover:bg-white/5 hover:text-cyan-200"
                >
                  <Icon className="h-4 w-4 text-cyan-300" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
