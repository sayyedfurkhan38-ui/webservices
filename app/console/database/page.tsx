'use client';

import { useState } from 'react';
import { Database, Loader2, Plus, Trash2 } from 'lucide-react';
import { useConsoleData } from '@/hooks/useConsoleData';
import ResourceActionsMenu from '@/components/ResourceActionsMenu';

type ManagedKind = 'database' | 'vector' | 'cache';

export default function DatabasePage() {
  const { resources, refresh } = useConsoleData(5000);
  const [kind, setKind] = useState<ManagedKind>('database');
  const [name, setName] = useState('');
  const [region, setRegion] = useState('aws-ap-southeast-1');
  const [testMode, setTestMode] = useState(true);
  const [creating, setCreating] = useState(false);
  const [connectionUri, setConnectionUri] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const managedResources = resources.filter((resource) => resource.kind === 'database' || resource.kind === 'cache');

  const create = async () => {
    setCreating(true);
    setMessage(null);
    setConnectionUri('');
    try {
      const endpoint = kind === 'cache' ? '/api/cache' : '/api/database';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          region,
          ...(kind === 'vector' ? { engine: 'vector' } : {}),
          test_mode: testMode,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Resource creation failed (${response.status}).`);
      setConnectionUri(result.connection_uri || '');
      const label = kind === 'vector' ? 'Vector DB (pgvector)' : kind === 'database' ? 'PostgreSQL database' : 'Redis cache';
      setMessage({ ok: true, text: testMode ? `${label} simulated locally (₹0/hr). No provider connection was created.` : `${label} created. Save the connection URI now.` });
      setName('');
      await refresh();
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Resource creation failed.' });
    } finally {
      setCreating(false);
    }
  };

  const remove = async (id: string, resourceName: string, resourceKind: 'database' | 'cache') => {
    if (!window.confirm(`Delete "${resourceName}"? This also deletes its managed data service.`)) return;
    setMessage(null);
    const response = await fetch(`/api/${resourceKind}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (response.ok) await refresh();
    else {
      const result = await response.json().catch(() => ({}));
      setMessage({ ok: false, text: result.error || 'Could not delete the resource.' });
    }
  };

  const regions = kind === 'cache'
    ? [
      ['us-east-1', 'Virginia'],
      ['us-west-1', 'California'],
      ['eu-west-1', 'Ireland'],
      ['eu-central-1', 'Frankfurt'],
      ['ap-southeast-1', 'Singapore'],
      ['ap-southeast-2', 'Sydney'],
    ]
    : [
      ['aws-ap-southeast-1', 'Singapore'],
      ['aws-ap-southeast-2', 'Sydney'],
      ['aws-us-east-1', 'Virginia'],
      ['aws-us-west-2', 'Oregon'],
      ['aws-eu-central-1', 'Frankfurt'],
    ];

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-white">RDS &amp; Managed Databases</h1>
        <p className="mt-1 text-sm text-slate-500">CWS Managed SQL &amp; Cache Engine · PostgreSQL 16, Vector DB (pgvector), and TLS Redis.</p>
      </header>

      <div className="grid gap-6 xl:grid-cols-5">
        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-6 xl:col-span-2">
          <div className="mb-5 grid grid-cols-3 gap-2">
            {([
              ['database', 'PostgreSQL'],
              ['vector', 'Vector DB'],
              ['cache', 'Redis'],
            ] as const).map(([option, label]) => (
              <button
                key={option}
                type="button"
                onClick={() => { setKind(option); setRegion(option === 'cache' ? 'us-east-1' : 'aws-ap-southeast-1'); setConnectionUri(''); }}
                className={`rounded-lg border px-2.5 py-2.5 text-xs font-semibold ${kind === option ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-200' : 'border-white/10 text-slate-400 hover:border-white/25'}`}
              >
                {label}
              </button>
            ))}
          </div>

          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">Instance name</label>
          <input value={name} onChange={(event) => setName(event.target.value)} placeholder={kind === 'cache' ? 'session-cache' : kind === 'vector' ? 'embeddings-db' : 'app-production'} maxLength={40}
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none" />

          <label className="mb-1.5 mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-500">Region</label>
          <select value={region} onChange={(event) => setRegion(event.target.value)}
            className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white focus:border-cyan-400/50 focus:outline-none">
            {regions.map(([value, label]) => <option key={value} value={value} className="bg-[#0a0d16]">{label}</option>)}
          </select>

          <label className="mt-4 flex items-center gap-2 rounded-lg border border-white/10 bg-black/20 px-3 py-2.5 text-xs text-slate-300">
            <input type="checkbox" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} className="accent-cyan-400" />
            Sandbox Test-Launch (₹0/hr · bypasses wallet check)
          </label>

          <button type="button" onClick={create} disabled={creating || !name.trim()}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 py-3 text-sm font-semibold text-[#04121a] disabled:cursor-not-allowed disabled:opacity-50">
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {creating ? 'Provisioning…' : `Create ${kind === 'vector' ? 'Vector DB' : kind === 'database' ? 'PostgreSQL' : 'Redis Cache'}`}
          </button>

          {message && <p role={message.ok ? 'status' : 'alert'} className={`mt-3 rounded-lg border px-3 py-2 text-[13px] ${message.ok ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>{message.text}</p>}
          {connectionUri && (
            <div className="mt-3 rounded-lg border border-cyan-400/30 bg-cyan-400/[0.06] p-3">
              <label htmlFor="connection-uri" className="block text-xs font-semibold text-cyan-200">Connection URI</label>
              <textarea id="connection-uri" readOnly value={connectionUri} rows={3} onFocus={(event) => event.currentTarget.select()}
                className="mt-2 w-full resize-y break-all rounded bg-black/20 p-2 font-mono text-xs text-slate-200 focus:outline-none" />
            </div>
          )}
        </section>

        <section className="xl:col-span-3">
          <h2 className="mb-3 text-lg font-semibold text-white">Managed data resources</h2>
          <div className="space-y-3">
            {managedResources.length === 0 && <div className="rounded-xl border border-white/10 p-10 text-center text-slate-500">No managed databases or cache instances yet.</div>}
            {managedResources.map((resource) => (
              <div key={resource.id} className="flex items-center gap-4 rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-cyan-400/10"><Database className="h-5 w-5 text-cyan-300" /></span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-white">{resource.name}</div>
                  <div className="truncate text-xs text-slate-500">{resource.size} · {resource.region}</div>
                  <div className="truncate text-xs text-slate-500">{resource.status_detail}</div>
                </div>
                <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-[11px] text-emerald-300">{resource.status}</span>
                <ResourceActionsMenu resource={resource} onChanged={() => void refresh()} />
                <button type="button" onClick={() => remove(resource.id, resource.name, resource.kind === 'database' ? 'database' : 'cache')} aria-label={`Delete ${resource.name}`}
                  className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-400/10 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
