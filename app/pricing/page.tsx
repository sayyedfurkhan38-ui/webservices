'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Calculator, Clock, Sparkles } from 'lucide-react';
import SiteHeader from '@/components/SiteHeader';

const VM_SIZES = [
  { label: '1 vCPU / 2 GB', rate: 0.6 },
  { label: '2 vCPU / 4 GB', rate: 1.2 },
  { label: '4 vCPU / 8 GB', rate: 6.5 },
  { label: '8 vCPU / 16 GB', rate: 9.6 },
  { label: '16 vCPU / 32 GB', rate: 19.2 },
];

const GPU_SIZES = [
  { label: 'NVIDIA L4 24GB', rate: 89 },
  { label: 'NVIDIA H100 80GB Spot', rate: 179 },
  { label: 'NVIDIA H100 80GB On-Demand', rate: 599 },
  { label: 'RTX 4090 24GB', rate: 5.5 },
  { label: 'L40S 48GB', rate: 179 },
  { label: 'A100 80GB', rate: 349 },
];

export default function PricingPage() {
  const [vmCount, setVmCount] = useState(2);
  const [vmSize, setVmSize] = useState('4 vCPU / 8 GB');
  const [gpuCount, setGpuCount] = useState(0);
  const [gpuSize, setGpuSize] = useState('NVIDIA H100 80GB Spot');
  const result = useMemo(() => {
    const vm = (VM_SIZES.find((s) => s.label === vmSize)?.rate ?? 0) * vmCount * 730;
    const gpu = (GPU_SIZES.find((s) => s.label === gpuSize)?.rate ?? 0) * gpuCount * 730;
    return { vm, gpu, total: vm + gpu };
  }, [vmCount, vmSize, gpuCount, gpuSize]);

  const fmt = (n: number) => n.toLocaleString('en-IN', { maximumFractionDigits: 0 });

  return (
    <div className="min-h-screen bg-[#07090f] text-slate-200">
      <SiteHeader />
      <div className="mx-auto max-w-6xl px-4 pb-20 pt-28 sm:px-6">
        <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-cyan-300">
          <ArrowLeft className="h-4 w-4" /> Back to home
        </Link>
        <h1 className="mt-6 flex items-center gap-3 text-3xl font-bold tracking-tight text-white">
          <Calculator className="h-7 w-7 text-cyan-300" /> Pay-As-You-Go Calculator
        </h1>
        <p className="mt-2 max-w-2xl text-slate-400">
          Estimate compute and GPU instance charges at current console rates (730 hours/month). Provider-priced storage and CDN usage are not included.
        </p>

        <div className="mt-10 grid gap-6 lg:grid-cols-5">
          {/* Inputs */}
          <div className="space-y-6 rounded-xl border border-white/10 bg-white/[0.03] p-6 lg:col-span-3">
            <div>
              <div className="mb-3 flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Clock className="h-4 w-4 text-cyan-300" /> Virtual machines
                </label>
                <span className="text-xs text-slate-500">{vmCount} × {vmSize}</span>
              </div>
              <input
                type="range" min={0} max={20} value={vmCount}
                onChange={(e) => setVmCount(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {VM_SIZES.map((s) => (
                  <button
                    key={s.label}
                    onClick={() => setVmSize(s.label)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      vmSize === s.label
                        ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-200'
                        : 'border-white/10 text-slate-400 hover:border-white/25'
                    }`}
                  >
                    {s.label} · ₹{s.rate}/hr
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm font-semibold text-white">
                  <Sparkles className="h-4 w-4 text-violet-300" /> GPUs
                </label>
                <span className="text-xs text-slate-500">{gpuCount} × {gpuSize}</span>
              </div>
              <input
                type="range" min={0} max={8} value={gpuCount}
                onChange={(e) => setGpuCount(Number(e.target.value))}
                className="w-full accent-violet-400"
              />
              <div className="mt-3 flex flex-wrap gap-2">
                {GPU_SIZES.map((s) => (
                  <button
                    key={s.label}
                    onClick={() => setGpuSize(s.label)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      gpuSize === s.label
                        ? 'border-violet-400/60 bg-violet-400/10 text-violet-200'
                        : 'border-white/10 text-slate-400 hover:border-white/25'
                    }`}
                  >
                    {s.label} · ₹{s.rate}/hr
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* Output */}
          <div className="lg:col-span-2">
            <div className="sticky top-24 space-y-4 rounded-xl border border-cyan-400/20 bg-gradient-to-b from-cyan-400/[0.06] to-violet-500/[0.04] p-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Estimated monthly bill</div>
              <div className="text-4xl font-bold text-white">₹{fmt(result.total)}</div>
              <div className="text-sm text-slate-400">Compute and GPU only</div>
              <div className="space-y-2 border-t border-white/10 pt-4 text-[13px]">
                {[
                  ['Compute VMs', result.vm],
                  ['GPUs', result.gpu],
                ].map(([label, val]) => (
                  <div key={label as string} className="flex justify-between text-slate-400">
                    <span>{label}</span>
                    <span className="font-mono text-slate-200">₹{fmt(val as number)}</span>
                  </div>
                ))}
              </div>
              <Link
                href="/console"
                className="block rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 py-2.5 text-center text-sm font-semibold text-[#04121a] hover:brightness-110"
              >
                Start Free PoC
              </Link>
              <p className="text-center text-[11px] text-slate-600">
                Estimates only. Billed from your prepaid wallet.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
