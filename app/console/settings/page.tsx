'use client';

import { useEffect, useState } from 'react';
import { useUser } from '@clerk/nextjs';
import { useClerkEnabled } from '@/components/ClerkGuard';
import { useSupabaseAuth } from '@/components/SupabaseAuthProvider';
import { Activity, Building2, CheckCircle2, CircleAlert, KeyRound, Loader2, Play, Save, ShieldCheck, Users, Webhook } from 'lucide-react';
import ApiKeyManager from '@/components/ApiKeyManager';
import SshKeyManager from '@/components/SshKeyManager';
import WebhookManager from '@/components/WebhookManager';

type SettingsTab = 'organization' | 'team' | 'keys' | 'webhooks' | 'activity' | 'diagnostics';

interface DiagnosticCheck {
  id: string;
  name: string;
  status: 'verified' | 'unavailable' | 'not_configured';
  detail: string;
}

interface OrganizationProfile {
  organization_name: string;
  legal_name: string;
  billing_address: string;
  country: string;
  tax_id: string;
}

interface AuditEvent {
  id: number;
  event_type: string;
  target_type: string;
  target_id: string | null;
  summary: string;
  created_at: string;
}

const EMPTY_PROFILE: OrganizationProfile = {
  organization_name: '', legal_name: '', billing_address: '', country: 'IN', tax_id: '',
};

const TABS: { id: SettingsTab; label: string; icon: typeof Building2 }[] = [
  { id: 'organization', label: 'Organization & Tax', icon: Building2 },
  { id: 'team', label: 'Team & IAM', icon: Users },
  { id: 'keys', label: 'API & SSH Keys', icon: KeyRound },
  { id: 'webhooks', label: 'Webhooks', icon: Webhook },
  { id: 'activity', label: 'Activity & Billing Audit', icon: Activity },
  { id: 'diagnostics', label: 'Diagnostics', icon: ShieldCheck },
];

function ClerkTeamAccount() {
  const { user, isLoaded } = useUser();
  return (
    <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-black/10 p-4">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-400/10 text-sm font-semibold text-cyan-200">
        {user?.firstName?.[0] || user?.primaryEmailAddress?.emailAddress?.[0]?.toUpperCase() || 'U'}
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-white">{isLoaded ? user?.fullName || 'Signed-in account' : 'Loading account…'}</p>
        <p className="truncate text-xs text-slate-500">{user?.primaryEmailAddress?.emailAddress || ''}</p>
      </div>
      <span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-slate-300">Current account</span>
    </div>
  );
}

