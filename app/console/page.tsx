'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity, Cpu, HardDrive, Sparkles, Globe, Wallet, AlertTriangle,
  RefreshCw, ArrowRight, CircleDot, Database, Mail, Workflow, Rocket, Search, Loader2, CheckCircle2,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useConsoleData } from '@/hooks/useConsoleData';
import { SERVICE_CATEGORIES, TOTAL_SERVICES, serviceSlug } from '@/lib/services';
import ResourceActionsMenu from '@/components/ResourceActionsMenu';
import ServiceHealth from '@/components/ServiceHealth';

const KIND_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  compute: Cpu, gpu: Cpu, storage: HardDrive, cdn: Globe, database: Database, cache: Database,
  function: Workflow, monitoring: Activity, iam: Activity, secret: Activity,
};

interface ControlPlaneHealth {
  ok: boolean;
  token_configured?: boolean;
  mode?: string;
}

function resolveLaunchEndpoint(categoryId: string, serviceName: string): {
  endpoint: string | null;
  moduleHref: string;
  kindLabel: string;
  defaultSize: string;
  payload: ((name: string, region: string) => Record<string, unknown>) | null;
  redirectNote?: string;
} {
  const lower = serviceName.toLowerCase();
  if (categoryId === 'storage') {
    return {
      endpoint: '/api/storage',
      moduleHref: '/console/storage',
      kindLabel: 'R2 Object Bucket',
      defaultSize: lower.includes('archive') ? 'archive' : 'standard',
      payload: (name) => ({
        name: name.toLowerCase().replace(/[^a-z0-9.-]/g, '-'),
        tier: lower.includes('archive') ? 'archive' : 'standard',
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
        payload: (name, region) => ({
          name: name.toLowerCase().replace(/[^a-z0-9_-]/g, '-'),
          region: region.startsWith('ap-') ? 'ap-southeast-1' : 'us-east-1',
        }),
      };
    }
    return {
      endpoint: '/api/database',
      moduleHref: '/console/database',
      kindLabel: lower.includes('vector') ? 'Vector DB (pgvector)' : 'Managed PostgreSQL',
      defaultSize: lower.includes('vector') ? 'Vector DB' : 'Managed PostgreSQL',
      payload: (name, region) => ({
        name: name.replace(/[^a-zA-Z0-9_-]/g, '-'),
        region: region.startsWith('us-') ? 'aws-us-east-1' : 'aws-ap-southeast-1',
        engine: lower.includes('vector') ? 'vector' : 'postgres',
      }),
    };
  }
  if (categoryId === 'networking' || categoryId === 'load-balancing') {
    return {
      endpoint: null,
      moduleHref: '/console/cdn',
      kindLabel: 'CDN / DNS / Edge',
      defaultSize: 'Bunny.net / Cloudflare',
      payload: null,
      redirectNote: 'Provide your real origin URL or DNS zone inside the Networking & CDN module.',
    };
  }
  if (categoryId === 'ai-ml') {
    return {
      endpoint: '/api/compute',
      moduleHref: '/console/ai',
      kindLabel: 'AI / GPU Workload',
      defaultSize: 'NVIDIA L4 24GB',
      payload: (name, region) => ({
        name,
        type: 'gpu',
        size: 'NVIDIA L4 24GB',
        region,
      }),
    };
  }
  if (categoryId === 'serverless-functions' || categoryId === 'api-management') {
    return {
      endpoint: null,
      moduleHref: '/console/platform',
      kindLabel: 'HTTP Function Proxy',
      defaultSize: 'Caller HTTPS Endpoint',
      payload: null,
      redirectNote: 'Enter your own public HTTPS endpoint in the Platform module to register a function proxy.',
    };
  }
  if (categoryId === 'monitoring') {
    return {
      endpoint: null,
      moduleHref: '/console/platform',
      kindLabel: 'Uptime Probe',
      defaultSize: 'HTTP(S) Probe',
      payload: null,
      redirectNote: 'Enter your own public HTTPS URL in the Platform module to run a live uptime probe.',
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
    kindLabel: isGpu ? 'GPU Instance' : 'Compute Instance',
    defaultSize: isGpu ? gpuSize : '4 vCPU / 8 GB',
    payload: (name, region) => ({
      name,
      type: isGpu ? 'gpu' : 'vm',
      size: isGpu ? gpuSize : '4 vCPU / 8 GB',
      region,
    }),
  };
}

function ConsoleOverviewInner() {
  const { wallet, resources, loading, refresh } = useConsoleData(10000);
  const router = useRouter();
  const searchParams = useSearchParams();
  const selectedSlug = searchParams.get('service');
  const selectedCategoryParam = searchParams.get('category');

  const [serviceSearch, setServiceSearch] = useState('');
  const [launchName, setLaunchName] = useState('');
  const [launchRegion, setLaunchRegion] = useState('ap-south-1');
  const [launching, setLaunching] = useState(false);
  const [metering, setMetering] = useState(false);
  const [launchMessage, setLaunchMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [cpHealth, setCpHealth] = useState<ControlPlaneHealth | null>(null);

  const catalogSummary = useMemo(() => {
    let blocked = 0;
    let partial = 0;
    let unavailable = 0;
    for (const cat of SERVICE_CATEGORIES) {
      for (const item of cat.items) {
        if (item.readiness === 'BLOCKED') blocked += 1;
        else if (item.readiness === 'PARTIALLY_LIVE') partial += 1;
        else unavailable += 1;
      }
    }
    return { blocked, partial, unavailable };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/control-plane/health', { cache: 'no-store' })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active) return;
        setCpHealth({
          ok: ok && Boolean(data?.ok),
          token_configured: Boolean(data?.token_configured),
          mode: typeof data?.mode === 'string' ? data.mode : undefined,
        });
      })
      .catch(() => {
        if (active) setCpHealth({ ok: false });
      });
    return () => { active = false; };
  }, []);

  const selectedService = useMemo(() => {
    if (!selectedSlug) return null;
    for (const category of SERVICE_CATEGORIES) {
      if (category.id === selectedSlug) {
        return {
          categoryId: category.id,
          categoryName: category.name,
          name: category.items[0]?.name || category.name,
          desc: category.blurb,
          price: category.items[0]?.price || 'Pay-as-you-go',
          readiness: category.items[0]?.readiness || 'NOT_AVAILABLE',
          readinessNote: category.items[0]?.note || '',
        };
      }
      if (selectedCategoryParam && category.id !== selectedCategoryParam) continue;
      const item = category.items.find((service) => serviceSlug(service.name) === selectedSlug);
      if (item) {
        return {
          categoryId: category.id,
          categoryName: category.name,
          name: item.name,
          desc: item.desc,
          price: item.price,
          readiness: item.readiness,
          readinessNote: item.note,
        };
      }
    }
    for (const category of SERVICE_CATEGORIES) {
      const item = category.items.find((service) => serviceSlug(service.name) === selectedSlug);
      if (item) {
        return {
          categoryId: category.id,
          categoryName: category.name,
          name: item.name,
          desc: item.desc,
          price: item.price,
          readiness: item.readiness,
          readinessNote: item.note,
        };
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
    const results: { categoryId: string; categoryName: string; name: string; price: string; readiness: string }[] = [];
    for (const cat of SERVICE_CATEGORIES) {
      for (const item of cat.items) {
        if (item.name.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q) || cat.name.toLowerCase().includes(q)) {
          results.push({
            categoryId: cat.id,
            categoryName: cat.name,
            name: item.name,
            price: item.price,
            readiness: item.readiness,
          });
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

  const runServerMetering = async () => {
    setMetering(true);
    try {
      await fetch('/api/billing/meter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      await refresh();
    } finally {
      setMetering(false);
    }
  };

  const launchPreselected = async () => {
    if (!selectedService) return;
    const config = resolveLaunchEndpoint(selectedService.categoryId, selectedService.name);
    if (!config.endpoint || !config.payload) {
      router.push(config.moduleHref);
      return;
    }
    setLaunching(true);
    setLaunchMessage(null);
    try {
      const response = await fetch(config.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config.payload(launchName.trim() || 'cws-resource-01', launchRegion)),
      });
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        setLaunchMessage({ ok: false, text: json.error || `Launch failed (${response.status}).` });
      } else {
        setLaunchMessage({
          ok: true,
          text: `${selectedService.name} provisioned as "${json.resource?.name || launchName}" with the upstream provider.`,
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

  const cpBadgeClass = !cpHealth
    ? 'border-white/15 bg-white/5 text-slate-300'
    : cpHealth.ok && cpHealth.token_configured
      ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
      : cpHealth.ok
        ? 'border-amber-400/30 bg-amber-400/10 text-amber-200'
        : 'border-red-400/30 bg-red-400/10 text-red-300';

  const cpBadgeLabel = !cpHealth
    ? 'Checking Control Plane…'
    : cpHealth.ok && cpHealth.token_configured
      ? 'Control Plane Ready'
      : cpHealth.ok
        ? 'Control Plane: Token Missing'
        : 'Control Plane Unreachable';

  return (
    <div className="p-5 lg:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-cyan-300">
            CrunchWebServices Management Console
          </p>
          <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-white">Overview &amp; Live Status</h1>
          <p className="mt-1 text-xs text-slate-500">
            {TOTAL_SERVICES} catalog entries · {catalogSummary.partial} partial internal · {catalogSummary.blocked} awaiting provider credentials · {catalogSummary.unavailable} unavailable
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              value={serviceSearch}
              onChange={(e) => setServiceSearch(e.target.value)}
              placeholder={`Search ${TOTAL_SERVICES} catalog services…`}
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
                      <p className="truncate text-[10px] text-slate-500">{s.categoryName} · {s.readiness}</p>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-emerald-300">{s.price}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium ${cpBadgeClass}`}>
            <CircleDot className="h-3 w-3" /> {cpBadgeLabel}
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
                Selected Service · {selectedService.categoryName} · {selectedService.readiness}
              </p>
              <h2 className="mt-1 text-xl font-bold text-white">{selectedService.name}</h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-400">{selectedService.desc}</p>
              {selectedService.readinessNote && (
                <p className="mt-1.5 max-w-2xl text-xs text-amber-200/80">{selectedService.readinessNote}</p>
              )}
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
          {launchConfig.endpoint ? (
            <div className="mt-5 grid gap-3 md:grid-cols-3">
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
              <button
                type="button"
                onClick={launchPreselected}
                disabled={launching || !launchName.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-4 py-2.5 text-sm font-semibold text-[#04121a] hover:brightness-110 disabled:opacity-50"
              >
                {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Rocket className="h-4 w-4" />}
                {launching ? 'Provisioning…' : 'Provision with Provider'}
              </button>
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-black/25 px-4 py-3 text-xs text-slate-300">
              <span>{launchConfig.redirectNote}</span>
              <Link href={launchConfig.moduleHref} className="font-semibold text-cyan-300 hover:underline">
                Configure in module →
              </Link>
            </div>
          )}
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
            <p className="font-semibold text-amber-200">Wallet empty — billable provisioning paused</p>
            <p className="mt-0.5 text-sm text-amber-200/70">
              Add funds via Razorpay or bank/UPI transfer in Billing to resume metered resources.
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

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            <Activity className="h-4 w-4 text-cyan-300" /> Configured burn rate
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            ₹{hourlyBurn.toFixed(2)}
            <span className="text-sm font-normal text-slate-500">/hr</span>
          </div>
          <div className="mt-1 flex items-center justify-between text-xs text-slate-500">
            <span>Metered server-side</span>
            <button
              type="button"
              onClick={() => void runServerMetering()}
              disabled={metering}
              className="text-cyan-300 hover:underline disabled:opacity-50"
            >
              {metering ? 'Syncing…' : 'Sync meter'}
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Provisioned resources</div>
          <div className="mt-2 text-2xl font-bold text-white">{resources.filter((r) => r.status === 'running').length}</div>
          <div className="mt-1 text-xs text-slate-500">
            {resources.filter((r) => r.status === 'paused').length} stopped · {resources.filter((r) => r.kind === 'storage').length} buckets
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Wallet runway</div>
          <div className="mt-2 text-2xl font-bold text-white">
            {runwayHrs === Infinity ? '∞' : `${runwayHrs.toFixed(0)} hrs`}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {runwayHrs === Infinity ? 'no active hourly resources' : 'at configured hourly rates'}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">Prepaid wallet</div>
          <div className={`mt-2 text-2xl font-bold ${balance < (wallet?.low_balance_threshold ?? 100) ? 'text-amber-400' : 'text-emerald-400'}`}>
            ₹{balance.toFixed(2)}
          </div>
          <div className="mt-1 text-xs text-slate-500">server-enforced balance protection</div>
        </div>
      </div>

      <div className="mt-8 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-white">Provisioned Resources</h2>
        <button onClick={() => void refresh()} className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
          <RefreshCw className={`h-3.5 w-3.5 ${metering ? 'animate-spin' : ''}`} /> Refresh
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
                  No resources provisioned yet. Open Compute, Storage, Database, or CDN once provider credentials are configured.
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

      <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {[
          { href: '/console/compute', label: 'Compute & GPU (E2E)', icon: Cpu },
          { href: '/console/storage', label: 'Object Storage (R2)', icon: HardDrive },
          { href: '/console/database', label: 'PostgreSQL & Redis', icon: Database },
          { href: '/console/cdn', label: 'CDN, SSL & DNS', icon: Globe },
          { href: '/console/platform', label: 'Functions, Probes & Vault', icon: Workflow },
          { href: '/console/ai', label: 'AI Inference (OpenRouter)', icon: Sparkles },
          { href: '/console/messaging', label: 'Transactional Email (Resend)', icon: Mail },
          { href: '/console/billing', label: 'Billing, Ledger & Invoices', icon: Wallet },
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
