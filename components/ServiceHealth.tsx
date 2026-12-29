'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, CircleHelp, Loader2, XCircle } from 'lucide-react';

type CheckStatus = 'operational' | 'unavailable' | 'not_configured';
type ServiceCheck = { id: string; name: string; status: CheckStatus };

const INITIAL_CHECKS: ServiceCheck[] = [
  { id: 'compute', name: 'CWS Compute & GPU Fabric', status: 'not_configured' },
  { id: 'storage', name: 'CWS S3 Object Storage Core', status: 'not_configured' },
  { id: 'cdn', name: 'CWS Global Edge CDN', status: 'not_configured' },
  { id: 'ai', name: 'CWS AI Inference Engine', status: 'not_configured' },
  { id: 'managed-sql', name: 'CWS Managed SQL Engine', status: 'not_configured' },
  { id: 'managed-cache', name: 'CWS Managed Cache Engine', status: 'not_configured' },
  { id: 'messaging', name: 'CWS Enterprise Messaging', status: 'not_configured' },
  { id: 'payments', name: 'CWS Wallet Payments', status: 'not_configured' },
  { id: 'control-plane', name: 'CWS Control Plane & DB', status: 'not_configured' },
];

export default function ServiceHealth() {
  const [checks, setChecks] = useState<ServiceCheck[]>(INITIAL_CHECKS);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await fetch('/api/health-check', { cache: 'no-store' });
        if (!response.ok) return;
        const result = await response.json() as { checks?: ServiceCheck[] };
        if (active && Array.isArray(result.checks)) setChecks(result.checks);
      } catch {
        // Keep last state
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
    <section aria-label="Live CloudWatch service health" className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <h2 className="text-sm font-semibold text-white">CloudWatch Live Service Health</h2>
        </div>
        <span className="text-[11px] text-slate-500">Auto-refreshes every 60s</span>
      </div>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {checks.map((check) => {
          const operational = check.status === 'operational';
          const unavailable = check.status === 'unavailable';
          const Icon = loading ? Loader2 : operational ? CheckCircle2 : unavailable ? XCircle : CircleHelp;
          const label = loading
            ? 'Checking'
            : operational
              ? 'Operational'
              : unavailable
                ? 'Degraded'
                : 'Not Configured';
          const color = loading
            ? 'text-slate-400'
            : operational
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
