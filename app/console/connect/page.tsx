'use client';

import { useState } from 'react';
import { ArrowRight, Check, Code2, Copy, KeyRound, Radio, Server, Sparkles } from 'lucide-react';
import Link from 'next/link';
import ApiKeyManager from '@/components/ApiKeyManager';

const API_BASE = 'https://api.crunchwebservices.com/v1';

export default function ConnectPage() {
  const [copied, setCopied] = useState('');
  const copy = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    window.setTimeout(() => setCopied(''), 1500);
  };

  const cliExample = `export CWS_API_KEY="your-generated-key"\ncws-cli auth login\ncws-cli compute instances list\ncws-cli storage buckets list`;
  const restExample = `curl ${API_BASE}/console/data \\\n  -H "Authorization: Bearer $CWS_API_KEY"`;
  const createVmExample = `curl -X POST ${API_BASE}/compute \\\n  -H "Authorization: Bearer $CWS_API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"stream-worker-01","type":"vm","size":"4 vCPU / 8 GB","region":"ap-south-1"}'`;

  return (
    <div className="p-6 lg:p-8">
      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">Developer platform</p>
        <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold tracking-tight text-white"><Code2 className="h-6 w-6 text-cyan-300" /> Enterprise API &amp; Native CLI Connect</h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-400">Connect streaming, fintech, and AI workloads with the first-party CrunchWebServices CLI and REST API. Keys are account-scoped, hashed at rest, and only revealed once.</p>
      </header>

      <section className="mb-8 grid gap-4 md:grid-cols-3">
        {[
          { icon: Radio, title: 'Streaming platforms', description: 'Provision compute and storage for ingest, processing, and delivery workloads.' },
          { icon: Server, title: 'Fintech systems', description: 'Integrate account-scoped cloud operations with explicit prepaid billing.' },
          { icon: Sparkles, title: 'AI engineering teams', description: 'Launch GPU capacity and connect inference applications to the cloud console.' },
        ].map(({ icon: Icon, title, description }) => <article key={title} className="rounded-xl border border-white/10 bg-white/[0.03] p-5"><Icon className="h-5 w-5 text-cyan-300" /><h2 className="mt-3 text-sm font-semibold text-white">{title}</h2><p className="mt-1 text-xs leading-relaxed text-slate-400">{description}</p></article>)}
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.025] p-5 lg:p-7">
          <div className="flex items-start justify-between gap-4"><div><h2 className="flex items-center gap-2 text-lg font-semibold text-white"><Code2 className="h-5 w-5 text-cyan-300" /> Native cws-cli</h2><p className="mt-1 text-sm text-slate-400">Install the first-party CLI from this repository; no external cloud CLI is required.</p></div><Link href="/console/settings" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-cyan-200 hover:text-white">Settings <ArrowRight className="h-3.5 w-3.5" /></Link></div>
          <div className="rounded-lg border border-white/10 bg-black/30 p-4"><p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Install &amp; authenticate</p><pre className="overflow-x-auto text-xs leading-6 text-slate-200"><code>{`npm install --global ./tools/cws-cli\nexport CWS_API_KEY="your-generated-key"\ncws-cli auth login`}</code></pre></div>
          <CodeBlock label="Manage resources" value={cliExample} onCopy={() => copy('cli', cliExample)} copied={copied === 'cli'} />
          <div className="rounded-lg border border-white/10 bg-black/30 p-4"><p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">Available CLI commands</p><ul className="space-y-2 font-mono text-xs text-cyan-100/90"><li>cws-cli compute instances list</li><li>cws-cli compute instances create --name NAME --size SIZE</li><li>cws-cli storage buckets list</li><li>cws-cli storage buckets create --name NAME</li><li>cws-cli billing balance</li></ul></div>
        </section>

        <section className="space-y-5 rounded-2xl border border-white/10 bg-white/[0.025] p-5 lg:p-7">
          <div><h2 className="text-lg font-semibold text-white">Native REST API</h2><p className="mt-1 break-all font-mono text-sm text-cyan-200">{API_BASE}</p><p className="mt-1 text-xs text-slate-500">This deployment must route api.crunchwebservices.com to the application serving the /v1 API rewrite.</p></div>
          <CodeBlock label="Read account resources" value={restExample} onCopy={() => copy('read', restExample)} copied={copied === 'read'} />
          <CodeBlock label="Create a compute instance" value={createVmExample} onCopy={() => copy('create', createVmExample)} copied={copied === 'create'} />
          <div className="rounded-lg border border-amber-400/20 bg-amber-400/[0.05] p-3 text-xs leading-relaxed text-amber-100/80">API keys grant the same account-scoped access as a signed-in console session. Store them in a backend secret manager; never embed them in browser code or mobile apps.</div>
        </section>
      </div>

      <section className="mt-8 rounded-2xl border border-white/10 bg-white/[0.025] p-5 lg:p-7">
        <div className="mb-5 flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/10"><KeyRound className="h-5 w-5 text-cyan-300" /></span><div><h2 className="text-lg font-semibold text-white">Generated API Keys &amp; Secrets</h2><p className="text-sm text-slate-400">Create a key for each environment and revoke it immediately if compromised.</p></div></div>
        <ApiKeyManager />
      </section>
    </div>
  );
}

function CodeBlock({ label, value, onCopy, copied }: { label: string; value: string; onCopy: () => void; copied: boolean }) {
  return <div className="overflow-hidden rounded-lg border border-white/10 bg-black/30">
    <div className="flex items-center justify-between border-b border-white/10 px-4 py-2"><p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</p><button onClick={onCopy} className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy'}</button></div>
    <pre className="overflow-x-auto p-4 text-xs leading-6 text-slate-200"><code>{value}</code></pre>
  </div>;
}
