'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CircleHelp, Loader2, XCircle } from 'lucide-react';

type CheckStatus = 'reachable' | 'configured_unverified' | 'unavailable' | 'not_configured' | 'unknown';
type ServiceCheck = { id: string; name: string; status: CheckStatus };

const INITIAL_CHECKS: ServiceCheck[] = [
  { id: 'compute', name: 'CWS Compute & GPU Fabric', status: 'unknown' },
  { id: 'storage', name: 'CWS S3 Object Storage Core', status: 'unknown' },
  { id: 'cdn', name: 'CWS Global Edge CDN', status: 'unknown' },
  { id: 'ai', name: 'CWS AI Inference Engine', status: 'unknown' },
  { id: 'managed-sql', name: 'CWS Managed SQL Engine', status: 'unknown' },
  { id: 'managed-cache', name: 'CWS Managed Cache Engine', status: 'unknown' },
  { id: 'messaging', name: 'CWS Enterprise Messaging', status: 'unknown' },
  { id: 'payments', name: 'CWS Wallet Payments', status: 'unknown' },
  { id: 'control-plane', name: 'CWS Control Plane & DB', status: 'unknown' },
];

export default function ServiceHealth() {
  const [checks, setChecks] = useState<ServiceCheck[]>(INITIAL_CHECKS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch('/api/health-check', { cache: 'no-store' });
        if (!response.ok) throw new Error('Health check unavailable');
        const result = await response.json() as { checks?: ServiceCheck[] };
        if (!Array.isArray(result.checks)) throw new Error('Missing health checks');
        if (active) setChecks(result.checks);
      } catch {
        if (active) setChecks(INITIAL_CHECKS);
      } finally {
        if (active) setLoading(false);
      }
    };
    void refresh();
    const intervalId = window.setInterval(() => void refresh(), 60_000);
    return () => {
      active = false;
      window.clearInterval(intervalId);
    };
  }, []);

  return (
    <section aria-label="Provider connectivity checks" className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-white">Provider connectivity</h2>
        </div>
        <span className="text-[11px] text-slate-500">Read-only checks · refresh every 60s</span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {checks.map((check) => {
          const reachable = check.status === 'reachable';
          const unavailable = check.status === 'unavailable';
          const Icon = loading ? Loader2 : reachable ? CheckCircle2 : unavailable ? XCircle : CircleHelp;
          const label = loading
            ? 'Checking'
            : reachable
              ? 'Reachable'
              : unavailable
                ? 'Probe failed'
                : check.status === 'configured_unverified'
                  ? 'Configured · not probed'
                  : check.status === 'not_configured' ? 'Not configured' : 'Unknown';
          const color = loading
            ? 'text-slate-400'
            : reachable
              ? 'text-emerald-300'
              : unavailable
                ? 'text-amber-300'
                : 'text-cyan-300';
          return (
            <li key={check.id} className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-black/20 px-3 py-2">
              <span className="truncate text-xs text-slate-300">{check.name}</span>
              <span className={`inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold ${color}`}>
                <Icon className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} /> {label}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
