'use client';

import { useState } from 'react';
import { Cpu, Loader2, Plus, Zap } from 'lucide-react';
import { useConsoleData } from '@/hooks/useConsoleData';
import ResourceActionsMenu from '@/components/ResourceActionsMenu';

const VM_SIZES = ['4 vCPU / 8 GB', '1 vCPU / 2 GB', '2 vCPU / 4 GB', '8 vCPU / 16 GB', '16 vCPU / 32 GB'];
const VM_RATES: Record<string, number> = {
  '1 vCPU / 2 GB': 0.6, '2 vCPU / 4 GB': 1.2, '4 vCPU / 8 GB': 6.5, '8 vCPU / 16 GB': 9.6, '16 vCPU / 32 GB': 19.2,
};
const GPU_SIZES = ['NVIDIA L4 24GB', 'NVIDIA H100 80GB Spot', 'NVIDIA H100 80GB On-Demand', 'A100 80GB', 'L40S 48GB', 'RTX 4090 24GB'];
const GPU_RATES: Record<string, number> = {
  'NVIDIA L4 24GB': 85.0,
  'NVIDIA H100 80GB Spot': 149.0,
  'NVIDIA H100 80GB On-Demand': 499.0,
  'A100 80GB': 28.0,
  'L40S 48GB': 12.0,
  'RTX 4090 24GB': 5.5,
};
const REGIONS = ['ap-south-1 (Mumbai)', 'ap-south-2 (Hyderabad)', 'ap-southeast-1 (Singapore)', 'us-east-1 (Virginia)'];

export default function ComputePage() {
  const { resources, refresh, wallet } = useConsoleData(5000);
  const [type, setType] = useState<'vm' | 'gpu'>('vm');
  const [name, setName] = useState('');
  const [size, setSize] = useState(VM_SIZES[0]);
  const [region, setRegion] = useState(REGIONS[0]);
  const [testMode, setTestMode] = useState(true);
  const [launching, setLaunching] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const computeResources = resources.filter((r) => r.kind === 'compute' || r.kind === 'gpu');
  const sizes = type === 'vm' ? VM_SIZES : GPU_SIZES;
  const rates = type === 'vm' ? VM_RATES : GPU_RATES;
  const hourly = testMode ? 0 : (rates[size] ?? 0);

  const launch = async () => {
    const trimmedName = name.trim();
    if (!/^[a-zA-Z0-9._-]{3,40}$/.test(trimmedName)) {
      setMessage({ ok: false, text: 'Name must be 3–40 characters using only letters, numbers, dots, dashes, or underscores.' });
      return;
    }
    setLaunching(true);
    setMessage(null);
    try {
      const res = await fetch('/api/compute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          type,
          size,
          region: region.split(' ')[0],
          test_mode: testMode,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: json.error || `Launch failed (${res.status})` });
      } else {
        setMessage({
          ok: true,
          text: `${json.resource.name} launched${testMode ? ' in Sandbox mode (₹0/hr)' : ' — first hour billed to wallet'}.`,
        });
        setName('');
        await refresh();
      }
    } catch {
      setMessage({ ok: false, text: 'Network error — could not reach the compute API.' });
    } finally {
      setLaunching(false);
    }
  };

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-white">EC2 &amp; GPU Compute</h1>
        <p className="mt-1 text-sm text-slate-500">
          CWS Compute &amp; GPU Fabric · Virtual machines from ₹0.60/hr · L4 GPU ₹85/hr · H100 Spot ₹149/hr
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 lg:col-span-2">
          <div className="mb-5 grid grid-cols-2 gap-2">
            {(['vm', 'gpu'] as const).map((t) => (
              <button
                key={t}
                onClick={() => { setType(t); setSize(t === 'vm' ? VM_SIZES[0] : GPU_SIZES[0]); }}
                className={`rounded-lg border px-4 py-2.5 text-sm font-semibold transition-colors ${
                  type === t
                    ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-200'
                    : 'border-white/10 text-slate-400 hover:border-white/25'
                }`}
              >
                {t === 'vm' ? 'Compute Instance' : 'GPU Instance'}
              </button>
            ))}
          </div>

          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="web-prod-02"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none"
          />

          <label className="mb-1.5 mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-500">
            {type === 'vm' ? 'Plan' : 'GPU'}
          </label>
          <div className="grid gap-2">
            {sizes.map((s) => (
              <button
                key={s}
                onClick={() => setSize(s)}
                className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-sm transition-colors ${
                  size === s
                    ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-100'
                    : 'border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                <span className="font-medium">{s}</span>
                <span className="font-mono text-[13px] text-emerald-400">₹{rates[s]}/hr</span>
              </button>
            ))}
          </div>

          <label className="mb-1.5 mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-500">Region</label>
          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white focus:border-cyan-400/50 focus:outline-none"
          >
            {REGIONS.map((r) => (
              <option key={r} value={r} className="bg-[#0a0d16]">{r}</option>
            ))}
          </select>

          <label className="mt-4 flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-xs text-slate-300">
            <input type="checkbox" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} className="accent-cyan-400" />
            Sandbox Test-Launch (₹0/hr · bypasses wallet check)
          </label>

          <div className="mt-4 flex items-center justify-between rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-sm">
            <span className="text-slate-400">First hour charge</span>
            <span className="font-mono font-semibold text-emerald-400">₹{hourly.toFixed(2)}</span>
          </div>

          <button
            onClick={launch}
            disabled={launching || !name.trim()}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 py-3 text-sm font-semibold text-[#04121a] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {launching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {launching ? 'Provisioning…' : `Launch ${type === 'vm' ? 'Compute' : 'GPU'}`}
          </button>

          {message && (
            <p className={`mt-3 rounded-lg border px-3 py-2 text-[13px] ${
              message.ok
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
            }`}>
              {message.text}
            </p>
          )}
          <p className="mt-3 text-center text-[11px] text-slate-600">
            Wallet balance ₹{(wallet?.balance ?? 0).toFixed(2)} · Start, Stop, Reboot &amp; Terminate available
          </p>
        </div>

        <div className="lg:col-span-3">
          <h2 className="mb-3 text-lg font-semibold text-white">Your instances</h2>
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-sm">
              <thead className="bg-white/[0.04] text-left text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Instance</th>
                  <th className="px-4 py-3 font-medium">Plan</th>
                  <th className="hidden px-4 py-3 font-medium md:table-cell">Detail</th>
                  <th className="px-4 py-3 text-right font-medium">Rate</th>
                  <th className="px-4 py-3 text-right font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {computeResources.length === 0 && (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-slate-500">No instances yet. Launch one on the left.</td></tr>
                )}
                {computeResources.map((r) => (
                  <tr key={r.id} className="transition-colors hover:bg-white/[0.03]">
                    <td className="px-4 py-3 font-medium text-slate-200">
                      <span className="flex items-center gap-2">
                        {r.kind === 'gpu' ? <Zap className="h-3.5 w-3.5 text-violet-300" /> : <Cpu className="h-3.5 w-3.5 text-cyan-300" />}
                        {r.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-400">{r.size}</td>
                    <td className="hidden px-4 py-3 text-[12px] text-slate-500 md:table-cell">{r.status_detail}</td>
                    <td className="px-4 py-3 text-right font-mono text-[13px] text-slate-300">₹{r.hourly_rate.toFixed(2)}/hr</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        r.status === 'running' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-300'
                      }`}>
                        {r.status}
                      </span>
                    </td>
                    <td className="px-4 py-2 text-right"><ResourceActionsMenu resource={r} onChanged={() => void refresh()} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
