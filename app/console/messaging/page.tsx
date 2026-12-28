'use client';

import { useState } from 'react';
import { Loader2, Mail, Send } from 'lucide-react';

export default function MessagingPage() {
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const send = async () => {
    setSending(true);
    setMessage(null);
    try {
      const response = await fetch('/api/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, subject, text }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.status !== 'accepted') throw new Error(result.error || `Message delivery failed (${response.status}).`);
      setMessage({ ok: true, text: `Provider accepted the message; delivery is not confirmed. Reference: ${result.id}` });
      setSubject('');
      setText('');
    } catch (cause) {
      setMessage({ ok: false, text: cause instanceof Error ? cause.message : 'Message delivery failed.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-8">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white"><Mail className="h-6 w-6 text-cyan-300" />CWS Enterprise Messaging &amp; Control Plane</h1>
        <p className="mt-1 text-sm text-slate-500">Send transactional email and account alerts from your authenticated console.</p>
      </header>

      <section className="max-w-2xl rounded-xl border border-white/10 bg-white/[0.03] p-6">
        <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-500" htmlFor="recipient">Recipient</label>
        <input id="recipient" type="email" autoComplete="email" value={to} onChange={(event) => setTo(event.target.value)}
          placeholder="name@example.com" className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white placeholder:text-slate-600 focus:border-cyan-400/50 focus:outline-none" />
        <label className="mb-1.5 mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-500" htmlFor="subject">Subject</label>
        <input id="subject" value={subject} onChange={(event) => setSubject(event.target.value)} maxLength={200}
          className="w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white focus:border-cyan-400/50 focus:outline-none" />
        <label className="mb-1.5 mt-4 block text-xs font-semibold uppercase tracking-wider text-slate-500" htmlFor="message">Message</label>
        <textarea id="message" value={text} onChange={(event) => setText(event.target.value)} maxLength={10000} rows={7}
          className="w-full resize-y rounded-lg border border-white/10 bg-white/5 px-3 py-2.5 text-sm text-white focus:border-cyan-400/50 focus:outline-none" />
        <button type="button" onClick={send} disabled={sending || !to.trim() || !subject.trim() || !text.trim()}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-3 text-sm font-semibold text-[#04121a] disabled:cursor-not-allowed disabled:opacity-50">
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{sending ? 'Sending…' : 'Send message'}
        </button>
        {message && <p role={message.ok ? 'status' : 'alert'} className={`mt-4 rounded-lg border px-3 py-2 text-sm ${message.ok ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-300' : 'border-red-400/30 bg-red-400/10 text-red-300'}`}>{message.text}</p>}
      </section>
    </div>
  );
}
