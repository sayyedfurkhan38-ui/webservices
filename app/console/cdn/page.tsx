'use client';

import { useState } from 'react';
import { Globe, Loader2, Lock, Plus, RefreshCw, ShieldCheck, Trash2, Zap } from 'lucide-react';
import { useConsoleData } from '@/hooks/useConsoleData';
import ResourceActionsMenu from '@/components/ResourceActionsMenu';
import CloudflareDnsPanel from '@/components/CloudflareDnsPanel';

interface ProviderZoneInfo {
  id: string;
  name: string;
  originUrl: string;
  hostnames: string[];
  enabled: boolean;
}

const POP_LOCATIONS = [
  'Mumbai', 'Delhi NCR', 'Chennai', 'Singapore', 'Tokyo', 'Sydney',
  'Frankfurt', 'London', 'Ashburn', 'São Paulo', 'Dubai', 'Johannesburg',
];

export default function CdnPage() {
  const { resources, refresh } = useConsoleData(10000);
  const [name, setName] = useState('');
  const [origin, setOrigin] = useState('');
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [hostnameInputs, setHostnameInputs] = useState<Record<string, string>>({});
  const [inspected, setInspected] = useState<Record<string, ProviderZoneInfo>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const zones = resources.filter((r) => r.kind === 'cdn');

  const create = async () => {
    setCreating(true);
    setMessage(null);
    try {
      const res = await fetch('/api/cdn', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, origin }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: json.error || `Pull zone creation failed (${res.status})` });
      } else {
        setMessage({
          ok: true,
          text: `CWS Edge CDN pull zone "${json.resource.name}" provisioned for origin ${origin}.`,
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

  const remove = async (id: string, zoneName: string) => {
    setBusyId(id);
    setMessage(null);
    try {
      const res = await fetch(`/api/cdn?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || `Pull zone deletion failed (${res.status})`);
      setConfirmDeleteId(null);
      setMessage({ ok: true, text: `Deleted pull zone "${zoneName}" from CWS Global Edge CDN.` });
      await refresh();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not delete the pull zone.' });
    } finally {
      setBusyId(null);
    }
  };

  const patchZone = async (
    id: string,
    payload: Record<string, unknown>,
    successMessage: (json: Record<string, unknown>) => string
  ) => {
    setBusyId(id);
    setMessage(null);
    try {
      const res = await fetch('/api/cdn', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, ...payload }),
      });
      const json = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (!res.ok) {
        throw new Error(typeof json.error === 'string' ? json.error : `CDN action failed (${res.status})`);
      }
      if (json.provider_zone && typeof json.provider_zone === 'object') {
        setInspected((prev) => ({ ...prev, [id]: json.provider_zone as ProviderZoneInfo }));
      }
      setMessage({ ok: true, text: successMessage(json) });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not update pull zone.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-8">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white">
          <Globe className="h-6 w-6 text-cyan-300" /> CDN, Custom Hostnames &amp; SSL
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          CWS Global Edge CDN · Create, inspect, cache purge, custom hostname, free SSL, and Force SSL controls.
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
            Origin URL / Hostname
          </label>
          <input
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="origin.yourdomain.com"
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none"
          />

          <button
            onClick={() => void create()}
            disabled={creating || !name.trim() || !origin.trim()}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 py-3 text-sm font-semibold text-[#04121a] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {creating ? 'Provisioning…' : 'Create pull zone'}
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
              Global Edge PoP Regions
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
          <div className="space-y-4">
            {zones.length === 0 && (
              <div className="rounded-xl border border-white/10 p-10 text-center text-slate-500">
                No pull zones yet — create your first edge zone above once the CDN connector is configured.
              </div>
            )}
            {zones.map((z) => {
              const hostValue = hostnameInputs[z.id] || '';
              const detail = inspected[z.id];
              const isBusy = busyId === z.id;
              return (
                <div
                  key={z.id}
                  className="rounded-xl border border-white/10 bg-white/[0.03] p-4 transition-colors hover:border-cyan-400/30"
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400/20 to-sky-500/20">
                      <Zap className="h-5 w-5 text-cyan-300" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white">{z.name}</div>
                      <div className="truncate text-[12px] text-slate-500">{z.status_detail}</div>
                      <div className="truncate text-[11px] text-cyan-300/80">
                        Local ID: {z.id} {z.external_id ? `· Edge ID: ${z.external_id}` : ''}
                      </div>
                    </div>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                      z.status === 'running' ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-300'
                    }`}>
                      {z.status}
                    </span>
                    <button
                      disabled={isBusy}
                      onClick={() => void patchZone(z.id, { action: 'inspect' }, () => `Fetched live edge config for "${z.name}".`)}
                      className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-cyan-400/40 disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${isBusy ? 'animate-spin' : ''}`} /> Inspect
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={() => void patchZone(z.id, { action: 'purge' }, () => `Cache purge requested for "${z.name}".`)}
                      className="rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 hover:border-cyan-400/40 hover:bg-cyan-400/10 disabled:opacity-50"
                    >
                      Purge
                    </button>
                    <ResourceActionsMenu resource={z} onChanged={() => void refresh()} />
                    {confirmDeleteId === z.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          disabled={isBusy}
                          onClick={() => void remove(z.id, z.name)}
                          className="rounded-md bg-red-500 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-400 disabled:opacity-50"
                        >
                          Confirm Delete
                        </button>
                        <button
                          onClick={() => setConfirmDeleteId(null)}
                          className="rounded-md border border-white/10 px-2 py-1 text-[11px] text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => setConfirmDeleteId(z.id)}
                        className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-400/10 hover:text-red-400"
                        title="Delete pull zone"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <div className="mt-4 flex flex-col gap-2 border-t border-white/10 pt-3 sm:flex-row sm:items-center">
                    <input
                      value={hostValue}
                      onChange={(e) => setHostnameInputs((prev) => ({ ...prev, [z.id]: e.target.value }))}
                      placeholder="cdn.yourdomain.com"
                      className="flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none"
                    />
                    <button
                      disabled={isBusy || !hostValue.trim()}
                      onClick={() => void patchZone(z.id, { action: 'add_hostname', hostname: hostValue.trim() }, () => `Added custom hostname "${hostValue.trim()}" to "${z.name}".`)}
                      className="rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-cyan-400/40 disabled:opacity-50"
                    >
                      Add Hostname
                    </button>
                    <button
                      disabled={isBusy || !hostValue.trim()}
                      onClick={() => void patchZone(z.id, { action: 'enable_ssl', hostname: hostValue.trim() }, () => `Requested free SSL certificate for "${hostValue.trim()}".`)}
                      className="inline-flex items-center justify-center gap-1 rounded-md border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-400/20 disabled:opacity-50"
                    >
                      <ShieldCheck className="h-3 w-3" /> Enable Free SSL
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={() => void patchZone(z.id, { action: 'update_config', force_ssl: true }, () => `Force SSL enabled on "${z.name}".`)}
                      className="inline-flex items-center justify-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] font-medium text-slate-200 hover:border-cyan-400/40 disabled:opacity-50"
                    >
                      <Lock className="h-3 w-3" /> Force SSL
                    </button>
                  </div>

                  {detail && (
                    <div className="mt-3 rounded-lg border border-cyan-400/20 bg-cyan-950/20 px-3 py-2 text-[11px] text-slate-300">
                      <div>Origin: <span className="font-mono text-white">{detail.originUrl || '—'}</span> · Enabled: {String(detail.enabled)}</div>
                      <div className="mt-1">
                        Hostnames: {detail.hostnames.length > 0 ? detail.hostnames.join(', ') : 'None returned'}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <CloudflareDnsPanel />
    </div>
  );
}
