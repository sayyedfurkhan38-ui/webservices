'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Activity, Bell, CheckCircle2, FolderKanban, LifeBuoy, Loader2,
  Plus, RefreshCw, Server, ShieldAlert, Trash2, Wallet,
} from 'lucide-react';

type Tab = 'providers' | 'projects' | 'budgets' | 'tickets' | 'jobs' | 'notifications';

interface ProviderSnapshot {
  id: string;
  name: string;
  category: string;
  base_url: string;
  auth_method: string;
  operations: string[];
  configured: boolean;
  missing_env: string[];
  notes: string;
}

interface ProjectRow {
  id: string;
  name: string;
  slug: string;
  environment: string;
  description: string | null;
  created_at: string;
}

interface BudgetRow {
  id: string;
  name: string;
  monthly_limit_inr: number;
  threshold_percent: number;
  utilization_percent: number;
  exceeded_threshold: boolean;
  notify_email: string | null;
}

interface TicketRow {
  id: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  description: string;
  created_at: string;
}

interface JobRow {
  id: string;
  provider: string;
  operation: string;
  status: string;
  last_error: string | null;
  created_at: string;
}

interface NotificationRow {
  id: string;
  category: string;
  severity: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export default function OperationsConsolePage() {
  const [tab, setTab] = useState<Tab>('providers');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const [providers, setProviders] = useState<ProviderSnapshot[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [budgets, setBudgets] = useState<BudgetRow[]>([]);
  const [monthSpend, setMonthSpend] = useState(0);
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);

  const [projectName, setProjectName] = useState('');
  const [projectEnv, setProjectEnv] = useState<'production' | 'staging' | 'development'>('production');
  const [budgetName, setBudgetName] = useState('');
  const [budgetLimit, setBudgetLimit] = useState('5000');
  const [budgetThreshold, setBudgetThreshold] = useState('80');
  const [ticketSubject, setTicketSubject] = useState('');
  const [ticketCategory, setTicketCategory] = useState('general');
  const [ticketDesc, setTicketDesc] = useState('');

  const loadTab = useCallback(async (target: Tab) => {
    setLoading(true);
    setMessage(null);
    try {
      if (target === 'providers') {
        const res = await fetch('/api/providers', { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load provider capabilities.');
        setProviders(Array.isArray(data.providers) ? data.providers : []);
      } else if (target === 'projects') {
        const res = await fetch('/api/console/projects', { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load projects.');
        setProjects(Array.isArray(data.projects) ? data.projects : []);
      } else if (target === 'budgets') {
        const res = await fetch('/api/console/budgets', { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load budgets.');
        setBudgets(Array.isArray(data.budgets) ? data.budgets : []);
        setMonthSpend(Number(data.current_month_spend_inr || 0));
      } else if (target === 'tickets') {
        const res = await fetch('/api/console/tickets', { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load support tickets.');
        setTickets(Array.isArray(data.tickets) ? data.tickets : []);
      } else if (target === 'jobs') {
        const res = await fetch('/api/control-plane/jobs', { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load control plane jobs.');
        setJobs(Array.isArray(data.jobs) ? data.jobs : []);
      } else if (target === 'notifications') {
        const res = await fetch('/api/console/notifications', { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not load notifications.');
        setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      }
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Request failed.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const createProject = async () => {
    setMessage(null);
    const res = await fetch('/api/console/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: projectName, environment: projectEnv }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage({ ok: false, text: data.error || 'Project creation failed.' });
      return;
    }
    setProjectName('');
    setMessage({ ok: true, text: `Created project "${data.project?.name}".` });
    await loadTab('projects');
  };

  const deleteProject = async (id: string) => {
    const res = await fetch(`/api/console/projects?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) await loadTab('projects');
  };

  const createBudget = async () => {
    setMessage(null);
    const res = await fetch('/api/console/budgets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: budgetName,
        monthly_limit_inr: Number(budgetLimit),
        threshold_percent: Number(budgetThreshold),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage({ ok: false, text: data.error || 'Could not save budget alert.' });
      return;
    }
    setBudgetName('');
    setMessage({ ok: true, text: `Budget alert "${data.budget?.name}" created.` });
    await loadTab('budgets');
  };

  const deleteBudget = async (id: string) => {
    const res = await fetch(`/api/console/budgets?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) await loadTab('budgets');
  };

  const createTicket = async () => {
    setMessage(null);
    const res = await fetch('/api/console/tickets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject: ticketSubject, category: ticketCategory, description: ticketDesc }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMessage({ ok: false, text: data.error || 'Could not create support ticket.' });
      return;
    }
    setTicketSubject('');
    setTicketDesc('');
    setMessage({ ok: true, text: `Support ticket opened: "${data.ticket?.subject}".` });
    await loadTab('tickets');
  };

  const markRead = async (id: string) => {
    const res = await fetch('/api/console/notifications', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    if (res.ok) await loadTab('notifications');
  };

  const tabs: { id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'providers', label: 'Providers', icon: Server },
    { id: 'projects', label: 'Projects', icon: FolderKanban },
    { id: 'budgets', label: 'Budgets', icon: Wallet },
    { id: 'tickets', label: 'Support', icon: LifeBuoy },
    { id: 'jobs', label: 'Jobs', icon: Activity },
    { id: 'notifications', label: 'Alerts', icon: Bell },
  ];

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Enterprise Control Plane</h1>
          <p className="mt-1 text-sm text-slate-500">
            Live provider capabilities, projects, budget alerts, support tickets, provisioning jobs, and notifications.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTab(tab)}
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-white/5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </header>

      <div className="mb-6 flex flex-wrap gap-2">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold ${
              tab === id
                ? 'border-cyan-400/50 bg-cyan-400/10 text-cyan-200'
                : 'border-white/10 bg-white/[0.02] text-slate-400 hover:text-white'
            }`}
          >
            <Icon className="h-3.5 w-3.5" /> {label}
          </button>
        ))}
      </div>

      {message && (
        <p className={`mb-5 rounded-lg border px-3 py-2 text-xs ${
          message.ok ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
        }`}>
          {message.text}
        </p>
      )}

      {loading && (
        <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading live backend state…
        </div>
      )}

      {!loading && tab === 'providers' && (
        <div className="grid gap-4 md:grid-cols-2">
          {providers.map((p) => (
            <div key={p.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">{p.name}</h2>
                  <p className="text-[11px] text-slate-500">{p.category}</p>
                </div>
                <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  p.configured ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-200'
                }`}>
                  {p.configured ? <CheckCircle2 className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
                  {p.configured ? 'Configured' : 'Missing Env'}
                </span>
              </div>
              <p className="mt-2 font-mono text-[11px] text-cyan-300/80">{p.base_url}</p>
              <p className="mt-1.5 text-xs text-slate-400">{p.notes}</p>
              {p.missing_env.length > 0 && (
                <p className="mt-2 rounded bg-black/30 px-2.5 py-1.5 font-mono text-[11px] text-amber-200">
                  Missing: {p.missing_env.join(', ')}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-1">
                {p.operations.map((op) => (
                  <span key={op} className="rounded border border-white/10 px-1.5 py-0.5 text-[10px] text-slate-400">{op}</span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && tab === 'projects' && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <input
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="Project name (e.g. Core API)"
              className="flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white"
            />
            <select
              value={projectEnv}
              onChange={(e) => setProjectEnv(e.target.value as 'production' | 'staging' | 'development')}
              className="rounded-lg border border-white/10 bg-[#0a0d16] px-3 py-2 text-sm text-white"
            >
              <option value="production">production</option>
              <option value="staging">staging</option>
              <option value="development">development</option>
            </select>
            <button
              type="button"
              disabled={!projectName.trim()}
              onClick={() => void createProject()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Create Project
            </button>
          </div>
          <div className="space-y-2">
            {projects.length === 0 && <p className="text-sm text-slate-500">No projects created yet.</p>}
            {projects.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                <div>
                  <div className="text-sm font-semibold text-white">{p.name} <span className="ml-2 rounded bg-white/10 px-2 py-0.5 text-[10px] uppercase text-cyan-200">{p.environment}</span></div>
                  <div className="font-mono text-[11px] text-slate-500">{p.slug}</div>
                </div>
                <button type="button" onClick={() => void deleteProject(p.id)} className="rounded p-2 text-slate-500 hover:bg-red-400/10 hover:text-red-400">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && tab === 'budgets' && (
        <div className="space-y-5">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-slate-300">
            Current month-to-date usage spend: <span className="font-mono font-semibold text-white">₹{monthSpend.toFixed(2)}</span>
          </div>
          <div className="grid gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 sm:grid-cols-4">
            <input value={budgetName} onChange={(e) => setBudgetName(e.target.value)} placeholder="Budget name" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white" />
            <input type="number" value={budgetLimit} onChange={(e) => setBudgetLimit(e.target.value)} placeholder="Limit (INR)" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white" />
            <input type="number" value={budgetThreshold} onChange={(e) => setBudgetThreshold(e.target.value)} placeholder="Threshold %" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white" />
            <button type="button" disabled={!budgetName.trim()} onClick={() => void createBudget()} className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">
              Add Budget Alert
            </button>
          </div>
          <div className="space-y-2">
            {budgets.length === 0 && <p className="text-sm text-slate-500">No budget alerts configured.</p>}
            {budgets.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
                <div>
                  <div className="text-sm font-semibold text-white">{b.name}</div>
                  <div className="text-xs text-slate-400">
                    Limit ₹{b.monthly_limit_inr.toFixed(2)} · Alert at {b.threshold_percent}% · Utilization {b.utilization_percent}%
                    {b.exceeded_threshold && <span className="ml-2 text-amber-300">(Threshold reached)</span>}
                  </div>
                </div>
                <button type="button" onClick={() => void deleteBudget(b.id)} className="rounded p-2 text-slate-500 hover:bg-red-400/10 hover:text-red-400">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && tab === 'tickets' && (
        <div className="space-y-5">
          <div className="space-y-3 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <input value={ticketSubject} onChange={(e) => setTicketSubject(e.target.value)} placeholder="Ticket subject" className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white sm:col-span-2" />
              <select value={ticketCategory} onChange={(e) => setTicketCategory(e.target.value)} className="rounded-lg border border-white/10 bg-[#0a0d16] px-3 py-2 text-sm text-white">
                <option value="general">general</option>
                <option value="billing">billing</option>
                <option value="provisioning">provisioning</option>
                <option value="security">security</option>
                <option value="outage">outage</option>
              </select>
            </div>
            <textarea value={ticketDesc} onChange={(e) => setTicketDesc(e.target.value)} rows={3} placeholder="Describe the issue (min 10 characters)…" className="w-full rounded-lg border border-white/10 bg-black/30 p-3 text-sm text-white" />
            <button type="button" disabled={ticketSubject.trim().length < 4 || ticketDesc.trim().length < 10} onClick={() => void createTicket()} className="rounded-lg bg-cyan-400 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">
              Submit Support Ticket
            </button>
          </div>
          <div className="space-y-2">
            {tickets.length === 0 && <p className="text-sm text-slate-500">No support tickets found.</p>}
            {tickets.map((t) => (
              <div key={t.id} className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">{t.subject}</span>
                  <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-cyan-200">{t.status}</span>
                </div>
                <p className="mt-1 text-xs text-slate-400">{t.description}</p>
                <p className="mt-2 text-[10px] uppercase tracking-wider text-slate-500">{t.category} · {t.priority} · {new Date(t.created_at).toLocaleString()}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {!loading && tab === 'jobs' && (
        <div className="space-y-2">
          {jobs.length === 0 && <p className="text-sm text-slate-500">No provisioning jobs recorded yet.</p>}
          {jobs.map((j) => (
            <div key={j.id} className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono text-white">{j.provider} · {j.operation}</span>
                <span className="rounded bg-white/10 px-2 py-0.5 text-cyan-200">{j.status}</span>
              </div>
              {j.last_error && <p className="mt-1 text-red-300">{j.last_error}</p>}
            </div>
          ))}
        </div>
      )}

      {!loading && tab === 'notifications' && (
        <div className="space-y-2">
          {notifications.length === 0 && <p className="text-sm text-slate-500">No alerts or notifications yet.</p>}
          {notifications.map((n) => (
            <div key={n.id} className={`flex items-start justify-between gap-4 rounded-xl border px-4 py-3 ${n.read_at ? 'border-white/5 bg-white/[0.01]' : 'border-cyan-400/30 bg-cyan-400/[0.05]'}`}>
              <div>
                <div className="text-sm font-semibold text-white">{n.title}</div>
                <p className="mt-0.5 text-xs text-slate-400">{n.body}</p>
              </div>
              {!n.read_at && (
                <button type="button" onClick={() => void markRead(n.id)} className="shrink-0 rounded border border-white/15 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/10">
                  Mark Read
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
