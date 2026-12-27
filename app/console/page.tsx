'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Activity, Cpu, HardDrive, Sparkles, Globe, Wallet, AlertTriangle,
  RefreshCw, ArrowRight, CircleDot, Database, Mail, Workflow, Rocket, Search, Loader2, CheckCircle2,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useConsoleData } from '@/hooks/useConsoleData';
import { useUsageTicker } from '@/hooks/useUsageTicker';
import { SERVICE_CATEGORIES, TOTAL_SERVICES, serviceSlug } from '@/lib/services';
import ResourceActionsMenu from '@/components/ResourceActionsMenu';
import ServiceHealth from '@/components/ServiceHealth';

const KIND_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  compute: Cpu, gpu: Cpu, storage: HardDrive, cdn: Globe, database: Database, cache: Database,
  function: Workflow, monitoring: Activity, iam: Activity, secret: Activity,
};

function resolveLaunchEndpoint(categoryId: string, serviceName: string): {
  endpoint: string;
  moduleHref: string;
  kindLabel: string;
  defaultSize: string;
  payload: (name: string, region: string, testMode: boolean) => Record<string, unknown>;
} {
  const lower = serviceName.toLowerCase();
  if (categoryId === 'storage') {
    return {
      endpoint: '/api/storage',
      moduleHref: '/console/storage',
      kindLabel: 'S3 Bucket',
      defaultSize: lower.includes('archive') ? 'archive' : 'standard',
      payload: (name, _region, testMode) => ({
        name: name.toLowerCase().replace(/[^a-z0-9.-]/g, '-'),
        tier: lower.includes('archive') ? 'archive' : 'standard',
        test_mode: testMode,
      }),
    };
  }
  if (categoryId === 'database') {
    if (lower.includes('redis') || lower.includes('cache')) {
      return {
        endpoint: '/api/cache',
        moduleHref: '/console/database',
        kindLabel: 'Managed Redis Cache',
        defaultSize: 'Managed Redis',
        payload: (name, region, testMode) => ({
          name: name.toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
          region: region.startsWith('ap-') ? 'ap-southeast-1' : 'us-east-1',
          test_mode: testMode,
        }),
      };
    }
    return {
      endpoint: '/api/database',
      moduleHref: '/console/database',
      kindLabel: lower.includes('vector') ? 'Vector DB (pgvector)' : 'Managed PostgreSQL',
      defaultSize: lower.includes('vector') ? 'Vector DB' : 'Managed PostgreSQL',
      payload: (name, region, testMode) => ({
        name: name.replace(/[^a-zA-Z0-9_-]/g, '-'),
        region: region.startsWith('us-') ? 'aws-us-east-1' : 'aws-ap-southeast-1',
        engine: lower.includes('vector') ? 'vector' : 'postgres',
        test_mode: testMode,
      }),
    };
  }
  if (categoryId === 'networking' || categoryId === 'load-balancing') {
    return {
      endpoint: '/api/cdn',
      moduleHref: '/console/cdn',
      kindLabel: 'CDN / Edge Zone',
      defaultSize: '14 PoPs',
      payload: (name, _region, testMode) => ({
        name,
        origin: 'origin.crunchwebservices.com',
        test_mode: testMode,
      }),
    };
  }
  if (categoryId === 'ai-ml') {
    return {
      endpoint: '/api/compute',
      moduleHref: '/console/ai',
      kindLabel: 'AI / GPU Workload',
      defaultSize: 'NVIDIA L4 24GB',
      payload: (name, region, testMode) => ({
        name,
        type: 'gpu',
        size: 'NVIDIA L4 24GB',
        region,
        test_mode: testMode,
      }),
    };
  }
  if (categoryId === 'serverless-functions' || categoryId === 'api-management') {
    return {
      endpoint: '/api/platform',
      moduleHref: '/console/platform',
      kindLabel: 'Lambda HTTP Function',
      defaultSize: 'HTTP(S) Endpoint',
      payload: (name) => ({
        action: 'function_create',
        name,
        endpoint: 'https://httpbin.org/post',
      }),
    };
  }
  if (categoryId === 'monitoring') {
    return {
      endpoint: '/api/platform',
      moduleHref: '/console/platform',
      kindLabel: 'CloudWatch Probe',
      defaultSize: 'HTTP Uptime Probe',
      payload: (name) => ({
        action: 'probe_create',
        name,
        endpoint: 'https://example.com',
      }),
    };
  }
  const isGpu = lower.includes('h100') || lower.includes('a100') || lower.includes('l40s') || lower.includes('l4') || lower.includes('gpu');
  const gpuSize = lower.includes('spot')
    ? 'NVIDIA H100 80GB Spot'
    : lower.includes('h100')
      ? 'NVIDIA H100 80GB On-Demand'
      : lower.includes('a100')
        ? 'A100 80GB'
        : lower.includes('l40s')
          ? 'L40S 48GB'
          : 'NVIDIA L4 24GB';
  return {
    endpoint: '/api/compute',
    moduleHref: '/console/compute',
    kindLabel: isGpu ? 'GPU Instance' : 'EC2 Compute Instance',
    defaultSize: isGpu ? gpuSize : '4 vCPU / 8 GB',
    payload: (name, region, testMode) => ({
      name,
      type: isGpu ? 'gpu' : 'vm',
      size: isGpu ? gpuSize : '4 vCPU / 8 GB',
      region,
      test_mode: testMode,
    }),
  };
}

