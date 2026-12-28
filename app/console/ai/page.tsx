'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Send, Sparkles, Wallet } from 'lucide-react';
import { useConsoleData } from '@/hooks/useConsoleData';

const MODELS = [
  { id: 'meta-llama/llama-3.3-70b-instruct', label: 'Llama 3.3 70B' },
  { id: 'deepseek/deepseek-chat', label: 'DeepSeek V3' },
  { id: 'qwen/qwen-2.5-72b-instruct', label: 'Qwen 2.5 72B' },
  { id: 'mistralai/mistral-small', label: 'Mistral Small' },
];

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  cost?: number;
  providerCostUsd?: number;
  tokens?: number;
}

export default function AiPlaygroundPage() {
  const { wallet, refresh } = useConsoleData(10000);
  const [model, setModel] = useState(MODELS[0].id);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<{ source: string; count: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/ai/models', { cache: 'no-store' })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (!active || !ok || !data) return;
        const count = Array.isArray(data.models) ? data.models.length : 0;
        setCatalogStatus({ source: String(data.source || 'unknown'), count });
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const send = async () => {
    const text = input.trim();
    if (!text || sending) return;
    setError(null);
    setInput('');
    const next = [...messages, { role: 'user' as const, content: text }];
    setMessages(next);
    setSending(true);
    try {
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          messages: next.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || `Inference failed (${res.status})`);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: json.content,
            cost: json.cost_inr,
            providerCostUsd: json.provider_cost_usd,
            tokens: json.usage?.input_tokens + json.usage?.output_tokens,
          },
        ]);
        refresh();
      }
    } catch {
      setError('Network error — could not reach the inference API.');
    } finally {
      setSending(false);
      setTimeout(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }), 50);
    }
  };

  const activeModel = MODELS.find((m) => m.id === model);

  return (
    <div className="flex h-[calc(100vh-0px)] flex-col p-6 lg:p-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white">
            <Sparkles className="h-6 w-6 text-violet-300" /> GenAI Model Playground
          </h1>
          <p className="mt-1 text-sm text-slate-500">CrunchWebServices AI API · billed per token from your wallet</p>
        </div>
        <div className="flex items-center gap-3">
          <select
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-cyan-400/50 focus:outline-none"
          >
            {MODELS.map((m) => (
              <option key={m.id} value={m.id} className="bg-[#0a0d16]">{m.label}</option>
            ))}
          </select>
          <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-semibold text-emerald-400">
            <Wallet className="h-4 w-4" /> ₹{(wallet?.balance ?? 0).toFixed(2)}
          </span>
        </div>
      </header>

      <p className="mb-3 text-xs text-slate-600">
        {activeModel?.label} — wallet charges are billed strictly from provider-reported token cost (₹88/USD).
        {catalogStatus ? ` · Catalog: ${catalogStatus.count} models (${catalogStatus.source})` : ''}
      </p>

      <div
        ref={scrollRef}
        className="flex-1 space-y-4 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.02] p-5"
      >
        {messages.length === 0 && !error && (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <Sparkles className="mb-3 h-8 w-8 text-violet-400/50" />
            <p className="text-sm text-slate-500">Ask anything — every response shows its token cost.</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {['Explain Kubernetes pods in 3 lines', 'Write a SQL query for monthly revenue', 'What is a CDN pull zone?'].map((q) => (
                <button
                  key={q}
                  onClick={() => setInput(q)}
                  className="rounded-full border border-white/10 px-3.5 py-1.5 text-xs text-slate-400 hover:border-violet-400/40 hover:text-violet-200"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[80%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-cyan-400/15 text-cyan-50'
                  : 'border border-white/10 bg-white/[0.05] text-slate-200'
              }`}
            >
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.role === 'assistant' && m.cost !== undefined && (
                <div className="mt-2 flex gap-3 border-t border-white/10 pt-2 text-[11px] text-slate-500">
                  <span>{m.tokens} tokens</span>
                  <span>${m.providerCostUsd?.toFixed(6)} provider cost</span>
                  <span className="font-mono text-emerald-400">−₹{m.cost.toFixed(3)} from wallet</span>
                </div>
              )}
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> {activeModel?.label} is thinking…
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-300">{error}</div>
        )}
      </div>

      <div className="mt-4 flex gap-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && send()}
          placeholder="Message the model… (Enter to send)"
          disabled={sending}
          className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3.5 text-sm text-white placeholder:text-slate-600 focus:border-violet-400/50 focus:outline-none disabled:opacity-50"
        />
        <button
          onClick={send}
          disabled={sending || !input.trim()}
          className="rounded-xl bg-gradient-to-r from-violet-400 to-fuchsia-400 px-5 text-[#12041a] transition-all hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
