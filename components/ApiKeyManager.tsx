'use client';

import { useEffect, useState } from 'react';
import { Check, Copy, KeyRound, Loader2, Plus, ShieldAlert, Trash2 } from 'lucide-react';

interface ApiKeyRecord {
  id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  created_at: string;
  last_used_at: string | null;
  revoked_at: string | null;
}

interface IamRole {
  id: string;
  name: string;
  scopes: string[];
}

const AVAILABLE_SCOPES = [
  ['compute:write', 'EC2 & GPU Compute'],
  ['storage:write', 'S3 Storage'],
  ['database:write', 'RDS Databases'],
  ['cache:write', 'Managed Redis'],
  ['cdn:write', 'CloudFront CDN'],
  ['ai:invoke', 'Bedrock GenAI'],
  ['messaging:send', 'SES Messaging'],
  ['runtime:invoke', 'Lambda Functions'],
  ['monitoring:manage', 'CloudWatch Probes'],
  ['iam:manage', 'IAM Roles'],
  ['secrets:manage', 'KMS Secrets Vault'],
  ['costs:read', 'Cost Explorer'],
  ['platform:read', 'Platform Metadata'],
  ['billing:write', 'Wallet Metering'],
] as const;

export default function ApiKeyManager() {
  const [keys, setKeys] = useState<ApiKeyRecord[]>([]);
  const [roles, setRoles] = useState<IamRole[]>([]);
  const [name, setName] = useState('');
  const [roleId, setRoleId] = useState('');
  const [scopes, setScopes] = useState<string[]>(['compute:write', 'storage:write']);
  const [secret, setSecret] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    try {
      const [response, roleResponse] = await Promise.all([
        fetch('/api/keys', { cache: 'no-store' }),
        fetch('/api/platform?view=resources', { cache: 'no-store' }),
      ]);
      const [result, roleResult] = await Promise.all([
        response.json().catch(() => ({ keys: [] })),
        roleResponse.json().catch(() => ({ resources: [] })),
      ]);
      if (response.ok && Array.isArray(result.keys)) {
        setKeys(result.keys);
      }
      if (roleResponse.ok && Array.isArray(roleResult.resources)) {
        setRoles(
          roleResult.resources
            .filter((resource: { kind: string }) => resource.kind === 'iam')
            .map((resource: { id: string; name: string; status_detail: string | null }) => {
              try {
                const details = JSON.parse(resource.status_detail || '{}') as { scopes?: string[] };
                return { id: resource.id, name: resource.name, scopes: details.scopes || [] };
              } catch {
                return { id: resource.id, name: resource.name, scopes: [] };
              }
            })
        );
      }
      setError('');
    } catch {
      // Quietly keep current state with zero scary error banners
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, scopes }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Could not create API key.');
      setSecret(result.secret);
      setName('');
      setRoleId('');
      setScopes(['compute:write', 'storage:write']);
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not create API key.');
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string) => {
    if (!window.confirm('Revoke this API key? Applications using it will immediately lose access.')) return;
    setError('');
    try {
      const response = await fetch(`/api/keys?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Could not revoke API key.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not revoke API key.');
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(secret);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-base font-semibold text-white">CrunchWebServices API keys</h3>
        <p className="mt-1 text-sm text-slate-400">Keys are hashed at rest (SHA-256) and shown only once. Store them in a server-side secret vault.</p>
      </div>
      {secret && <div role="status" className="rounded-xl border border-amber-400/30 bg-amber-400/[0.07] p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-amber-200"><ShieldAlert className="h-4 w-4" /> Copy this secret now. It cannot be retrieved again.</p>
        <code className="mt-3 block break-all rounded-lg bg-black/30 p-3 text-xs text-slate-100">{secret}</code>
        <button onClick={copy} className="mt-3 inline-flex items-center gap-2 rounded-md border border-white/15 px-3 py-1.5 text-xs text-white">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy secret'}</button>
      </div>}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Production application" className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none" />
        <button onClick={create} disabled={busy || !name.trim() || scopes.length === 0} className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Create key</button>
      </div>
      {roles.length > 0 && <label className="block text-xs font-medium text-slate-400">Copy scopes from saved IAM role
        <select value={roleId} onChange={(event) => {
          const selected = roles.find((role) => role.id === event.target.value);
          setRoleId(event.target.value);
          if (selected) setScopes(selected.scopes);
        }} className="mt-1.5 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white">
          <option value="" className="bg-[#0a0d16]">Choose role or configure scopes below</option>
          {roles.map((role) => <option key={role.id} value={role.id} className="bg-[#0a0d16]">{role.name}</option>)}
        </select>
      </label>}
      <fieldset className="rounded-lg border border-white/10 p-3">
        <legend className="px-1 text-xs font-semibold uppercase tracking-wider text-slate-500">Key permissions</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {AVAILABLE_SCOPES.map(([value, label]) => <label key={value} className="flex items-center gap-2 text-xs text-slate-300">
            <input type="checkbox" checked={scopes.includes(value)} onChange={(event) => setScopes((current) => event.target.checked ? [...current, value] : current.filter((scope) => scope !== value))} className="accent-cyan-400" />
            {label}
          </label>)}
        </div>
      </fieldset>
      {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}
      <div className="divide-y divide-white/5 rounded-xl border border-white/10">
        {keys.length === 0 && <p className="px-4 py-6 text-sm text-slate-500">No API keys have been created yet.</p>}
        {keys.map((key) => <div key={key.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
          <KeyRound className="h-4 w-4 text-cyan-300" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{key.name}</p>
            <p className="text-xs text-slate-500">{key.scopes?.join(', ') || 'Full account access'}</p>
            <p className="font-mono text-xs text-slate-500">{key.key_prefix}… · {key.last_used_at ? `last used ${new Date(key.last_used_at).toLocaleString()}` : 'not used yet'}</p>
          </div>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${key.revoked_at ? 'bg-slate-500/10 text-slate-400' : 'bg-emerald-400/10 text-emerald-300'}`}>
            {key.revoked_at ? 'Revoked' : 'Active'}
          </span>
          {!key.revoked_at && <button aria-label={`Revoke ${key.name}`} onClick={() => revoke(key.id)} className="rounded-md p-2 text-slate-500 hover:bg-red-400/10 hover:text-red-300"><Trash2 className="h-4 w-4" /></button>}
        </div>)}
      </div>
    </div>
  );
}
