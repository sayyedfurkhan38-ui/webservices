'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Calculator, Clock, Sparkles } from 'lucide-react';
import SiteHeader from '@/components/SiteHeader';
import { GPU_HOURLY_RATES, GST_RATE, VM_HOURLY_RATES } from '@/lib/pricing';

const VM_SIZES = [
  { label: '1 vCPU / 2 GB', rate: VM_HOURLY_RATES['1 vCPU / 2 GB'] },
  { label: '2 vCPU / 4 GB', rate: VM_HOURLY_RATES['2 vCPU / 4 GB'] },
  { label: '4 vCPU / 8 GB', rate: VM_HOURLY_RATES['4 vCPU / 8 GB'] },
  { label: '8 vCPU / 16 GB', rate: VM_HOURLY_RATES['8 vCPU / 16 GB'] },
  { label: '16 vCPU / 32 GB', rate: VM_HOURLY_RATES['16 vCPU / 32 GB'] },
];

const GPU_SIZES = [
  { label: 'NVIDIA L4 24GB', rate: GPU_HOURLY_RATES['NVIDIA L4 24GB'] },
  { label: 'NVIDIA H100 80GB Spot', rate: GPU_HOURLY_RATES['NVIDIA H100 80GB Spot'] },
  { label: 'NVIDIA H100 80GB On-Demand', rate: GPU_HOURLY_RATES['NVIDIA H100 80GB On-Demand'] },
  { label: 'RTX 4090 24GB', rate: GPU_HOURLY_RATES['RTX 4090 24GB'] },
  { label: 'L40S 48GB', rate: GPU_HOURLY_RATES['L40S 48GB'] },
  { label: 'A100 80GB', rate: GPU_HOURLY_RATES['A100 80GB'] },
];

export default function PricingPage() {
  const [vmCount, setVmCount] = useState(1);
  const [vmSize, setVmSize] = useState('4 vCPU / 8 GB');
  const [gpuCount, setGpuCount] = useState(0);
  const [gpuSize, setGpuSize] = useState('NVIDIA L4 24GB');
  const result = useMemo(() => {
    const vm = (VM_SIZES.find((s) => s.label === vmSize)?.rate ?? 0) * vmCount * 730;
    const gpu = (GPU_SIZES.find((s) => s.label === gpuSize)?.rate ?? 0) * gpuCount * 730;
    const subtotal = vm + gpu;
    const gst = subtotal * GST_RATE;
    return { vm, gpu, subtotal, gst, total: subtotal + gst };
  }, [vmCount, vmSize, gpuCount, gpuSize]);

  const fmt = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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
          Estimate CrunchWebServices compute and GPU charges (730 hours/month) including 18% GST. Storage, CDN, and AI token usage are metered separately.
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
                    {s.label} · ₹{s.rate.toFixed(2)}/hr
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
                    {s.label} · ₹{s.rate.toFixed(2)}/hr
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* Output */}
          <div className="lg:col-span-2">
            <div className="sticky top-24 space-y-4 rounded-xl border border-cyan-400/20 bg-gradient-to-b from-cyan-400/[0.06] to-violet-500/[0.04] p-6">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Estimated monthly total (incl. 18% GST)</div>
              <div className="text-4xl font-bold text-white">₹{fmt(result.total)}</div>
              <div className="text-sm text-slate-400">Base compute &amp; GPU + 18% GST</div>
              <div className="space-y-2 border-t border-white/10 pt-4 text-[13px]">
                {[
                  ['Compute VMs (base)', result.vm],
                  ['GPUs (base)', result.gpu],
                  ['Subtotal', result.subtotal],
                  ['GST (18%)', result.gst],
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
                Open Management Console
              </Link>
              <Link
                href="/services"
                className="block rounded-lg border border-white/15 py-2 text-center text-xs font-semibold text-slate-300 hover:border-cyan-400/40 hover:text-white"
              >
                View All 187 Service Rates (+18% GST)
              </Link>
              <p className="text-center text-[11px] text-slate-500">
                Billed only for active provisioned resources from your prepaid wallet.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
