'use client';

import { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';

interface WebhookRecord {
  id: string;
  endpoint_url: string;
  events: string[];
  created_at: string;
}

const EVENTS = ['resource.created', 'resource.updated', 'resource.terminated', 'billing.usage', 'billing.deposit'];

export default function WebhookManager() {
  const [webhooks, setWebhooks] = useState<WebhookRecord[]>([]);
  const [endpoint, setEndpoint] = useState('');
  const [events, setEvents] = useState<string[]>(['resource.created', 'billing.usage']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    const response = await fetch('/api/console/webhooks', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load webhook endpoints.');
    setWebhooks(result.webhooks);
  };

  useEffect(() => {
    void load().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not load webhook endpoints.'));
  }, []);

  const add = async () => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/console/webhooks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint_url: endpoint, events }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not register webhook endpoint.');
      setEndpoint('');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not register webhook endpoint.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setError('');
    try {
      const response = await fetch(`/api/console/webhooks?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not remove webhook endpoint.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove webhook endpoint.');
    }
  };

  return <div className="space-y-4">
    <div><h3 className="text-base font-semibold text-white">Webhook endpoints</h3><p className="mt-1 text-sm text-slate-400">Endpoint configuration is stored securely. Event delivery is not enabled in this deployment.</p></div>
    <input value={endpoint} onChange={(event) => setEndpoint(event.target.value)} placeholder="https://your-service.example/webhooks/cws" className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600" />
    <fieldset className="flex flex-wrap gap-3">
      {EVENTS.map((event) => <label key={event} className="flex items-center gap-2 text-xs text-slate-300"><input type="checkbox" checked={events.includes(event)} onChange={(change) => setEvents((current) => change.target.checked ? [...current, event] : current.filter((value) => value !== event))} className="accent-cyan-300" />{event}</label>)}
    </fieldset>
    <button onClick={add} disabled={busy || !endpoint.trim() || !events.length} className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/30 px-4 py-2 text-sm font-semibold text-cyan-200 disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}Save endpoint</button>
    {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}
    <div className="divide-y divide-white/5 rounded-xl border border-white/10">
      {webhooks.length === 0 && <p className="px-4 py-5 text-sm text-slate-500">No endpoints registered.</p>}
      {webhooks.map((webhook) => <div key={webhook.id} className="flex items-start gap-3 px-4 py-3"><div className="min-w-0 flex-1"><p className="break-all text-sm text-white">{webhook.endpoint_url}</p><p className="mt-1 text-xs text-slate-500">{webhook.events.join(' · ')}</p></div><button aria-label="Remove webhook endpoint" onClick={() => remove(webhook.id)} className="rounded-md p-2 text-slate-500 hover:text-red-300"><Trash2 className="h-4 w-4" /></button></div>)}
    </div>
  </div>;
}
