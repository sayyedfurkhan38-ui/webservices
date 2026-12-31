'use client';

import { useState } from 'react';
import { Activity, Database, GitBranch, Loader2, Plus, Trash2 } from 'lucide-react';
import { useConsoleData } from '@/hooks/useConsoleData';
import ResourceActionsMenu from '@/components/ResourceActionsMenu';

type ManagedKind = 'database' | 'vector' | 'cache';

interface BranchSummary {
  id: string;
  name: string;
  primary: boolean;
  current_state: string;
}

interface DatabaseUsagePayload {
  kind: 'database';
  consumption: {
    compute_cu_hours: number;
    storage_gb: number;
    written_data_bytes: number;
    consumption_period_start?: string;
    consumption_period_end?: string;
  };
  cost: {
    compute_cost_inr: number;
    storage_cost_inr: number;
    subtotal_inr: number;
    gst_inr: number;
    total_incl_gst_inr: number;
  };
}

interface CacheUsagePayload {
  kind: 'cache';
  stats: {
    total_monthly_requests: number;
    total_monthly_read_requests: number;
    total_monthly_write_requests: number;
    current_storage_bytes: number;
    current_connections: number;
  };
  cost: {
    estimated_base_exact_inr: number;
    estimated_base_inr: number;
    estimated_gst_inr: number;
    estimated_total_inr: number;
  };
}

type ResourceUsagePayload = DatabaseUsagePayload | CacheUsagePayload;

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** idx).toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}

