'use client';

import { useEffect, useState } from 'react';
import { KeyRound, Plus, Trash2 } from 'lucide-react';

interface SshKeyRecord {
  id: string;
  key_type: string;
  fingerprint: string;
  created_at: string;
}

export default function SshKeyManager() {
  const [keys, setKeys] = useState<SshKeyRecord[]>([]);
  const [publicKey, setPublicKey] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    const response = await fetch('/api/console/ssh-keys', { cache: 'no-store' });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Could not load SSH keys.');
    setKeys(result.keys);
  };

  useEffect(() => {
    void load().catch((cause: unknown) => setError(cause instanceof Error ? cause.message : 'Could not load SSH keys.'));
  }, []);

  const add = async () => {
    setError('');
    try {
      const response = await fetch('/api/console/ssh-keys', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ public_key: publicKey }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not register SSH key.');
      setPublicKey('');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not register SSH key.');
    }
  };

  const remove = async (id: string) => {
    if (!window.confirm('Remove this SSH public key from your account?')) return;
    setError('');
    try {
      const response = await fetch(`/api/console/ssh-keys?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not remove SSH key.');
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not remove SSH key.');
    }
  };

  return <div className="space-y-4">
    <div><h3 className="text-base font-semibold text-white">SSH public keys</h3><p className="mt-1 text-sm text-slate-400">Only public keys are accepted. Private keys remain on your device.</p></div>
    <textarea value={publicKey} onChange={(event) => setPublicKey(event.target.value)} rows={3} placeholder="ssh-ed25519 AAAA… workstation" className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 font-mono text-xs text-white placeholder:text-slate-600" />
    <button onClick={add} disabled={!publicKey.trim()} className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/30 px-4 py-2 text-sm font-semibold text-cyan-200 disabled:opacity-50"><Plus className="h-4 w-4" />Register public key</button>
    {error && <p role="alert" className="rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200">{error}</p>}
    <div className="divide-y divide-white/5 rounded-xl border border-white/10">
      {keys.length === 0 && <p className="px-4 py-5 text-sm text-slate-500">No SSH public keys registered.</p>}
      {keys.map((key) => <div key={key.id} className="flex items-center gap-3 px-4 py-3"><KeyRound className="h-4 w-4 text-violet-300" /><div className="min-w-0 flex-1"><p className="text-sm text-white">{key.key_type}</p><p className="truncate font-mono text-xs text-slate-500">{key.fingerprint}</p></div><button aria-label="Remove SSH public key" onClick={() => remove(key.id)} className="rounded-md p-2 text-slate-500 hover:text-red-300"><Trash2 className="h-4 w-4" /></button></div>)}
    </div>
  </div>;
}
