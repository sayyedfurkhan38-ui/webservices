'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bot, Loader2, MessageCircle, Mic, Minimize2, Send, X } from 'lucide-react';

type Message = { role: 'user' | 'assistant'; content: string };
type SpeechRecognitionResult = { 0: { transcript: string }; isFinal: boolean };
type SpeechRecognitionEvent = { resultIndex: number; results: ArrayLike<SpeechRecognitionResult> };
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
interface SpeechRecognitionConstructor {
  new (): SpeechRecognitionLike;
}

const QUICK_QUESTIONS = [
  'What does a 4-vCPU VM cost?',
  'Which providers power the cloud services?',
  'How can I start a cloud PoC?',
];

export default function SupportChatWidget() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([
    { role: 'assistant', content: 'Hello, I’m Aria — CrunchWebServices support. Ask me about supported cloud workflows, console rates, training, or onboarding.' },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const listRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, open]);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  const send = async (text = input) => {
    const prompt = text.trim();
    if (!prompt || sending) return;
    const next = [...messages, { role: 'user' as const, content: prompt }];
    setMessages(next);
    setInput('');
    setError('');
    setSending(true);
    try {
      const response = await fetch('/api/support-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: next.slice(-10) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Aria is unavailable right now.');
      setMessages((current) => [...current, { role: 'assistant', content: result.message }]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Aria could not respond. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const startVoice = () => {
    const speechWindow = window as Window & {
      SpeechRecognition?: SpeechRecognitionConstructor;
      webkitSpeechRecognition?: SpeechRecognitionConstructor;
    };
    const SpeechRecognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError('Voice input is not supported in this browser. You can type your question instead.');
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.lang = navigator.language || 'en-US';
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[event.resultIndex]?.[0]?.transcript;
      if (transcript) setInput((value) => `${value}${value ? ' ' : ''}${transcript}`);
    };
    recognition.onerror = () => {
      setError('Voice input could not be captured. Check microphone permissions or type your question.');
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
      recognitionRef.current = null;
    };
    recognitionRef.current = recognition;
    setError('');
    setListening(true);
    try {
      recognition.start();
    } catch {
      recognitionRef.current = null;
      setListening(false);
      setError('Voice input could not start. Check microphone permissions or type your question.');
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-[60]">
      {open && <section aria-label="Aria support chat" className="mb-3 flex h-[min(620px,calc(100vh-7rem))] w-[min(390px,calc(100vw-2.5rem))] flex-col overflow-hidden rounded-2xl border border-cyan-300/20 bg-[#090e18] shadow-2xl shadow-black/50">
        <header className="flex items-center gap-3 border-b border-white/10 bg-gradient-to-r from-cyan-400/[0.12] to-violet-400/[0.08] p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-300/15"><Bot className="h-5 w-5 text-cyan-200" /></span>
          <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-semibold text-white">Aria — CrunchWebServices AI Architect</h2><p className="mt-0.5 text-[11px] text-emerald-300">Official cloud sales &amp; support assistant</p></div>
          <button onClick={() => setOpen(false)} aria-label="Minimize Aria chat" className="rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"><Minimize2 className="h-4 w-4" /></button>
        </header>
        <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
          {messages.map((message, index) => <div key={`${message.role}-${index}`} className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${message.role === 'assistant' ? 'bg-white/[0.06] text-slate-200' : 'ml-auto bg-cyan-300 text-slate-950'}`}>{message.content}</div>)}
          {messages.length === 1 && <div className="flex flex-wrap gap-2">{QUICK_QUESTIONS.map((question) => <button key={question} onClick={() => void send(question)} className="rounded-full border border-white/10 px-3 py-1.5 text-left text-[11px] text-slate-300 transition-colors hover:border-cyan-300/40 hover:text-cyan-100">{question}</button>)}</div>}
          {sending && <div className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Aria is responding…</div>}
          {error && <p role="alert" className="rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-xs text-red-200">{error}</p>}
        </div>
        <div className="border-t border-white/10 p-3">
          <Link href="/contact" onClick={() => setOpen(false)} className="mb-3 flex items-center justify-center rounded-lg border border-cyan-300/25 bg-cyan-300/[0.07] px-3 py-2 text-xs font-semibold text-cyan-100 hover:bg-cyan-300/[0.12]">Connect with Enterprise Sales</Link>
          <form onSubmit={(event) => { event.preventDefault(); void send(); }} className="flex items-end gap-2">
            <textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send(); } }} rows={1} maxLength={1600} placeholder="Ask about CrunchWebServices…" aria-label="Message Aria" className="max-h-24 min-h-10 flex-1 resize-y rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-cyan-300/40 focus:outline-none" />
            <button type="button" onClick={startVoice} aria-label="Use voice input" className={`rounded-lg border p-2.5 ${listening ? 'border-red-400/40 text-red-300' : 'border-white/10 text-slate-400 hover:text-white'}`}><Mic className="h-4 w-4" /></button>
            <button type="submit" disabled={sending || !input.trim()} aria-label="Send message" className="rounded-lg bg-cyan-300 p-2.5 text-slate-950 hover:bg-cyan-200 disabled:opacity-40"><Send className="h-4 w-4" /></button>
          </form>
          <p className="mt-2 text-center text-[10px] text-slate-600">Aria answers only about CrunchWebServices. Do not submit passwords or secrets.</p>
        </div>
      </section>}
      <button onClick={() => setOpen((value) => !value)} aria-label={open ? 'Close Aria chat' : 'Chat with Aria'} aria-expanded={open} className="ml-auto flex h-14 w-14 items-center justify-center rounded-full border border-cyan-200/30 bg-gradient-to-br from-cyan-300 to-sky-400 text-slate-950 shadow-lg shadow-cyan-900/30 transition-transform hover:scale-105">
        {open ? <X className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
      </button>
    </div>
  );
}
