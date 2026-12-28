'use client';

import { useState } from 'react';
import { Globe2, Loader2, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';

interface DnsZone {
  id: string;
  name: string;
  status: string;
  name_servers: string[];
}

interface DnsRecord {
  id: string;
  zone_id: string;
  type: 'A' | 'AAAA' | 'CNAME' | 'TXT' | 'MX' | 'NS';
  name: string;
  content: string;
  ttl: number;
  proxied: boolean;
}

const DNS_TYPES: DnsRecord['type'][] = ['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'NS'];

export default function CloudflareDnsPanel() {
  const [zones, setZones] = useState<DnsZone[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [loadingZones, setLoadingZones] = useState(false);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [type, setType] = useState<DnsRecord['type']>('A');
  const [name, setName] = useState('');
  const [content, setContent] = useState('');
  const [ttl, setTtl] = useState('1');
  const [proxied, setProxied] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const loadZones = async () => {
    setLoadingZones(true);
    setMessage(null);
    try {
      const res = await fetch('/api/networking/dns', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to load Cloudflare zones (${res.status}).`);
      const list = Array.isArray(data.zones) ? data.zones as DnsZone[] : [];
      setZones(list);
      if (list.length > 0 && !selectedZoneId) {
        setSelectedZoneId(list[0].id);
        void loadRecords(list[0].id);
      }
      if (list.length === 0) setMessage({ ok: true, text: 'No authorized Cloudflare zones returned for this token.' });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Cloudflare DNS lookup failed.' });
    } finally {
      setLoadingZones(false);
    }
  };

  const loadRecords = async (zoneId: string) => {
    if (!zoneId) return;
    setLoadingRecords(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/networking/dns?zone_id=${encodeURIComponent(zoneId)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Failed to load DNS records (${res.status}).`);
      setRecords(Array.isArray(data.records) ? data.records : []);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Failed to load DNS records.' });
    } finally {
      setLoadingRecords(false);
    }
  };

  const submitRecord = async () => {
    if (!selectedZoneId) return;
    setSaving(true);
    setMessage(null);
    try {
      const payload = {
        zone_id: selectedZoneId,
        ...(editingId ? { record_id: editingId } : {}),
        type,
        name: name.trim(),
        content: content.trim(),
        ttl: Number(ttl) || 1,
        proxied,
      };
      const res = await fetch('/api/networking/dns', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `DNS record save failed (${res.status}).`);
      setMessage({ ok: true, text: `${editingId ? 'Updated' : 'Created'} ${type} record "${name.trim()}".` });
      setEditingId(null);
      setName('');
      setContent('');
      setTtl('1');
      setProxied(false);
      await loadRecords(selectedZoneId);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not save DNS record.' });
    } finally {
      setSaving(false);
    }
  };

  const deleteRecord = async (recordId: string) => {
    if (!selectedZoneId) return;
    setSaving(true);
    setMessage(null);
    try {
      const res = await fetch(`/api/networking/dns?zone_id=${encodeURIComponent(selectedZoneId)}&record_id=${encodeURIComponent(recordId)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `DNS delete failed (${res.status}).`);
      setMessage({ ok: true, text: 'DNS record deleted from Cloudflare.' });
      await loadRecords(selectedZoneId);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Could not delete DNS record.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mt-10 rounded-xl border border-white/10 bg-white/[0.03] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold text-white">
            <Globe2 className="h-5 w-5 text-cyan-300" /> Authoritative DNS (Cloudflare API v4)
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Manage A, AAAA, CNAME, TXT, MX, and NS records directly on Cloudflare zones. Requires CLOUDFLARE_API_TOKEN (Zone DNS Edit).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadZones()}
          disabled={loadingZones}
          className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:border-cyan-400/40 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingZones ? 'animate-spin' : ''}`} />
          {zones.length > 0 ? 'Refresh Zones' : 'Load Cloudflare Zones'}
        </button>
      </div>

      {message && (
        <p className={`mt-4 rounded-lg border px-3 py-2 text-xs ${
          message.ok ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200' : 'border-red-400/30 bg-red-400/10 text-red-200'
        }`}>
          {message.text}
        </p>
      )}

      {zones.length > 0 && (
        <div className="mt-5 space-y-5">
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedZoneId}
              onChange={(e) => {
                setSelectedZoneId(e.target.value);
                void loadRecords(e.target.value);
              }}
              className="rounded-lg border border-white/15 bg-[#0a0d16] px-3 py-2 text-sm text-white focus:border-cyan-400/50 focus:outline-none"
            >
              {zones.map((z) => (
                <option key={z.id} value={z.id}>{z.name} ({z.status})</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void loadRecords(selectedZoneId)}
              disabled={loadingRecords}
              className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-300 hover:bg-white/5"
            >
              {loadingRecords ? 'Loading…' : 'Reload Records'}
            </button>
          </div>

          <div className="grid gap-2 sm:grid-cols-6">
            <select
              value={type}
              onChange={(e) => setType(e.target.value as DnsRecord['type'])}
              className="rounded-lg border border-white/10 bg-[#0a0d16] px-2.5 py-2 text-xs text-white"
            >
              {DNS_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="www or @"
              className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-slate-600 sm:col-span-2"
            />
            <input
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="203.0.113.10 or target"
              className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder:text-slate-600 sm:col-span-2"
            />
            <button
              type="button"
              onClick={() => void submitRecord()}
              disabled={saving || !name.trim() || !content.trim()}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-400 px-3 py-2 text-xs font-semibold text-slate-950 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
              {editingId ? 'Save' : 'Add'}
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-white/10">
            <table className="w-full text-xs">
              <thead className="bg-white/[0.04] text-left uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2.5">Type</th>
                  <th className="px-3 py-2.5">Name</th>
                  <th className="px-3 py-2.5">Content</th>
                  <th className="px-3 py-2.5">TTL</th>
                  <th className="px-3 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {records.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-6 text-center text-slate-500">No DNS records loaded for this zone.</td>
                  </tr>
                )}
                {records.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.02]">
                    <td className="px-3 py-2 font-mono text-cyan-300">{r.type}</td>
                    <td className="px-3 py-2 text-slate-200">{r.name}</td>
                    <td className="max-w-xs truncate px-3 py-2 font-mono text-slate-400">{r.content}</td>
                    <td className="px-3 py-2 text-slate-400">{r.ttl === 1 ? 'Auto' : `${r.ttl}s`}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(r.id);
                          setType(r.type);
                          setName(r.name);
                          setContent(r.content);
                          setTtl(String(r.ttl || 1));
                          setProxied(Boolean(r.proxied));
                        }}
                        className="mr-2 rounded p-1 text-slate-400 hover:bg-white/10 hover:text-white"
                        title="Edit record"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void deleteRecord(r.id)}
                        className="rounded p-1 text-slate-500 hover:bg-red-400/10 hover:text-red-400"
                        title="Delete record"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
