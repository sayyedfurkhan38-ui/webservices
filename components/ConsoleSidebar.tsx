'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Cloud, LayoutDashboard, Cpu, HardDrive, Globe, Sparkles, Wallet, Code,
  Settings, ChevronLeft, ChevronRight, Database, Mail, Workflow, Layers, Menu, X,
} from 'lucide-react';
import { useState } from 'react';
import { SafeUserButton } from '@/components/ClerkGuard';
import { TOTAL_SERVICES } from '@/lib/services';

interface NavItem {
  href: string;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: string;
}

const AWS_NAV: NavItem[] = [
  {
    href: '/console',
    label: 'Overview',
    subtitle: 'CloudWatch Telemetry & Health',
    icon: LayoutDashboard,
  },
  {
    href: '/console/compute',
    label: 'EC2 & GPU Compute',
    subtitle: 'VMs, H100/L4, Auto-Scaling, K8s',
    icon: Cpu,
  },
  {
    href: '/console/storage',
    label: 'S3 Object & Block Storage',
    subtitle: 'Buckets, Upload/Download, Snapshots',
    icon: HardDrive,
  },
  {
    href: '/console/database',
    label: 'RDS & Managed Databases',
    subtitle: 'PostgreSQL, Redis Cache, Vector DB',
    icon: Database,
  },
  {
    href: '/console/cdn',
    label: 'VPC, CloudFront & Route 53',
    subtitle: 'Pull Zones, Load Balancers, Firewall',
    icon: Globe,
  },
  {
    href: '/console/platform',
    label: 'Lambda & API Gateway',
    subtitle: 'HTTP Functions & Webhooks',
    icon: Workflow,
  },
  {
    href: '/console/ai',
    label: 'Bedrock GenAI & Inference',
    subtitle: 'Model Playground & Token API',
    icon: Sparkles,
  },
  {
    href: '/console/messaging',
    label: 'SES Email & SNS Alerts',
    subtitle: 'Transactional Email & Events',
    icon: Mail,
  },
  {
    href: '/console/settings',
    label: 'IAM, KMS & CloudTrail',
    subtitle: 'API Keys, Secrets, Audit Logs',
    icon: Settings,
  },
  {
    href: '/console/operations',
    label: 'Operations & Support',
    subtitle: 'Providers, Projects, Budgets, Tickets',
    icon: Layers,
  },
  {
    href: '/console/billing',
    label: 'Billing & Cost Explorer',
    subtitle: 'Razorpay Top-Up, Metering, GST',
    icon: Wallet,
  },
];

const EXTRA_NAV: NavItem[] = [
  {
    href: '/services',
    label: `All Services (${TOTAL_SERVICES})`,
    subtitle: 'Browse & launch any service',
    icon: Layers,
  },
  {
    href: '/console/connect',
    label: 'Developer Connect',
    subtitle: 'CLI & REST API Reference',
    icon: Code,
  },
];

export default function ConsoleSidebar() {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderLinks = (items: NavItem[], onSelect?: () => void) =>
    items.map(({ href, label, subtitle, icon: Icon }) => {
      const active = href === '/console' ? pathname === '/console' : pathname === href || pathname.startsWith(`${href}/`);
      return (
        <Link
          key={href}
          href={href}
          title={`${label} — ${subtitle}`}
          onClick={onSelect}
          className={`group flex items-start gap-2.5 rounded-lg px-2.5 py-2 transition-colors ${
            active
              ? 'bg-cyan-400/12 text-cyan-200 ring-1 ring-cyan-400/25'
              : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
          }`}
        >
          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-500 group-hover:text-cyan-300'}`} />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12.5px] font-semibold leading-tight">{label}</div>
              <div className="mt-0.5 truncate text-[10px] text-slate-500">{subtitle}</div>
            </div>
          )}
          {active && !collapsed && <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" />}
        </Link>
      );
    });

  return (
    <>
      {/* Mobile top bar */}
      <div className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-white/10 bg-[#090c14]/95 px-4 backdrop-blur lg:hidden">
        <Link href="/console" className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-gradient-to-br from-cyan-400 to-violet-500">
            <Cloud className="h-4 w-4 text-[#07090f]" strokeWidth={2.5} />
          </span>
          <span className="text-sm font-semibold text-white">
            CrunchWebServices <span className="text-cyan-300">Console</span>
          </span>
        </Link>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-label="Toggle console menu"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 text-slate-200 hover:bg-white/5"
        >
          {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col border-r border-white/10 bg-[#090c14]">
            <div className="flex h-14 items-center justify-between border-b border-white/10 px-4">
              <span className="text-sm font-semibold text-white">CWS Console Services</span>
              <button type="button" onClick={() => setMobileOpen(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Cloud Services</p>
              {renderLinks(AWS_NAV, () => setMobileOpen(false))}
              <p className="px-2.5 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Directory &amp; Tools</p>
              {renderLinks(EXTRA_NAV, () => setMobileOpen(false))}
            </nav>
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-white/10 bg-[#090c14] transition-all duration-200 lg:flex ${
          collapsed ? 'w-[68px]' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center gap-2.5 border-b border-white/10 px-3.5">
          <Link href="/" className="flex items-center gap-2.5 overflow-hidden">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500">
              <Cloud className="h-4 w-4 text-[#07090f]" strokeWidth={2.5} />
            </span>
            {!collapsed && (
              <div className="min-w-0">
                <span className="block truncate text-[14px] font-semibold leading-tight text-white">
                  CrunchWebServices
                </span>
                <span className="block truncate text-[10px] font-medium uppercase tracking-wider text-cyan-300">
                  Management Console
                </span>
              </div>
            )}
          </Link>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {!collapsed && (
            <p className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Console Categories
            </p>
          )}
          {renderLinks(AWS_NAV)}
          {!collapsed && (
            <p className="px-2.5 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Catalog &amp; Developers
            </p>
          )}
          {renderLinks(EXTRA_NAV)}
        </nav>

        {!collapsed && (
          <div className="flex items-center justify-between border-t border-white/10 px-4 py-2.5">
            <span className="text-[11px] font-medium text-slate-400">Account</span>
            <SafeUserButton />
          </div>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="flex items-center justify-center gap-2 border-t border-white/10 py-2.5 text-xs text-slate-500 hover:bg-white/[0.03] hover:text-white"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : (
            <>
              <ChevronLeft className="h-4 w-4" /> Collapse Sidebar
            </>
          )}
        </button>
      </aside>
    </>
  );
}