export default function DatabasePage() {
  const { resources, refresh } = useConsoleData(10000);
  const [kind, setKind] = useState<ManagedKind>('database');
  const [name, setName] = useState('');
  const [region, setRegion] = useState('aws-ap-southeast-1');
  const [creating, setCreating] = useState(false);
  const [connectionUri, setConnectionUri] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [branchesByDb, setBranchesByDb] = useState<Record<string, BranchSummary[]>>({});
  const [branchInputs, setBranchInputs] = useState<Record<string, string>>({});
  const [usageById, setUsageById] = useState<Record<string, ResourceUsagePayload>>({});
  const [busyDbId, setBusyDbId] = useState<string | null>(null);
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
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Resource creation failed (${response.status}).`);
      setConnectionUri(result.connection_uri || '');
      const label = kind === 'vector' ? 'CWS Vector DB (pgvector-ready)' : kind === 'database' ? 'CWS Managed PostgreSQL database' : 'CWS Managed Redis cache';
      setMessage({ ok: true, text: result.note ? `${label} created. ${result.note}` : `${label} created. Save the connection URI now.` });
      setName('');
      await refresh();
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Resource creation failed.' });
    } finally {
      setCreating(false);
    }
  };

  const remove = async (id: string, resourceName: string, resourceKind: 'database' | 'cache') => {
    setBusyDbId(id);
    setMessage(null);
    try {
      const response = await fetch(`/api/${resourceKind}?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || `Delete failed (${response.status}).`);
      setConfirmDeleteId(null);
      setMessage({ ok: true, text: `Deleted "${resourceName}" from upstream provider.` });
      await refresh();
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Delete failed.' });
    } finally {
      setBusyDbId(null);
    }
  };

  const loadBranches = async (resourceId: string) => {
    setBusyDbId(resourceId);
    setMessage(null);
    try {
      const res = await fetch(`/api/database/branches?database_id=${encodeURIComponent(resourceId)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to load branches (${res.status}).`);
      setBranchesByDb((prev) => ({ ...prev, [resourceId]: Array.isArray(data.branches) ? data.branches : [] }));
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Could not load branches.' });
    } finally {
      setBusyDbId(null);
    }
  };

  const createBranch = async (resourceId: string) => {
    const branchName = (branchInputs[resourceId] || '').trim();
    if (!branchName) return;
    setBusyDbId(resourceId);
    setMessage(null);
    try {
      const res = await fetch('/api/database/branches', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ database_id: resourceId, name: branchName }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Branch creation failed (${res.status}).`);
      setBranchInputs((prev) => ({ ...prev, [resourceId]: '' }));
      setMessage({ ok: true, text: `Created database branch "${branchName}".` });
      await loadBranches(resourceId);
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Could not create branch.' });
    } finally {
      setBusyDbId(null);
    }
  };

  const deleteBranch = async (resourceId: string, branchId: string, branchName: string) => {
    setBusyDbId(resourceId);
    setMessage(null);
    try {
      const res = await fetch(`/api/database/branches?database_id=${encodeURIComponent(resourceId)}&branch_id=${encodeURIComponent(branchId)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Branch delete failed (${res.status}).`);
      setMessage({ ok: true, text: `Deleted branch "${branchName}".` });
      await loadBranches(resourceId);
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Could not delete branch.' });
    } finally {
      setBusyDbId(null);
    }
  };

  const loadUsage = async (resourceId: string, resourceKind: 'database' | 'cache') => {
    setBusyDbId(resourceId);
    setMessage(null);
    try {
      const endpoint = resourceKind === 'database' ? '/api/database/usage' : '/api/cache/usage';
      const res = await fetch(`${endpoint}?resource_id=${encodeURIComponent(resourceId)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to load usage (${res.status}).`);
      if (resourceKind === 'database') {
        setUsageById((prev) => ({
          ...prev,
          [resourceId]: { kind: 'database', consumption: data.consumption, cost: data.cost },
        }));
      } else {
        setUsageById((prev) => ({
          ...prev,
          [resourceId]: { kind: 'cache', stats: data.stats, cost: data.cost },
        }));
      }
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Could not load usage metrics.' });
    } finally {
      setBusyDbId(null);
    }
  };

  const meterRedisCommands = async (resourceId: string, resourceName: string) => {
    setBusyDbId(resourceId);
    setMessage(null);
    try {
      const res = await fetch('/api/cache/usage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resource_id: resourceId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Command metering failed (${res.status}).`);
      if (data.metered) {
        setMessage({
          ok: true,
          text: `Metered ${Number(data.delta_commands || 0).toLocaleString('en-IN')} Redis commands for "${resourceName}" — ₹${Number(data.charged_base_inr || 0).toFixed(2)} (+18% GST: ₹${Number(data.total_with_gst_inr || 0).toFixed(2)}).`,
        });
      } else {
        setMessage({ ok: true, text: data.message || `No new billable Redis commands for "${resourceName}".` });
      }
      await loadUsage(resourceId, 'cache');
      await refresh();
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Could not meter Redis commands.' });
    } finally {
      setBusyDbId(null);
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
        <p className="mt-1 text-sm text-slate-500">
          PostgreSQL ₹12/CU-hr · Storage ₹40/GB-mo · Redis ₹25/100K commands (+18% GST). MySQL and MongoDB are not available yet.
        </p>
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

          <button type="button" onClick={() => void create()} disabled={creating || !name.trim()}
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
            {managedResources.map((resource) => {
              const branches = branchesByDb[resource.id];
              const isBusy = busyDbId === resource.id;
              return (
                <div key={resource.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-cyan-400/10"><Database className="h-5 w-5 text-cyan-300" /></span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-semibold text-white">{resource.name}</div>
                      <div className="truncate text-xs text-slate-500">{resource.size} · {resource.region}</div>
                      <div className="truncate text-xs text-slate-500">{resource.status_detail}</div>
                    </div>
                    <span className="rounded-full bg-emerald-400/10 px-2.5 py-1 text-[11px] text-emerald-300">{resource.status}</span>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void loadUsage(resource.id, resource.kind === 'database' ? 'database' : 'cache')}
                      className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-cyan-400/40 disabled:opacity-50"
                    >
                      <Activity className="h-3 w-3" /> Usage
                    </button>
                    {resource.kind === 'cache' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void meterRedisCommands(resource.id, resource.name)}
                        className="inline-flex items-center gap-1 rounded-md border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1.5 text-[11px] font-medium text-cyan-200 hover:bg-cyan-400/20 disabled:opacity-50"
                      >
                        Meter Commands
                      </button>
                    )}
                    {resource.kind === 'database' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void loadBranches(resource.id)}
                        className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-[11px] text-cyan-200 hover:border-cyan-400/40 disabled:opacity-50"
                      >
                        <GitBranch className="h-3 w-3" /> Branches
                      </button>
                    )}
                    <ResourceActionsMenu resource={resource} onChanged={() => void refresh()} />
                    {confirmDeleteId === resource.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void remove(resource.id, resource.name, resource.kind === 'database' ? 'database' : 'cache')}
                          className="rounded bg-red-500 px-2 py-1 text-[11px] font-semibold text-white"
                        >
                          Confirm
                        </button>
                        <button type="button" onClick={() => setConfirmDeleteId(null)} className="rounded border border-white/10 px-2 py-1 text-[11px] text-slate-300">
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button type="button" onClick={() => setConfirmDeleteId(resource.id)} aria-label={`Delete ${resource.name}`}
                        className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-400/10 hover:text-red-400"><Trash2 className="h-4 w-4" /></button>
                    )}
                  </div>

                  {usageById[resource.id] && usageById[resource.id].kind === 'database' && (() => {
                    const u = usageById[resource.id] as DatabaseUsagePayload;
                    return (
                      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-xs sm:grid-cols-4">
                        <div className="rounded-lg bg-black/25 px-3 py-2">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">Compute</div>
                          <div className="mt-0.5 font-mono text-slate-100">{u.consumption.compute_cu_hours.toFixed(4)} CU-hr</div>
                          <div className="text-[10px] text-slate-400">₹{u.cost.compute_cost_inr.toFixed(2)} @ ₹12/CU-hr</div>
                        </div>
                        <div className="rounded-lg bg-black/25 px-3 py-2">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">Storage</div>
                          <div className="mt-0.5 font-mono text-slate-100">{u.consumption.storage_gb.toFixed(4)} GB</div>
                          <div className="text-[10px] text-slate-400">₹{u.cost.storage_cost_inr.toFixed(2)} @ ₹40/GB-mo</div>
                        </div>
                        <div className="rounded-lg bg-black/25 px-3 py-2">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">Subtotal</div>
                          <div className="mt-0.5 font-mono text-slate-100">₹{u.cost.subtotal_inr.toFixed(2)}</div>
                          <div className="text-[10px] text-slate-400">+18% GST: ₹{u.cost.gst_inr.toFixed(2)}</div>
                        </div>
                        <div className="rounded-lg border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-2">
                          <div className="text-[10px] uppercase tracking-wider text-cyan-300">Total incl. GST</div>
                          <div className="mt-0.5 font-mono font-semibold text-white">₹{u.cost.total_incl_gst_inr.toFixed(2)}</div>
                        </div>
                      </div>
                    );
                  })()}

                  {usageById[resource.id] && usageById[resource.id].kind === 'cache' && (() => {
                    const u = usageById[resource.id] as CacheUsagePayload;
                    return (
                      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 text-xs sm:grid-cols-4">
                        <div className="rounded-lg bg-black/25 px-3 py-2">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">Monthly commands</div>
                          <div className="mt-0.5 font-mono text-slate-100">{u.stats.total_monthly_requests.toLocaleString('en-IN')}</div>
                          <div className="text-[10px] text-slate-400">R {u.stats.total_monthly_read_requests.toLocaleString('en-IN')} · W {u.stats.total_monthly_write_requests.toLocaleString('en-IN')}</div>
                        </div>
                        <div className="rounded-lg bg-black/25 px-3 py-2">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">Memory &amp; conns</div>
                          <div className="mt-0.5 font-mono text-slate-100">{formatBytes(u.stats.current_storage_bytes)}</div>
                          <div className="text-[10px] text-slate-400">{u.stats.current_connections} active connections</div>
                        </div>
                        <div className="rounded-lg bg-black/25 px-3 py-2">
                          <div className="text-[10px] uppercase tracking-wider text-slate-500">Est. base</div>
                          <div className="mt-0.5 font-mono text-slate-100">₹{u.cost.estimated_base_exact_inr.toFixed(4)}</div>
                          <div className="text-[10px] text-slate-400">₹25/100K cmds</div>
                        </div>
                        <div className="rounded-lg border border-cyan-400/20 bg-cyan-400/[0.06] px-3 py-2">
                          <div className="text-[10px] uppercase tracking-wider text-cyan-300">Est. incl. GST</div>
                          <div className="mt-0.5 font-mono font-semibold text-white">₹{u.cost.estimated_total_inr.toFixed(2)}</div>
                          <div className="text-[10px] text-slate-400">GST: ₹{u.cost.estimated_gst_inr.toFixed(2)}</div>
                        </div>
                      </div>
                    );
                  })()}

                  {resource.kind === 'database' && branches && (
                    <div className="mt-3 space-y-2 border-t border-white/10 pt-3">
                      <div className="flex gap-2">
                        <input
                          value={branchInputs[resource.id] || ''}
                          onChange={(e) => setBranchInputs((prev) => ({ ...prev, [resource.id]: e.target.value }))}
                          placeholder="new-branch-name"
                          className="flex-1 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs text-white placeholder:text-slate-600"
                        />
                        <button
                          type="button"
                          disabled={isBusy || !(branchInputs[resource.id] || '').trim()}
                          onClick={() => void createBranch(resource.id)}
                          className="rounded-md bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 disabled:opacity-50"
                        >
                          Create Branch
                        </button>
                      </div>
                      <div className="space-y-1">
                        {branches.map((b) => (
                          <div key={b.id} className="flex items-center justify-between rounded bg-black/25 px-3 py-1.5 text-xs">
                            <span className="font-mono text-slate-200">{b.name} {b.primary ? '(primary)' : ''} · <span className="text-slate-400">{b.current_state}</span></span>
                            {!b.primary && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void deleteBranch(resource.id, b.id, b.name)}
                                className="text-[11px] text-red-300 hover:underline disabled:opacity-50"
                              >
                                Delete
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
