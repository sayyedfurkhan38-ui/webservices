'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Download, File, HardDrive, Loader2, Plus, Trash2, Upload } from 'lucide-react';
import { useConsoleData } from '@/hooks/useConsoleData';
import { isManagedR2BucketDetail, isSandboxBucket } from '@/lib/storageSandbox';
import ResourceActionsMenu from '@/components/ResourceActionsMenu';

interface BucketObject {
  key: string;
  bucket_id: string;
  size_bytes: number | null;
  etag?: string | null;
}

export default function StoragePage() {
  const { resources, refresh } = useConsoleData(5000);
  const [name, setName] = useState('');
  const [tier, setTier] = useState<'standard' | 'archive'>('standard');
  const [creating, setCreating] = useState(false);
  const [testMode, setTestMode] = useState(false);
  const [selectedBucketId, setSelectedBucketId] = useState<string>('');
  const [listing, setListing] = useState<{ id: string; objects: BucketObject[]; cursor: string | null; error: string | null } | null>(null);
  const active = useRef('');
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const buckets = resources.filter((r) => r.kind === 'storage');
  const selectedBucket = buckets.find((bucket) => bucket.id === selectedBucketId);
  const sandbox = !!selectedBucket && isSandboxBucket(selectedBucket.status_detail);
  const objectBucketId = sandbox || (selectedBucket && isManagedR2BucketDetail(selectedBucket.status_detail)) ? selectedBucketId : '';
  const current = listing?.id === objectBucketId ? listing : null;
  const objects = current?.objects ?? [];

  useEffect(() => {
    if (!selectedBucketId && buckets.length > 0) setSelectedBucketId(buckets[0].id);
  }, [buckets, selectedBucketId]);

  const loadObjects = useCallback(async (id: string, cursor?: string) => {
    const query = new URLSearchParams({ bucket_id: id });
    if (cursor) query.set('cursor', cursor);
    try {
      const res = await fetch(`/api/storage/objects?${query}`, { cache: 'no-store' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !Array.isArray(data?.objects)) throw new Error(data?.error || 'Could not load objects.');
      if (active.current !== id) return;
      const page: BucketObject[] = data.objects;
      setListing((previous) => ({
        id, objects: cursor && previous?.id === id ? Array.from(new Map([...previous.objects, ...page].map((object) => [object.key, object])).values()) : page,
        cursor: typeof data.next_cursor === 'string' ? data.next_cursor : null,
        error: null,
      }));
    } catch (err) {
      if (active.current === id) setListing({ id, objects: [], cursor: null, error: err instanceof Error ? err.message : 'Could not load objects.' });
    }
  }, []);

  useEffect(() => {
    active.current = objectBucketId;
    setListing(null);
    if (objectBucketId) void loadObjects(objectBucketId);
    return () => { active.current = ''; };
  }, [loadObjects, objectBucketId]);

  const create = async () => {
    setCreating(true);
    setMessage(null);
    try {
      const res = await fetch('/api/storage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, tier, test_mode: testMode }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMessage({ ok: false, text: json.error || `Bucket creation failed (${res.status})` });
      } else {
        setMessage({ ok: true, text: testMode ? `Sandbox bucket "${json.resource.name}" created locally.` : `Provider bucket "${json.resource.name}" created.` });
        setSelectedBucketId(json.resource.id);
        setName('');
        await refresh();
      }
    } catch {
      setMessage({ ok: false, text: 'Network error — could not reach the storage API.' });
    } finally {
      setCreating(false);
    }
  };

  const remove = async (id: string, bucketName: string) => {
    if (!confirm(`Delete bucket "${bucketName}"?`)) return;
    try {
      const res = await fetch(`/api/storage?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (res.ok) {
        if (selectedBucketId === id) setSelectedBucketId('');
        await refresh();
      }
    } catch {
      setMessage({ ok: false, text: 'Could not delete the bucket.' });
    }
  };

  const uploadFile = async (file: File, replacement?: BucketObject) => {
    if (!objectBucketId) return;
    setUploading(true);
    setMessage(null);
    try {
      const form = new FormData();
      form.append('bucket_id', objectBucketId);
      form.append('file', file);
      if (replacement?.etag) {
        form.append('key', replacement.key);
        form.append('etag', replacement.etag);
      }
      const res = await fetch('/api/storage/objects', { method: replacement ? 'PUT' : 'POST', body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error || 'Upload failed.');
      setMessage({ ok: true, text: json.storage_mode === 'r2' ? 'Saved in R2: ' + json.object.key : 'Saved in sandbox memory: ' + json.object.key });
      await loadObjects(objectBucketId);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setUploading(false);
    }
  };

  const deleteObj = async (key: string) => {
    if (!objectBucketId) return;
    try {
      const res = await fetch(`/api/storage/objects?bucket_id=${encodeURIComponent(objectBucketId)}&key=${encodeURIComponent(key)}`, { method: 'DELETE' });
      if (!res.ok) {
        const result = await res.json().catch(() => null);
        throw new Error(result?.error || 'Could not delete the object.');
      }
      await loadObjects(objectBucketId);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Could not delete the object.' });
    }
  };

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-8">
        <h1 className="text-2xl font-bold tracking-tight text-white">Object Storage</h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage private Cloudflare R2 objects or try temporary sandbox storage.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-6 lg:col-span-2">
          <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500">Bucket name</label>
          <div className="flex items-center rounded-lg border border-white/10 bg-white/5 focus-within:border-cyan-400/50">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="my-assets"
              className="w-full bg-transparent px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:outline-none"
            />
            <span className="pr-3 text-[11px] text-slate-600">.cws.storage</span>
          </div>

          <label className="mb-1.5 mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-500">Storage class</label>
          <div className="grid gap-2">
            {([
              { key: 'standard', label: 'Standard', price: '10 GB Free', desc: 'Frequently accessed data' },
              { key: 'archive', label: 'Archive', price: '₹2.10/GB-mo', desc: 'Infrequently accessed snapshots' },
            ] as const).map((t) => (
              <button
                key={t.key}
                onClick={() => setTier(t.key)}
                className={`flex items-center justify-between rounded-lg border px-3.5 py-2.5 text-left transition-colors ${
                  tier === t.key
                    ? 'border-cyan-400/60 bg-cyan-400/10'
                    : 'border-white/10 hover:border-white/25'
                }`}
              >
                <span>
                  <span className="block text-sm font-medium text-slate-200">{t.label}</span>
                  <span className="block text-[12px] text-slate-500">{t.desc}</span>
                </span>
                <span className="font-mono text-[12px] text-emerald-400">{t.price}</span>
              </button>
            ))}
          </div>

           <label className="mt-4 flex items-center gap-2 text-sm text-slate-300">
             <input type="checkbox" checked={testMode} onChange={(e) => setTestMode(e.target.checked)} />
             Sandbox bucket (local and temporary)
           </label>

           <button
             onClick={create}
            disabled={creating || !name.trim()}
            className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 py-3 text-sm font-semibold text-[#04121a] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {creating ? 'Creating…' : 'Create bucket'}
          </button>

          {message && (
            <p className={`mt-3 rounded-lg border px-3 py-2 text-[13px] ${
              message.ok
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300'
                : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
            }`}>
              {message.text}
            </p>
          )}
        </div>

        <div className="space-y-6 lg:col-span-3">
          <div>
            <h2 className="mb-3 text-lg font-semibold text-white">Your buckets</h2>
            <div className="space-y-3">
              {buckets.length === 0 && (
                <div className="rounded-xl border border-white/10 p-10 text-center text-slate-500">
                  No buckets yet — create your first one on the left.
                </div>
              )}
              {buckets.map((b) => (
                <div
                  key={b.id}
                  onClick={() => setSelectedBucketId(b.id)}
                  className={`flex cursor-pointer items-center gap-4 rounded-xl border p-4 transition-colors ${
                    selectedBucketId === b.id
                      ? 'border-cyan-400/50 bg-cyan-400/[0.06]'
                      : 'border-white/10 bg-white/[0.03] hover:border-cyan-400/30'
                  }`}
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
                    <HardDrive className="h-5 w-5 text-cyan-300" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-semibold text-white">{b.name}</div>
                    <div className="truncate text-[12px] text-slate-500">{b.status_detail || b.size}</div>
                  </div>
                  <span className="hidden rounded-full bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 sm:block">
                    {b.size}
                  </span>
                  <div onClick={(e) => e.stopPropagation()}>
                    <ResourceActionsMenu resource={b} onChanged={() => void refresh()} />
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); void remove(b.id, b.name); }}
                    className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-400/10 hover:text-red-400"
                    title="Delete bucket"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {selectedBucketId && !objectBucketId && (
            <p className="text-sm text-slate-400">Object access is not enabled for legacy bucket records.</p>
          )}
          {objectBucketId && (
            <div className="rounded-xl border border-white/10 bg-white/[0.025] p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-white">{sandbox ? 'Sandbox objects' : 'R2 objects'}</h3>
                  <p className="text-xs text-slate-500">{sandbox ? 'Temporary server memory only.' : 'Private Cloudflare R2 storage.'} Up to 4 MiB per file.</p>
                </div>
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-3.5 py-2 text-xs font-semibold text-cyan-200 hover:bg-cyan-400/20">
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                  {uploading ? 'Uploading…' : 'Upload file'}
                  <input
                    type="file"
                    className="hidden"
                    disabled={uploading || !current || !!current.error}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void uploadFile(f);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
              </div>
              <div className="divide-y divide-white/5 rounded-lg border border-white/10">
                {current?.error ? <p role="alert" className="px-4 py-6 text-xs text-amber-300">{current.error}</p> : !current ? <p className="px-4 py-6 text-xs">Loading objects…</p> : objects.length === 0 ? <p className="px-4 py-6 text-center text-xs text-slate-500">No objects on this page.</p> : null}
                {objects.map((obj) => (
                  <div key={obj.key} className="flex items-center gap-3 px-4 py-2.5 text-xs">
                    <File className="h-4 w-4 shrink-0 text-cyan-300" />
                    <span className="min-w-0 flex-1 truncate font-mono text-slate-200">{obj.key}</span>
                    <span className="text-slate-500">{obj.size_bytes === null ? '—' : (obj.size_bytes / 1024).toFixed(1) + ' KiB'}</span>
                    <a
                      href={`/api/storage/objects?bucket_id=${encodeURIComponent(selectedBucketId)}&key=${encodeURIComponent(obj.key)}`}
                      className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-cyan-300"
                      title="Download"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                    {obj.etag && !sandbox && (
                      <label className="cursor-pointer px-1.5 text-xs text-cyan-300">
                        Replace
                        <input aria-label={'Replace ' + obj.key} type="file" className="sr-only" disabled={uploading} onChange={(event) => {
                          const file = event.currentTarget.files?.[0];
                          if (file) void uploadFile(file, obj);
                          event.currentTarget.value = '';
                        }} />
                      </label>
                    )}
                    <button
                      onClick={() => void deleteObj(obj.key)}
                      className="rounded p-1.5 text-slate-500 hover:bg-red-400/10 hover:text-red-300"
                      title="Delete object"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              {current?.cursor && <button className="mt-3 text-xs text-cyan-300" onClick={() => { if (current.cursor) void loadObjects(objectBucketId, current.cursor); }}>Load more</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
