'use client';

import { useEffect, useRef, useState } from 'react';
import { Clipboard, Ellipsis, FileText, Loader2, Play, RotateCcw, Square, Trash2, X } from 'lucide-react';
import type { CloudResource } from '@/lib/types';

type ResourceAction = 'start' | 'stop' | 'reboot' | 'copy_endpoint' | 'view_logs' | 'terminate';

export default function ResourceActionsMenu({ resource, onChanged }: { resource: CloudResource; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ResourceAction | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [logs, setLogs] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  if (resource.kind !== 'compute' && resource.kind !== 'gpu') return null;
  const sandbox = resource.hourly_rate === 0 && resource.status_detail?.endsWith(' · sandbox test-launch');
  const actions: { id: ResourceAction; label: string; icon: typeof Play; disabled?: boolean; danger?: boolean }[] = [
    { id: 'start', label: 'Start', icon: Play, disabled: resource.status === 'running' },
    { id: 'stop', label: 'Stop', icon: Square, disabled: resource.status !== 'running' },
    { id: 'reboot', label: 'Reboot', icon: RotateCcw, disabled: resource.status !== 'running' },
    { id: 'copy_endpoint', label: 'Copy endpoint', icon: Clipboard, disabled: sandbox },
    { id: 'view_logs', label: 'View logs', icon: FileText, disabled: sandbox },
    { id: 'terminate', label: 'Terminate', icon: Trash2, danger: true },
  ];

  const run = async (action: ResourceAction) => {
    if (action === 'terminate' && !window.confirm(`Terminate "${resource.name}"? This action cannot be undone.`)) return;
    setBusy(action);
    setError('');
    setToast('');
    setOpen(false);
    try {
      const response = await fetch(`/api/resources/${encodeURIComponent(resource.id)}/actions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `Could not ${action.replace('_', ' ')} resource.`);
      if (action === 'copy_endpoint') {
        if (typeof result.endpoint === 'string' && result.endpoint) {
          await navigator.clipboard.writeText(result.endpoint);
          setToast('Endpoint copied');
          window.setTimeout(() => setToast(''), 1800);
        }
      } else if (action === 'view_logs') {
        setLogs(typeof result.logs === 'string' ? result.logs : JSON.stringify(result.logs ?? result, null, 2));
      } else {
        onChanged();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Resource action failed.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={menuRef} className="relative inline-flex items-center gap-1">
      {toast && <span className="text-[11px] font-medium text-emerald-300">{toast}</span>}
      <button
        aria-label={`Actions for ${resource.name}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="rounded-md p-2 text-slate-400 hover:bg-white/10 hover:text-white"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ellipsis className="h-4 w-4" />}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full z-30 mt-1 min-w-44 rounded-lg border border-white/10 bg-[#0b101a] p-1 shadow-xl">
          {actions.map(({ id, label, icon: Icon, disabled, danger }) => (
            <button
              key={id}
              role="menuitem"
              disabled={disabled || !!busy}
              onClick={() => run(id)}
              className={`flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs disabled:cursor-not-allowed disabled:opacity-40 ${
                danger ? 'text-red-300 hover:bg-red-400/10' : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      )}
      {error && (
        <div role="alert" className="absolute right-0 top-full z-40 mt-1 w-64 rounded-lg border border-red-400/30 bg-[#190d13] p-3 text-xs leading-relaxed text-red-200">
          {error}
        </div>
      )}
      {logs !== null && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={`${resource.name} logs`}>
          <div className="w-full max-w-3xl rounded-xl border border-white/10 bg-[#0b101a] p-5">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold text-white">Provider logs · {resource.name}</h3>
              <button aria-label="Close logs" onClick={() => setLogs(null)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <pre className="mt-4 max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg bg-black/40 p-4 font-mono text-xs text-slate-300">
              {logs}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
