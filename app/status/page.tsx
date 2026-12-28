import Link from 'next/link';
import { Activity, Mail } from 'lucide-react';
import ServiceHealth from '@/components/ServiceHealth';

export default function StatusPage() {
  return (
    <main className="min-h-[70vh] bg-[#07090f] px-4 py-16 text-slate-200 sm:px-6">
      <section className="mx-auto max-w-3xl rounded-2xl border border-white/10 bg-white/[0.03] p-8 sm:p-10">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-400/10 text-cyan-300">
          <Activity className="h-6 w-6" />
        </div>
        <h1 className="mt-6 text-3xl font-bold tracking-tight text-white">System Status</h1>
        <p className="mt-3 leading-7 text-slate-400">
          These read-only checks show configuration or provider reachability. They do not verify provisioning, billing, or production readiness.
        </p>
        <div className="mt-7">
          <ServiceHealth />
        </div>
        <Link
          href="/contact"
          className="mt-7 inline-flex items-center gap-2 rounded-lg border border-cyan-300/30 px-4 py-2.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-300/10"
        >
          <Mail className="h-4 w-4" /> Contact support
        </Link>
      </section>
    </main>
  );
}