function ConsoleOverviewInner() {
  const { wallet, resources, loading, refresh } = useConsoleData(5000);
  const tick = useUsageTicker();
  const [ticking, setTicking] = useState(false);
  const tickingRef = useRef(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedSlug = searchParams.get('service');
  const selectedCategoryParam = searchParams.get('category');

  const [serviceSearch, setServiceSearch] = useState('');
  const [launchName, setLaunchName] = useState('');
  const [launchRegion, setLaunchRegion] = useState('ap-south-1');
  const [testMode, setTestMode] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [launchMessage, setLaunchMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const selectedService = useMemo(() => {
    if (!selectedSlug) return null;
    for (const category of SERVICE_CATEGORIES) {
      if (category.id === selectedSlug) {
        return { categoryId: category.id, categoryName: category.name, name: category.items[0]?.name || category.name, desc: category.blurb, price: category.items[0]?.price || 'Pay-as-you-go' };
      }
      if (selectedCategoryParam && category.id !== selectedCategoryParam) continue;
      const item = category.items.find((service) => serviceSlug(service.name) === selectedSlug);
      if (item) {
        return { categoryId: category.id, categoryName: category.name, name: item.name, desc: item.desc, price: item.price };
      }
    }
    for (const category of SERVICE_CATEGORIES) {
      const item = category.items.find((service) => serviceSlug(service.name) === selectedSlug);
      if (item) {
        return { categoryId: category.id, categoryName: category.name, name: item.name, desc: item.desc, price: item.price };
      }
    }
    return null;
  }, [selectedSlug, selectedCategoryParam]);

  useEffect(() => {
    if (selectedService) {
      const prefix = serviceSlug(selectedService.name).slice(0, 18).replace(/-+$/, '');
      setLaunchName(`${prefix}-01`);
      setLaunchMessage(null);
    }
  }, [selectedService]);

  const matchingServices = useMemo(() => {
    const q = serviceSearch.trim().toLowerCase();
    if (!q) return [];
    const results: { categoryId: string; categoryName: string; name: string; price: string }[] = [];
    for (const cat of SERVICE_CATEGORIES) {
      for (const item of cat.items) {
        if (item.name.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q) || cat.name.toLowerCase().includes(q)) {
          results.push({ categoryId: cat.id, categoryName: cat.name, name: item.name, price: item.price });
        }
        if (results.length >= 8) return results;
      }
    }
    return results;
  }, [serviceSearch]);

  const runningBillable = useMemo(
    () => resources.filter((r) => r.status === 'running' && ['compute', 'gpu', 'database', 'cache'].includes(r.kind) && r.hourly_rate > 0),
    [resources]
  );
  const hourlyBurn = runningBillable.reduce((s, r) => s + r.hourly_rate, 0);

  useEffect(() => {
    const id = setInterval(async () => {
      if (tickingRef.current || runningBillable.length === 0) return;
      tickingRef.current = true;
      setTicking(true);
      try {
        for (const resource of runningBillable) {
          const amount = Number((resource.hourly_rate / 240).toFixed(4));
          if (amount <= 0) continue;
          await tick(amount, `Usage tick — ${resource.name} (15s window)`, {
            service: resource.kind === 'gpu'
              ? 'gpu'
              : resource.kind === 'database'
                ? 'database'
                : resource.kind === 'cache'
                  ? 'cache'
                  : 'compute',
            quantity: 15 / 3600,
            unit: 'resource_hour',
            resource_id: resource.id,
          });
        }
        await refresh();
      } catch {
        // Silent recovery — metering retries next cycle
      } finally {
        tickingRef.current = false;
        setTicking(false);
      }
    }, 15000);
    return () => clearInterval(id);
  }, [runningBillable, tick, refresh]);

  const launchPreselected = async () => {
    if (!selectedService) return;
    const config = resolveLaunchEndpoint(selectedService.categoryId, selectedService.name);
    setLaunching(true);
    setLaunchMessage(null);
    try {
      const response = await fetch(config.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config.payload(launchName.trim() || 'cws-resource-01', launchRegion, testMode)),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        setLaunchMessage({ ok: false, text: json.error || `Launch failed (${response.status}).` });
      } else {
        setLaunchMessage({
          ok: true,
          text: `${selectedService.name} launched as "${json.resource?.name || launchName}". ${testMode ? 'Running in Sandbox mode (₹0/hr).' : 'Provider-backed launch accepted; billing depends on verified usage.'}`,
        });
        await refresh();
      }
    } catch {
      setLaunchMessage({ ok: false, text: 'Could not reach the provisioning API. Please retry.' });
    } finally {
      setLaunching(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center text-slate-500">
        <RefreshCw className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  const paused = wallet?.auto_paused ?? false;
  const balance = wallet?.balance ?? 0;
  const runwayHrs = hourlyBurn > 0 ? balance / hourlyBurn : Infinity;
  const launchConfig = selectedService ? resolveLaunchEndpoint(selectedService.categoryId, selectedService.name) : null;

  return (
    <div className="p-5 lg:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
            CrunchWebServices Management Console
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-white">Overview &amp; CloudWatch Telemetry</h1>
          <p className="mt-1 text-xs text-slate-500">Region: ap-south-1 (Mumbai) · {TOTAL_SERVICES} services catalogued · live provider status shown below</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={serviceSearch}
              onChange={(e) => setServiceSearch(e.target.value)}
              placeholder={`Search ${TOTAL_SERVICES} services…`}
              className="w-full rounded-lg border border-white/10 bg-white/[0.04] py-2 pl-8 pr-3 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
            />
            {matchingServices.length > 0 && (
              <div className="absolute right-0 top-full z-30 mt-1.5 w-80 overflow-hidden rounded-xl border border-white/10 bg-[#0b101a] shadow-2xl">
                {matchingServices.map((s) => (
                  <button
                    key={`${s.categoryId}-${s.name}`}
                    type="button"
                    onClick={() => {
                      setServiceSearch('');
                      router.push(`/console?service=${serviceSlug(s.name)}&category=${s.categoryId}`);
                    }}
                    className="flex w-full items-center justify-between gap-2 border-b border-white/5 px-3.5 py-2.5 text-left hover:bg-white/5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-white">{s.name}</p>
                      <p className="truncate text-[10px] text-slate-500">{s.categoryName}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-emerald-300">{s.price}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-300">
            <CircleDot className="h-3 w-3" /> Control Plane Online
          </span>
          <Link
            href="/console/billing"
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-4 py-2 text-sm font-semibold text-[#04121a] hover:brightness-110"
          >
            <Wallet className="h-4 w-4" /> ₹{balance.toFixed(2)}
          </Link>
        </div>
      </header>

      {selectedService && launchConfig && (
        <section className="mb-6 rounded-2xl border border-cyan-400/40 bg-gradient-to-br from-cyan-400/[0.08] via-[#0a0f1a] to-violet-500/[0.06] p-5 lg:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-cyan-300">
                Pre-selected Service · {selectedService.categoryName}
              </p>
              <h2 className="mt-1 text-xl font-bold text-white">{selectedService.name}</h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-400">{selectedService.desc}</p>
              <p className="mt-2 inline-flex rounded-full bg-emerald-400/10 px-2.5 py-0.5 font-mono text-xs text-emerald-300">
                Rate: {selectedService.price} · Type: {launchConfig.kindLabel}
              </p>
            </div>
            <Link
              href={launchConfig.moduleHref}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/40"
            >
              Open full module <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-4">
            <input
              value={launchName}
              onChange={(e) => setLaunchName(e.target.value)}
              placeholder="resource-name-01"
              className="rounded-lg border border-white/15 bg-black/30 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none"
            />
            <select
              value={launchRegion}
              onChange={(e) => setLaunchRegion(e.target.value)}
              className="rounded-lg border border-white/15 bg-[#0a0d16] px-3 py-2.5 text-sm text-white focus:border-cyan-400/50 focus:outline-none"
            >
              <option value="ap-south-1">ap-south-1 (Mumbai)</option>
              <option value="ap-south-2">ap-south-2 (Hyderabad)</option>
              <option value="ap-southeast-1">ap-southeast-1 (Singapore)</option>
              <option value="us-east-1">us-east-1 (Virginia)</option>
            </select>
            <label className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={testMode}
                onChange={(e) => setTestMode(e.target.checked)}
                className="accent-cyan-400"
              />
              Sandbox Test-Launch (₹0/hr)
            </label>
            <button
              type="button"
              onClick={launchPreselected}
              disabled={launching || !launchName.trim()}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-4 py-2.5 text-sm font-semibold text-[#04121a] hover:brightness-110 disabled:opacity-50"
            >
              {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
              {launching ? 'Launching…' : 'Launch Service'}
            </button>
          </div>
          {launchMessage && (
            <p className={`mt-3 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${
              launchMessage.ok
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
            }`}>
              {launchMessage.ok && <CheckCircle2 className="h-4 w-4 shrink-0" />}
              {launchMessage.text}
            </p>
          )}
        </section>
      )}

      {paused && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
          <div className="flex-1">
            <p className="font-semibold text-amber-200">Wallet empty — billable usage paused</p>
            <p className="mt-0.5 text-sm text-amber-200/70">
              Top up via Razorpay in Billing to run metered workloads, or use Sandbox Test-Launch.
            </p>
          </div>
          <Link href="/console/billing" className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-amber-950 hover:brightness-110">
            Top Up
          </Link>
        </div>
      )}

      <div className="mb-6">
        <ServiceHealth />
      </div>

      {/* Metrics */}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Activity className="h-4 w-4 text-cyan-300" /> Live burn rate
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            ₹{hourlyBurn.toFixed(2)}
            <span className="text-sm font-normal text-slate-500">/hr</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {ticking ? 'Recording usage…' : `₹${(hourlyBurn / 60).toFixed(3)}/min · metered live`}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Active resources</div>
          <div className="mt-2 text-2xl font-bold text-white">{resources.filter((r) => r.status === 'running').length}</div>
          <div className="mt-1 text-xs text-slate-500">
            {resources.filter((r) => r.status === 'paused').length} stopped · {resources.filter((r) => r.kind === 'storage').length} S3 buckets
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Wallet runway</div>
          <div className="mt-2 text-2xl font-bold text-white">
            {runwayHrs === Infinity ? '∞' : `${runwayHrs.toFixed(0)} hrs`}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {runwayHrs === Infinity ? 'no metered burn active' : 'at current burn rate'}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Prepaid wallet</div>
          <div className={`mt-2 text-2xl font-bold ${balance < (wallet?.low_balance_threshold ?? 100) ? 'text-amber-400' : 'text-emerald-400'}`}>
            ₹{balance.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-slate-500">zero-balance protection active</div>
        </div>
      </div>

      {/* Resources table */}
      <div className="mt-8 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Provisioned Resources</h2>
        <button onClick={() => refresh()} className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
          <RefreshCw className={`h-3.5 w-3.5 ${ticking ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>
      <div className="mt-3 overflow-x-auto rounded-xl border border-white/10">
        <table className="w-full text-sm">
          <thead className="bg-white/[0.04] text-left text-xs uppercase tracking-wider text-slate-500">
            <tr>
              <th className="px-4 py-3 font-medium">Resource</th>
              <th className="px-4 py-3 font-medium">Service</th>
              <th className="hidden px-4 py-3 font-medium md:table-cell">Size / Tier</th>
              <th className="px-4 py-3 font-medium">Rate</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 text-right font-medium">Lifecycle</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {resources.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-slate-500">
                  No resources yet. Select any of the {TOTAL_SERVICES} services above or open EC2, S3, or RDS to launch.
                </td>
              </tr>
            )}
            {resources.map((r) => {
              const Icon = KIND_ICON[r.kind] || Cpu;
              return (
                <tr key={r.id} className="transition-colors hover:bg-white/[0.03]">
                  <td className="px-4 py-3">
                    <div className="font-medium text-slate-200">{r.name}</div>
                    {r.status_detail && <div className="text-[11px] text-slate-500">{r.status_detail}</div>}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 text-slate-400">
                      <Icon className="h-3.5 w-3.5 text-cyan-300" /> {r.kind === 'gpu' ? 'GPU' : r.kind}
                    </span>
                  </td>
                  <td className="hidden px-4 py-3 text-slate-400 md:table-cell">{r.size}</td>
                  <td className="px-4 py-3 font-mono text-[13px] text-slate-300">
                    {r.hourly_rate === 0 ? '₹0.00/hr' : `₹${r.hourly_rate.toFixed(2)}/hr`}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        r.status === 'running'
                          ? 'bg-emerald-400/10 text-emerald-300'
                          : r.status === 'paused'
                            ? 'bg-amber-400/10 text-amber-300'
                            : 'bg-slate-500/10 text-slate-400'
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full bg-current" />
                      {r.status}
                    </span>
                  </td>
                  <td className="px-4 py-2 text-right">
                    <ResourceActionsMenu resource={r} onChanged={() => void refresh()} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Quick launch console tiles */}
      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[
          { href: '/console/compute', label: 'EC2 & GPU Compute', icon: Cpu },
          { href: '/console/storage', label: 'S3 Object Storage', icon: HardDrive },
          { href: '/console/database', label: 'RDS, Redis & Vector DB', icon: Database },
          { href: '/console/cdn', label: 'CloudFront CDN & VPC', icon: Globe },
          { href: '/console/platform', label: 'Lambda & API Gateway', icon: Workflow },
          { href: '/console/ai', label: 'Bedrock GenAI Playground', icon: Sparkles },
          { href: '/console/messaging', label: 'SES Email & SNS Alerts', icon: Mail },
          { href: '/console/billing', label: 'Billing & Cost Explorer', icon: Wallet },
        ].map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="group flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-all hover:border-cyan-400/40"
          >
            <Icon className="h-5 w-5 text-cyan-300" />
            <span className="text-sm font-medium text-slate-200">{label}</span>
            <ArrowRight className="ml-auto h-4 w-4 text-slate-600 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-300" />
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function ConsoleOverview() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center text-slate-500"><RefreshCw className="h-6 w-6 animate-spin" /></div>}>
      <ConsoleOverviewInner />
    </Suspense>
  );
}