export default function SettingsPage() {
  const clerkEnabled = useClerkEnabled();
  const { user: sbUser } = useSupabaseAuth();
  const [tab, setTab] = useState<SettingsTab>('organization');
  const [profile, setProfile] = useState(EMPTY_PROFILE);
  const [events, setEvents] = useState<AuditEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [diagnostics, setDiagnostics] = useState<DiagnosticCheck[]>([]);
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false);
  const [diagnosticsCheckedAt, setDiagnosticsCheckedAt] = useState('');

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetch('/api/console/organization', { cache: 'no-store' }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load organization profile.');
        return result.profile as OrganizationProfile | null;
      }),
      fetch('/api/console/audit', { cache: 'no-store' }).then(async (response) => {
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not load activity history.');
        return result.events as AuditEvent[];
      }),
    ]).then(([organization, audit]) => {
      if (!active) return;
      if (organization) setProfile(organization);
      setEvents(audit);
    }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : 'Could not load settings.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const saveProfile = async () => {
    setSaving(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch('/api/console/organization', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(profile),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save organization profile.');
      setProfile(result.profile);
      setSuccess('Organization and tax profile saved.');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save organization profile.');
    } finally {
      setSaving(false);
    }
  };

  const update = (key: keyof OrganizationProfile, value: string) => setProfile((current) => ({ ...current, [key]: value }));

  const runDiagnostics = async () => {
    setDiagnosticsBusy(true);
    setError('');
    setSuccess('');
    try {
      const response = await fetch('/api/diagnostics', { method: 'POST', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not run the live system audit.');
      setDiagnostics(result.checks);
      setDiagnosticsCheckedAt(result.checked_at);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not run the live system audit.');
    } finally {
      setDiagnosticsBusy(false);
    }
  };

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-7">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">Control plane</p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">Manage organization details, credentials, integrations, and account audit history.</p>
      </header>

      <div className="mb-6 flex gap-2 overflow-x-auto border-b border-white/10" role="tablist" aria-label="Settings sections">
        {TABS.map(({ id, label, icon: Icon }) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => { setTab(id); setError(''); setSuccess(''); }}
          className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium ${tab === id ? 'border-cyan-300 text-cyan-200' : 'border-transparent text-slate-400 hover:text-white'}`}>
          <Icon className="h-4 w-4" />{label}
        </button>)}
      </div>

      {error && <p role="alert" className="mb-5 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
      {success && <p role="status" className="mb-5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{success}</p>}
      {loading && <p className="mb-4 text-sm text-slate-500">Loading account settings…</p>}

      <section className="max-w-5xl rounded-2xl border border-white/10 bg-white/[0.025] p-5 lg:p-7">
        {tab === 'organization' && <div className="space-y-5">
          <div><h2 className="text-lg font-semibold text-white">Organization &amp; GST / Tax Profile</h2><p className="mt-1 text-sm text-slate-400">Used for billing records and enterprise payment documents.</p></div>
          <div className="grid gap-4 md:grid-cols-2">
            {([
              ['organization_name', 'Organization name'],
              ['legal_name', 'Legal entity name'],
              ['country', 'Country code (ISO 3166-1 alpha-2)'],
              ['tax_id', profile.country === 'IN' ? 'GSTIN (optional)' : 'Tax ID (optional)'],
            ] as const).map(([field, label]) => <label key={field} className="block text-xs font-medium text-slate-400">{label}<input value={profile[field]} onChange={(event) => update(field, event.target.value)} maxLength={field === 'tax_id' ? 32 : 160} className="mt-1.5 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white" /></label>)}
            <label className="block text-xs font-medium text-slate-400 md:col-span-2">Billing address<textarea value={profile.billing_address} onChange={(event) => update('billing_address', event.target.value)} rows={3} maxLength={500} className="mt-1.5 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white" /></label>
          </div>
          <button onClick={saveProfile} disabled={saving || !profile.organization_name.trim()} className="inline-flex items-center gap-2 rounded-lg bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}Save organization profile</button>
        </div>}

        {tab === 'team' && <div className="space-y-5">
          <div><h2 className="text-lg font-semibold text-white">Team Members &amp; IAM Roles</h2><p className="mt-1 text-sm text-slate-400">Organization-level team invites and role assignment require organization IAM provisioning.</p></div>
          {sbUser ? (
            <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-black/10 p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-400/10 text-sm font-semibold text-cyan-200">
                {(sbUser.full_name || sbUser.email || 'U')[0].toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">{sbUser.full_name}</p>
                <p className="truncate text-xs text-slate-500">{sbUser.email}</p>
              </div>
              <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2.5 py-1 text-xs capitalize text-cyan-200">
                {sbUser.provider.replace('_oidc', '')}
              </span>
            </div>
          ) : clerkEnabled ? (
            <ClerkTeamAccount />
          ) : (
            <div className="flex items-center gap-4 rounded-xl border border-white/10 bg-black/10 p-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-400/10 text-sm font-semibold text-cyan-200">CW</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white">CrunchWebServices Workspace</p>
                <p className="truncate text-xs text-slate-500">Not signed in</p>
              </div>
              <span className="rounded-full border border-white/10 px-2.5 py-1 text-xs text-slate-300">Guest</span>
            </div>
          )}
          <p className="rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-4 text-sm text-amber-100/80">Organization membership invites are not enabled for this deployment. No invite or role changes are presented as active until external IAM is configured.</p>
        </div>}

        {tab === 'keys' && <div className="space-y-8"><ApiKeyManager /><div className="border-t border-white/10 pt-7"><SshKeyManager /></div></div>}
        {tab === 'webhooks' && <WebhookManager />}
        {tab === 'activity' && <div>
          <div className="mb-4"><h2 className="text-lg font-semibold text-white">Complete Activity &amp; Billing Audit History</h2><p className="mt-1 text-sm text-slate-400">Resource, credential, organization, webhook, and billing changes recorded from the time audit logging was enabled.</p></div>
          <div className="overflow-x-auto rounded-xl border border-white/10">
            <table className="w-full text-sm"><thead className="bg-white/[0.04] text-left text-xs uppercase tracking-wider text-slate-500"><tr><th className="px-4 py-3">Event</th><th className="px-4 py-3">Resource</th><th className="px-4 py-3">Summary</th><th className="px-4 py-3 text-right">Timestamp</th></tr></thead>
              <tbody className="divide-y divide-white/5">{events.length === 0 && <tr><td colSpan={4} className="px-4 py-9 text-center text-slate-500">No recorded activity yet.</td></tr>}
                {events.map((event) => <tr key={event.id}><td className="whitespace-nowrap px-4 py-3 text-cyan-200">{event.target_type} · {event.event_type}</td><td className="px-4 py-3 text-slate-400">{event.target_id || '—'}</td><td className="max-w-md truncate px-4 py-3 text-slate-300">{event.summary}</td><td className="whitespace-nowrap px-4 py-3 text-right text-xs text-slate-500">{new Date(event.created_at).toLocaleString()}</td></tr>)}
              </tbody>
            </table>
          </div>
        </div>}

        {tab === 'diagnostics' && <div className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div><h2 className="text-lg font-semibold text-white">Live System Audit</h2><p className="mt-1 text-sm text-slate-400">Check authenticated responses from the database and configured live providers.</p></div>
            <button type="button" onClick={runDiagnostics} disabled={diagnosticsBusy}
              className="inline-flex items-center gap-2 rounded-lg bg-cyan-300 px-4 py-2.5 text-sm font-semibold text-slate-950 disabled:cursor-not-allowed disabled:opacity-50">
              {diagnosticsBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
              Run Live System Audit
            </button>
          </div>
          {diagnosticsCheckedAt && <p className="text-xs text-slate-500">Last checked {new Date(diagnosticsCheckedAt).toLocaleString()}</p>}
          {diagnostics.length > 0 && <div className="divide-y divide-white/10 border-y border-white/10">
            {diagnostics.map((check) => <div key={check.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div><p className="text-sm font-medium text-white">{check.name}</p><p className="mt-0.5 text-xs text-slate-500">{check.detail}</p></div>
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${check.status === 'verified' ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-amber-400/30 bg-amber-400/10 text-amber-200'}`}>
                {check.status === 'verified' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}
                {check.status === 'verified' ? 'Verified' : check.status === 'not_configured' ? 'Not configured' : 'Unavailable'}
              </span>
            </div>)}
          </div>}
        </div>}
      </section>
    </div>
  );
}
