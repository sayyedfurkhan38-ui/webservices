import Link from 'next/link';
import {
  Cpu, HardDrive, Sparkles, Globe, ShieldCheck, Wallet, Search, ArrowRight, Check,
} from 'lucide-react';
import SiteHeader from '@/components/SiteHeader';
import Hero from '@/components/Hero';
import AuthCtas from '@/components/AuthCtas';
import { SERVICE_CATEGORIES, TOTAL_SERVICES, getCategoryConsoleHref } from '@/lib/services';

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Cpu, HardDrive, Sparkles, Globe, ShieldCheck, Wallet,
};

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#07090f] text-slate-200">
      <SiteHeader />
      <Hero />

      {/* Platform capabilities */}
      <section className="border-y border-white/5 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-4 py-10 text-center sm:px-6 md:grid-cols-4">
          {[
            ['CWS Compute & GPU Fabric', 'Virtual machines and accelerated workloads'],
            ['CWS S3 Object Storage Core', 'Durable S3-compatible object storage'],
            ['CWS Global Edge CDN', 'Global delivery and DNS'],
            ['CWS AI Inference Engine', 'Model serving and inference'],
            ['CWS Managed SQL & Cache Engine', 'Managed databases and cache'],
            ['CWS Enterprise Messaging & Control Plane', 'Email, alerts, and platform controls'],
          ].map(([big, small]) => (
            <div key={small}>
              <div className="text-lg font-semibold text-white">
                {big}
              </div>
              <div className="mt-1 text-sm text-slate-500">{small}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Service explorer */}
      <section id="services" className="mx-auto max-w-7xl px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-bold tracking-tight text-white">
            {TOTAL_SERVICES} cloud workflows across {SERVICE_CATEGORIES.length} console areas.
          </h2>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-400">
            Workloads and account tools that connect to the provider APIs configured for this deployment.
          </p>
        </div>

        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {SERVICE_CATEGORIES.map((cat) => {
            const Icon = ICONS[cat.icon] || Cpu;
            return (
              <Link
                key={cat.id}
                href={getCategoryConsoleHref(cat.id)}
                id={cat.id}
                className="group relative flex flex-col rounded-xl border border-white/10 bg-white/[0.03] p-5 transition-all hover:-translate-y-0.5 hover:border-cyan-400/40 hover:bg-white/[0.05]"
              >
                <span className="mb-4 inline-flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
                  <Icon className="h-5 w-5 text-cyan-300" />
                </span>
                <h3 className="text-[15px] font-semibold text-white">{cat.name}</h3>
                <p className="mt-1.5 flex-1 text-[13px] leading-relaxed text-slate-500">{cat.blurb}</p>
                <span className="mt-4 flex items-center gap-1.5 text-[12px] font-medium text-slate-400 transition-colors group-hover:text-cyan-300">
                  {cat.items.length} services · Open Console
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            );
          })}
        </div>

        <div className="mt-8 text-center">
          <Link
            href="/services"
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:border-cyan-400/40 hover:text-white"
          >
            <Search className="h-4 w-4" /> Browse all {TOTAL_SERVICES} services with pricing
          </Link>
        </div>
      </section>

      {/* Current platform capabilities */}
      <section className="border-t border-white/5 bg-white/[0.02]">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-white">Connected infrastructure, clearly scoped</h2>
            <ul className="mt-8 space-y-4">
              {[
                'Provision virtual machines and GPU capacity through CWS Compute & GPU Fabric.',
                'Create durable object buckets through CWS S3 Object Storage Core.',
                'Deliver content globally through CWS Global Edge CDN.',
                'Run model requests through CWS AI Inference Engine with wallet metering.',
                'Manage databases, cache, messaging, and platform controls from one console.',
              ].map((point) => (
                <li key={point} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-400/15">
                    <Check className="h-3 w-3 text-emerald-400" />
                  </span>
                  <span className="text-[15px] leading-relaxed text-slate-300">{point}</span>
                </li>
              ))}
            </ul>
          </div>
          <div className="flex flex-col justify-center border-l border-white/10 pl-6">
            <Wallet className="h-6 w-6 text-cyan-300" />
            <h3 className="mt-4 text-lg font-semibold text-white">Prepaid wallet metering</h3>
            <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-400">
              Compute and inference usage is recorded against your wallet. Rates shown in the console apply to supported plans; provider-priced services use their provider billing terms.
            </p>
            <Link href="/console/billing" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-cyan-300 hover:text-cyan-200">
              Open wallet &amp; billing <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* CTA + footer */}
      <footer className="border-t border-white/5">
        <div className="mx-auto max-w-7xl px-4 py-16 text-center sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight text-white">Ready to deploy in 60 seconds?</h2>
          <p className="mx-auto mt-3 max-w-lg text-slate-400">
            Start with a ₹0 wallet. Deposit funds when you are ready to launch or scale.
          </p>
          <AuthCtas variant="footer" />
          <div className="mt-14 flex flex-col items-center justify-between gap-4 border-t border-white/5 pt-8 text-[13px] text-slate-600 md:flex-row">
            <span>© 2026 CrunchWeb Services.</span>
            <div className="flex gap-6">
              <Link href="/academy" className="hover:text-slate-300">Academy</Link>
              <Link href="/services" className="hover:text-slate-300">Services</Link>
              <Link href="/pricing" className="hover:text-slate-300">Pricing</Link>
              <Link href="/console" className="hover:text-slate-300">Console</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
