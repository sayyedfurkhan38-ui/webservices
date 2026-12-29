'use client';

import { useEffect, useState } from 'react';
import { Activity, CircleAlert, CircleCheck, RefreshCw, Search, Users, Wallet } from 'lucide-react';

type Row = Record<string, unknown>;
type AdminData = { profiles: Row[]; transactions: Row[]; resources: Row[]; updated_at: string };
type Check = { id: string; name: string; status: 'operational' | 'unavailable' | 'not_configured' };

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });

function display(value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function SearchableTable({ title, rows, columns }: { title: string; rows: Row[]; columns: string[] }) {
  const [query, setQuery] = useState('');
  const normalized = query.trim().toLowerCase();
  const filtered = normalized
    ? rows.filter((row) => Object.values(row).some((value) => display(value).toLowerCase().includes(normalized)))
    : rows;

  return (
    <section className="mt-8 border-t border-white/10 pt-6">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-white">{title}</h2>
          <p className="mt-1 text-xs text-slate-500">{filtered.length.toLocaleString()} of {rows.length.toLocaleString()} records</p>
        </div>
        <label className="relative block w-full sm:w-80">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={`Search ${title.toLowerCase()}`} className="w-full rounded-md border border-white/10 bg-white/5 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-400/50" />
        </label>
      </div>
      <div className="max-h-[28rem] overflow-auto border border-white/10">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="sticky top-0 bg-[#11151d] text-[10px] uppercase tracking-wider text-slate-500">
            <tr>{columns.map((column) => <th key={column} className="px-3 py-2.5 font-semibold">{column.replaceAll('_', ' ')}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {filtered.map((row, index) => (
              <tr key={display(row.id) === '—' ? index : display(row.id)} className="text-slate-300 hover:bg-white/[0.03]">
                {columns.map((column) => <td key={column} className="max-w-xs truncate px-3 py-2.5" title={display(row[column])}>{display(row[column])}</td>)}
              </tr>
            ))}
            {filtered.length === 0 && <tr><td colSpan={columns.length} className="px-3 py-8 text-center text-slate-500">No matching records.</td></tr>}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function AdminDashboard() {
  const [data, setData] = useState<AdminData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [checks, setChecks] = useState<Check[]>([]);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const response = await fetch('/api/admin', { cache: 'no-store' });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Admin data could not be loaded.');
        if (mounted) {
          setData(result);
          setError('');
        }
      } catch (loadError) {
        if (mounted) setError(loadError instanceof Error ? loadError.message : 'Admin data could not be loaded.');
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), 60000);
    return () => { mounted = false; window.clearInterval(timer); };
  }, []);

  const verifyServices = async () => {
    setChecking(true);
    try {
      const response = await fetch('/api/health-check', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error('Service checks could not be completed.');
      setChecks(result.checks || []);
    } catch {
      setChecks([{ id: 'check', name: 'Live provider checks', status: 'unavailable' }]);
    } finally {
      setChecking(false);
    }
  };

  const profiles = data?.profiles || [];
  const transactions = data?.transactions || [];
  const resources = data?.resources || [];
  const deposits = transactions.filter((row) => row.type === 'deposit' && (row.status || 'completed') === 'completed')
    .reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const revenue = transactions.filter((row) => row.type === 'usage' && (row.status || 'completed') === 'completed')
    .reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const running = resources.filter((row) => row.status === 'running').length;

  return (
    <main className="min-h-screen bg-[#07090f] px-4 py-8 text-slate-200 sm:px-7 lg:px-10">
      <div className="mx-auto max-w-[1500px]">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300">CrunchWebServices · Owner</p>
            <h1 className="mt-2 text-2xl font-semibold text-white">Platform administration</h1>
            <p className="mt-1 text-sm text-slate-500">Customer, wallet, resource, and provider health overview.</p>
          </div>
          <button onClick={() => void verifyServices()} disabled={checking} className="inline-flex items-center gap-2 rounded-md border border-cyan-300/30 px-3 py-2 text-sm font-medium text-cyan-200 hover:bg-cyan-300/10 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking live services…' : 'Verify live service engines'}
          </button>
        </header>

        {error && <p role="alert" className="mt-5 border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}

        <section className="mt-6 grid gap-px border border-white/10 bg-white/10 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Registered customers', value: loading ? '…' : profiles.length.toLocaleString(), icon: Users },
            { label: 'Wallet deposits', value: loading ? '…' : money.format(deposits), icon: Wallet },
            { label: 'Running resources', value: loading ? '…' : running.toLocaleString(), icon: Activity },
            { label: 'Platform usage revenue', value: loading ? '…' : money.format(revenue), icon: CircleCheck },
          ].map(({ label, value, icon: Icon }) => (
            <div key={label} className="bg-[#0b0e15] p-4">
              <div className="flex items-center justify-between text-xs text-slate-500"><span>{label}</span><Icon className="h-4 w-4 text-cyan-300" /></div>
              <p className="mt-3 text-2xl font-semibold text-white">{value}</p>
            </div>
          ))}
        </section>

        <section className="mt-6 border border-white/10 p-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Live provider verification</h2>
            <p className="text-xs text-slate-500">Checks configured API integrations and database access; does not create resources.</p>
          </div>
          {checks.length === 0 ? <p className="mt-3 text-xs text-slate-500">Run a check to test the live backends.</p> : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {checks.map((check) => (
                <div key={check.id} className="flex items-center justify-between gap-3 border border-white/10 px-3 py-2">
                  <span className="text-sm text-slate-300">{check.name}</span>
                  <span className={`inline-flex items-center gap-1 text-xs ${check.status === 'operational' ? 'text-emerald-300' : check.status === 'unavailable' ? 'text-red-300' : 'text-amber-300'}`}>
                    {check.status === 'operational' ? <CircleCheck className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}
                    {check.status.replaceAll('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <SearchableTable title="Customer profiles" rows={profiles} columns={['id', 'full_name', 'email', 'auth_provider', 'wallet_balance', 'last_sign_in_at', 'created_at']} />
        <SearchableTable title="Wallet deposit & usage ledger" rows={transactions} columns={['id', 'created_at', 'user_id', 'type', 'amount', 'balance_after', 'status', 'description']} />
        <SearchableTable title="Cloud resources" rows={resources} columns={['id', 'created_at', 'user_id', 'name', 'kind', 'size', 'region', 'hourly_rate', 'status', 'external_id']} />
        <p className="mt-4 text-right text-[11px] text-slate-600">{data ? `Last refreshed ${new Date(data.updated_at).toLocaleTimeString()}` : 'Loading platform data'}</p>
      </div>
    </main>
  );
}
