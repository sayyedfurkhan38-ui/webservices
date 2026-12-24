'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, Eye, EyeOff, KeyRound, Loader2, Plus, RefreshCw, Send, ShieldCheck, Trash2, Workflow } from 'lucide-react';

interface PlatformResource {
  id: string;
  name: string;
  kind: 'function' | 'monitoring' | 'iam' | 'secret';
  status: string;
  status_detail: string | null;
  created_at: string;
}

interface CostData {
  total: number;
  daily: { date: string; amount: number }[];
}

const SCOPES = [
  'compute:write', 'storage:write', 'database:write', 'cache:write', 'cdn:write',
  'ai:invoke', 'messaging:send', 'runtime:invoke', 'monitoring:manage',
  'iam:manage', 'secrets:manage', 'costs:read', 'platform:read', 'billing:write',
];

function detail(resource: PlatformResource): Record<string, unknown> {
  try {
    return JSON.parse(resource.status_detail || '{}') as Record<string, unknown>;
  } catch {
    return {};
  }
}

export default function PlatformPage() {
  const [resources, setResources] = useState<PlatformResource[]>([]);
  const [costs, setCosts] = useState<CostData>({ total: 0, daily: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [functionName, setFunctionName] = useState('');
  const [functionEndpoint, setFunctionEndpoint] = useState('');
  const [functionPayload, setFunctionPayload] = useState('{}');
  const [output, setOutput] = useState('');
  const [probeName, setProbeName] = useState('');
  const [probeEndpoint, setProbeEndpoint] = useState('');
  const [roleName, setRoleName] = useState('');
  const [roleScopes, setRoleScopes] = useState<string[]>(['compute:write', 'storage:write']);
  const [secretName, setSecretName] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [revealedSecret, setRevealedSecret] = useState<{ id: string; value: string } | null>(null);

  const load = useCallback(async () => {
    const [resourceResponse, costResponse] = await Promise.all([
      fetch('/api/platform?view=resources', { cache: 'no-store' }),
      fetch('/api/platform?view=costs', { cache: 'no-store' }),
    ]);
    const [resourceResult, costResult] = await Promise.all([resourceResponse.json(), costResponse.json()]);
    if (!resourceResponse.ok) throw new Error(resourceResult.error || 'Could not load platform resources.');
    if (!costResponse.ok) throw new Error(costResult.error || 'Could not load cost history.');
    setResources(resourceResult.resources);
    setCosts(costResult);
  }, []);

  useEffect(() => {
    void load().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not load platform data.'))
      .finally(() => setLoading(false));
  }, [load]);

  const post = async (action: string, payload: Record<string, unknown> = {}) => {
    setBusy(action);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/platform', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || `Action failed (${response.status}).`);
      if (action === 'function_invoke') setOutput(JSON.stringify(result, null, 2));
      else if (action === 'secret_reveal') setRevealedSecret({ id: String(payload.id), value: result.value });
      else setNotice('Operation completed.');
      await load();
      return result;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Operation failed.');
      return null;
    } finally {
      setBusy('');
    }
  };

  const createFunction = async () => {
    const result = await post('function_create', { name: functionName, endpoint: functionEndpoint });
    if (result) { setFunctionName(''); setFunctionEndpoint(''); }
  };

  const createProbe = async () => {
    const result = await post('probe_create', { name: probeName, endpoint: probeEndpoint });
    if (result) { setProbeName(''); setProbeEndpoint(''); }
  };

  const createRole = async () => {
    const result = await post('iam_create', { name: roleName, scopes: roleScopes });
    if (result) setRoleName('');
  };

  const createSecret = async () => {
    const result = await post('secret_create', { name: secretName, value: secretValue });
    if (result) { setSecretName(''); setSecretValue(''); setRevealedSecret(null); }
  };

  const remove = async (resource: PlatformResource) => {
    if (!window.confirm(`Delete "${resource.name}"?`)) return;
    setBusy(`delete-${resource.id}`);
    setError('');
    try {
      const response = await fetch(`/api/platform?id=${encodeURIComponent(resource.id)}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not delete the resource.');
      if (revealedSecret?.id === resource.id) setRevealedSecret(null);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete the resource.');
    } finally {
      setBusy('');
    }
  };

  const invoke = async (id: string) => {
    let payload: unknown;
    try {
      payload = JSON.parse(functionPayload);
    } catch {
      setError('Function payload must be valid JSON.');
      return;
    }
    await post('function_invoke', { id, payload });
  };

  const toggleScope = (scope: string) => setRoleScopes((current) => current.includes(scope)
    ? current.filter((entry) => entry !== scope)
    : [...current, scope]);
  const functions = resources.filter((resource) => resource.kind === 'function');
  const probes = resources.filter((resource) => resource.kind === 'monitoring');
  const roles = resources.filter((resource) => resource.kind === 'iam');
  const secrets = resources.filter((resource) => resource.kind === 'secret');

  const fieldClass = 'w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none';
  const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="space-y-8 p-6 lg:p-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white"><Workflow className="h-6 w-6 text-cyan-300" />Functions, IAM &amp; Secrets Vault</h1>
          <p className="mt-1 text-sm text-slate-500">Register HTTP(S) function endpoints, run uptime checks, manage API scopes, and encrypt account secrets.</p>
        </div>
        <button type="button" onClick={() => void load().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not refresh platform data.'))} className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 hover:border-cyan-400/40">
          <RefreshCw className="h-4 w-4" />Refresh
        </button>
      </header>

      {loading && <p className="text-sm text-slate-500">Loading platform resources…</p>}
      {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{notice}</p>}

      <section className="grid gap-4 md:grid-cols-3">
        <article className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-500"><Activity className="h-4 w-4 text-cyan-300" />Cost Explorer · 12 months</div>
          <p className="mt-3 text-2xl font-bold text-white">₹{costs.total.toFixed(2)}</p>
          <p className="mt-1 text-xs text-slate-500">Recorded wallet usage</p>
        </article>
        <article className="rounded-xl border border-white/10 bg-white/[0.03] p-5 md:col-span-2">
          <h2 className="text-sm font-semibold text-white">Recent daily usage</h2>
          {costs.daily.length === 0 ? <p className="mt-3 text-sm text-slate-500">No usage transactions recorded.</p> : (
            <div className="mt-3 flex flex-wrap gap-2">
              {costs.daily.slice(0, 7).map((day) => <span key={day.date} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300">{day.date} · ₹{day.amount.toFixed(2)}</span>)}
            </div>
          )}
        </article>
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><Workflow className="h-4 w-4 text-cyan-300" />Serverless HTTP endpoints</h2>
          <p className="mt-1 text-xs text-slate-500">Register an HTTPS endpoint for an already deployed function. Calls are proxied with a JSON payload; arbitrary code is never evaluated by this app.</p>
          <div className="mt-4 grid gap-3">
            <input value={functionName} onChange={(event) => setFunctionName(event.target.value)} maxLength={40} placeholder="Function name" className={fieldClass} />
            <input value={functionEndpoint} onChange={(event) => setFunctionEndpoint(event.target.value)} type="url" placeholder="https://functions.example.com/run" className={fieldClass} />
            <button type="button" onClick={createFunction} disabled={!!busy || !functionName.trim() || !functionEndpoint.trim()} className={buttonClass}>
              {busy === 'function_create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Register endpoint
            </button>
          </div>
          <label className="mt-4 block text-xs text-slate-400">JSON invocation payload<textarea value={functionPayload} onChange={(event) => setFunctionPayload(event.target.value)} rows={3} className={`${fieldClass} mt-1 font-mono`} /></label>
          <div className="mt-3 space-y-2">
            {functions.map((resource) => <div key={resource.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 p-3">
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-white">{resource.name}</p><p className="truncate text-xs text-slate-500">{String(detail(resource).endpoint || '')}</p></div>
              <button type="button" onClick={() => void invoke(resource.id)} disabled={!!busy} className="inline-flex items-center gap-1.5 rounded border border-cyan-400/30 px-2.5 py-1.5 text-xs text-cyan-200"><Send className="h-3.5 w-3.5" />Invoke</button>
              <button type="button" onClick={() => void remove(resource)} aria-label={`Delete ${resource.name}`} className="rounded p-1.5 text-slate-500 hover:text-red-300"><Trash2 className="h-4 w-4" /></button>
            </div>)}
          </div>
          {output && <pre className="mt-3 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-black/30 p-3 text-xs text-slate-300">{output}</pre>}
        </article>

        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><Activity className="h-4 w-4 text-emerald-300" />HTTP uptime monitoring</h2>
          <p className="mt-1 text-xs text-slate-500">Checks public HTTPS endpoints on demand and records the latest response status. Each check costs ₹0.20.</p>
          <div className="mt-4 grid gap-3">
            <input value={probeName} onChange={(event) => setProbeName(event.target.value)} maxLength={40} placeholder="Probe name" className={fieldClass} />
            <input value={probeEndpoint} onChange={(event) => setProbeEndpoint(event.target.value)} type="url" placeholder="https://www.example.com/health" className={fieldClass} />
            <button type="button" onClick={createProbe} disabled={!!busy || !probeName.trim() || !probeEndpoint.trim()} className={buttonClass}>
              {busy === 'probe_create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Create and check
            </button>
          </div>
          <div className="mt-4 space-y-2">
            {probes.map((resource) => {
              const info = detail(resource);
              return <div key={resource.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-white/10 p-3">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-white">{resource.name}</p><p className="truncate text-xs text-slate-500">{String(info.endpoint || '')} · HTTP {String(info.status_code ?? '—')} · {info.operational ? 'Operational' : 'Unavailable'}</p></div>
                <button type="button" onClick={() => void post('probe_check', { id: resource.id })} disabled={!!busy} className="rounded border border-white/15 px-2.5 py-1.5 text-xs text-slate-200">Check now</button>
                <button type="button" onClick={() => void remove(resource)} aria-label={`Delete ${resource.name}`} className="rounded p-1.5 text-slate-500 hover:text-red-300"><Trash2 className="h-4 w-4" /></button>
              </div>;
            })}
          </div>
        </article>

        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><ShieldCheck className="h-4 w-4 text-violet-300" />IAM roles</h2>
          <p className="mt-1 text-xs text-slate-500">Create reusable least-privilege scope sets. API key permissions are enforced independently at each API route.</p>
          <div className="mt-4 grid gap-3">
            <input value={roleName} onChange={(event) => setRoleName(event.target.value)} maxLength={40} placeholder="Role name" className={fieldClass} />
            <div className="grid gap-2 sm:grid-cols-2">
              {SCOPES.map((scope) => <label key={scope} className="flex items-center gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={roleScopes.includes(scope)} onChange={() => toggleScope(scope)} className="accent-cyan-400" />{scope}
              </label>)}
            </div>
            <button type="button" onClick={createRole} disabled={!!busy || !roleName.trim() || roleScopes.length === 0} className={buttonClass}>
              {busy === 'iam_create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Save IAM role
            </button>
          </div>
          <div className="mt-4 space-y-2">
            {roles.map((role) => <div key={role.id} className="flex items-center gap-2 rounded-lg border border-white/10 p-3">
              <KeyRound className="h-4 w-4 shrink-0 text-violet-300" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-white">{role.name}</p><p className="truncate text-xs text-slate-500">{(detail(role).scopes as string[] || []).join(', ')}</p></div>
              <button type="button" onClick={() => void remove(role)} aria-label={`Delete role ${role.name}`} className="rounded p-1.5 text-slate-500 hover:text-red-300"><Trash2 className="h-4 w-4" /></button>
            </div>)}
          </div>
        </article>

        <article className="rounded-xl border border-white/10 bg-white/[0.025] p-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white"><KeyRound className="h-4 w-4 text-amber-300" />CWS KMS Secrets Vault · AES-256</h2>
          <p className="mt-1 text-xs text-slate-500">Values are encrypted with AES-256-GCM before database persistence. Configure a 32-byte hex CWS_SECRETS_ENCRYPTION_KEY.</p>
          <div className="mt-4 grid gap-3">
            <input value={secretName} onChange={(event) => setSecretName(event.target.value)} maxLength={64} placeholder="Secret name" className={fieldClass} />
            <textarea value={secretValue} onChange={(event) => setSecretValue(event.target.value)} maxLength={16384} rows={3} placeholder="Secret value" className={fieldClass} />
            <button type="button" onClick={createSecret} disabled={!!busy || !secretName.trim() || !secretValue} className={buttonClass}>
              {busy === 'secret_create' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Encrypt and save
            </button>
          </div>
          <div className="mt-4 space-y-2">
            {secrets.map((secret) => <div key={secret.id} className="flex items-center gap-2 rounded-lg border border-white/10 p-3">
              <KeyRound className="h-4 w-4 shrink-0 text-amber-300" /><p className="min-w-0 flex-1 truncate text-sm font-medium text-white">{secret.name}</p>
              <button type="button" onClick={() => revealedSecret?.id === secret.id ? setRevealedSecret(null) : void post('secret_reveal', { id: secret.id })} disabled={!!busy} className="rounded p-1.5 text-slate-400 hover:text-white" aria-label={revealedSecret?.id === secret.id ? 'Hide secret' : 'Reveal secret'}>
                {revealedSecret?.id === secret.id ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
              <button type="button" onClick={() => void remove(secret)} aria-label={`Delete secret ${secret.name}`} className="rounded p-1.5 text-slate-500 hover:text-red-300"><Trash2 className="h-4 w-4" /></button>
              {revealedSecret?.id === secret.id && <code className="w-full break-all rounded bg-black/30 p-2 text-xs text-amber-100">{revealedSecret.value}</code>}
            </div>)}
          </div>
        </article>
      </section>
    </div>
  );
}
