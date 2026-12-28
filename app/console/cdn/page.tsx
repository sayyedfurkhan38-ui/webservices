'use client';

import { useState } from 'react';
import { Globe, Loader2, Plus, Trash2, Zap } from 'lucide-react';
import { isConfirmedBunnyZone } from '@/lib/cdnPurge';
import { useConsoleData } from '@/hooks/useConsoleData';
import ResourceActionsMenu from '@/components/ResourceActionsMenu';

const POP_LOCATIONS = [
  'Mumbai', 'Delhi NCR', 'Chennai', 'Singapore', 'Tokyo', 'Sydney',
  'Frankfurt', 'London', 'Ashburn', 'São Paulo', 'Dubai', 'Johannesburg',
];

export default function CdnPage() {
  const { resources, refresh } = useConsoleData(5000);
  const [name, setName] = useState('');
  const [origin, setOrigin] = useState('');
  const [testMode, setTestMode] = useState(false);
  const [creating, setCreating] = useState(false);
  const [purgingId, setPurgingId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const zones = resources.filter((r) => r.kind === 'cdn');

  const create = async () => {
    setCreating(true);
    setMessage(null);
    try {
      const res = await fetch('/api/cdn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, origin, test_mode: testMode }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: json.error || `Pull zone creation failed (${res.status})` });
      } else {
        setMessage({
          ok: true,
          text: json.resource?.external_id?.startsWith('cws-cdn-')
            ? `Sandbox CDN zone "${json.resource.name}" provisioned for origin ${origin} (₹0/hr test mode).`
            : `CDN zone "${json.resource.name}" provisioned for origin ${origin}.`,
        });
        setName('');
        setOrigin('');
        await refresh();
      }
    } catch {
      setMessage({ ok: false, text: 'Network error — could not reach the CDN API.' });
    } finally {
      setCreating(false);
    }
  };

  const purgeCache = async (id: string, zoneName: string) => {
    if (purgingId || !window.confirm('Clear all cached content for "' + zoneName + '"? This can increase traffic to your origin.')) return;
    setPurgingId(id);
    setMessage(null);
    try {
      const response = await fetch('/api/cdn/' + encodeURIComponent(id) + '/purge', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'all' }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.acknowledged !== true) throw new Error(result?.error || 'Cache purge was not confirmed.');
      setMessage({ ok: true, text: 'Bunny confirmed the cache purge for "' + zoneName + '".' });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Cache purge was not confirmed.' });
    } finally {
      setPurgingId(null);
    }
  };

  const remove = async (id: string, zoneName: string) => {
    if (!confirm(`Delete pull zone "${zoneName}"?`)) return;
    try {
      const res = await fetch(`/api/cdn?id=${id}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Pull zone deletion failed (${res.status})`);
      await refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not delete the pull zone.' });
    }
  };

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-8">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white">
          <Globe className="h-6 w-6 text-cyan-300" /> VPC, CloudFront CDN & Route 53 DNS
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Anycast edge network · Pull zones, load balancers & firewall · ₹3.90/GB CDN delivery · ₹0 S3 egress
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 lg:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">Pull zone name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="my-site-assets"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none"
          />

          <label className="mb-1.5 mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-500">
            Origin URL
          </label>
          <input
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="origin.example.com"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none"
          />

          <label className="mt-4 flex cursor-pointer items-center gap-2.5 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-2.5 text-xs text-slate-300">
            <input
              type="checkbox"
              checked={testMode}
              onChange={(e) => setTestMode(e.target.checked)}
              className="h-4 w-4 rounded border-white/20 bg-white/5 text-cyan-400 focus:ring-cyan-400"
            />
            <span>Sandbox Test-Launch (₹0/hr, no wallet charge)</span>
          </label>

          <button
            onClick={create}
            disabled={creating || !name.trim() || !origin.trim()}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 py-3 text-sm font-semibold text-[#04121a] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {creating ? 'Creating…' : testMode ? 'Create sandbox pull zone' : 'Create pull zone'}
          </button>

          {message && (
            <p className={`mt-3 break-words rounded-lg border px-3 py-2 text-[13px] ${
              message.ok
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                : 'border-red-400/30 bg-red-400/10 text-red-300'
            }`}>
              {message.text}
            </p>
          )}

          <div className="mt-6 border-t border-white/10 pt-4">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Edge network — 14 PoPs
            </div>
            <div className="flex flex-wrap gap-1.5">
              {POP_LOCATIONS.map((city) => (
                <span key={city} className="rounded-full border border-white/10 px-2.5 py-1 text-[11px] text-slate-400">
                  {city}
                </span>
              ))}
            </div>
          </div>
        </div>

        <div className="lg:col-span-3">
          <h2 className="mb-3 text-lg font-semibold text-white">Your pull zones</h2>
          <div className="space-y-3">
            {zones.length === 0 && (
              <div className="rounded-xl border border-white/10 p-10 text-center text-slate-500">
                No pull zones yet — accelerate your first site above.
              </div>
            )}
            {zones.map((z) => (
              <div
                key={z.id}
                className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-cyan-400/30"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400/20 to-sky-500/20">
                  <Zap className="h-5 w-5 text-cyan-300" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-white">{z.name}</div>
                  <div className="truncate text-[12px] text-slate-500">{z.status_detail}</div>
                  <div className="truncate text-[11px] text-cyan-300/80">
                    Zone ID: {z.id}
                  </div>
                </div>
                <span className="hidden rounded-full bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 sm:block">
                  {z.external_id?.startsWith('cws-cdn-') ? 'Local record' : z.external_id && /^[1-9]\d*$/.test(z.external_id) ? 'Provider record' : 'Unverified'}
                </span>
                {isConfirmedBunnyZone(z) && (
                  <button type="button" disabled={purgingId !== null} onClick={() => void purgeCache(z.id, z.name)}
                    className="rounded-lg border border-white/10 px-2 py-1.5 text-xs text-slate-200 hover:border-cyan-400/60 disabled:opacity-50">
                    {purgingId === z.id ? 'Purging…' : 'Purge cache'}
                  </button>
                )}
                <ResourceActionsMenu resource={z} onChanged={() => void refresh()} />
                <button
                  onClick={() => remove(z.id, z.name)}
                  className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-400/10 hover:text-red-400"
                  title="Delete pull zone"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
