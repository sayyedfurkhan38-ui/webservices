'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Activity, Cpu, Database, Globe, HardDrive } from 'lucide-react';
import AuthCtas from '@/components/AuthCtas';
import { TOTAL_SERVICES } from '@/lib/services';

export default function Hero() {
  return (
    <section className="relative overflow-hidden pt-16">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(34,211,238,0.08),transparent_60%)]" />
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-16 sm:px-6 lg:grid-cols-2 lg:py-24">
        <div>
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
            <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-300">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-300" />
              Provider-backed services · prepaid wallet
            </span>
          </motion.div>

          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="mt-5 text-4xl font-bold leading-[1.12] tracking-tight text-white sm:text-5xl lg:text-[3.4rem]"
          >
            Enterprise cloud,
            <br />
            <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-violet-400 bg-clip-text text-transparent">
              without the bill shock.
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.16 }}
            className="mt-5 max-w-xl text-[17px] leading-relaxed text-slate-400"
          >
            Provision compute, storage, databases, global delivery, and AI workloads through CrunchWebServices native APIs.
          </motion.p>

          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.24 }}
            className="mt-8"
          >
            <AuthCtas variant="hero" />
            <Link
              href="/services"
              className="inline-flex items-center gap-2 rounded-lg border border-white/15 px-6 py-3 text-[15px] font-semibold text-slate-200 transition-colors hover:border-cyan-400/40 hover:text-white"
            >
              Explore {TOTAL_SERVICES} services
            </Link>
            <Link
              href="/console/storage"
              className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/40 bg-cyan-400/10 px-6 py-3 text-[15px] font-semibold text-cyan-200 transition-colors hover:bg-cyan-400/20"
            >
              <HardDrive className="h-4 w-4" /> S3 Storage
            </Link>
          </motion.div>

          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.36 }}
            className="mt-10 flex flex-wrap gap-3"
          >
            {[
              { icon: Cpu, label: 'CWS Compute & GPU Fabric' },
              { icon: Database, label: 'CWS S3 Object Storage Core' },
              { icon: Globe, label: 'CWS Global Edge CDN' },
              { icon: Activity, label: 'CWS AI Inference Engine' },
            ].map(({ icon: Icon, label }) => (
              <span
                key={label}
                className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3.5 py-2 text-[13px] font-medium text-slate-300"
              >
                <Icon className="h-4 w-4 text-emerald-400" />
                {label}
              </span>
            ))}
          </motion.div>
        </div>

        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.15 }}
          className="relative mx-auto w-full max-w-[540px]"
        >
          <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0a0d16]/95 shadow-2xl shadow-indigo-500/10">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-indigo-400" />
                <span className="text-sm font-semibold text-white">Live Cloud Telemetry</span>
              </div>
              <span className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
                All Systems Operational
              </span>
            </div>
            <div className="grid grid-cols-2 gap-px bg-white/10 md:grid-cols-3">
              {[
                { label: 'Compute', value: 'CWS Compute & GPU Fabric', icon: Cpu, color: 'text-indigo-300', bg: 'bg-indigo-400/10' },
                { label: 'Storage', value: 'CWS S3 Object Storage Core', icon: Database, color: 'text-emerald-300', bg: 'bg-emerald-400/10' },
                { label: 'Edge', value: 'CWS Global Edge CDN', icon: Globe, color: 'text-amber-300', bg: 'bg-amber-400/10' },
                { label: 'AI', value: 'CWS AI Inference Engine', icon: Activity, color: 'text-violet-300', bg: 'bg-violet-400/10' },
                { label: 'Data', value: 'CWS Managed SQL & Cache Engine', icon: Database, color: 'text-sky-300', bg: 'bg-sky-400/10' },
                { label: 'Messaging', value: 'CWS Enterprise Messaging & Control Plane', icon: Globe, color: 'text-rose-300', bg: 'bg-rose-400/10' },
              ].map(({ label, value, icon: Icon, color, bg }) => (
                <div key={label} className="bg-[#0a0d16] p-5">
                  <div className={`mb-3 flex h-9 w-9 items-center justify-center rounded-lg ${bg}`}>
                    <Icon className={`h-4 w-4 ${color}`} />
                  </div>
                  <div className="text-xs text-slate-500">{label}</div>
                  <div className="mt-1 text-sm font-semibold text-slate-200">{value}</div>
                </div>
              ))}
            </div>
            <div className="border-t border-white/10 px-5 py-4">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="text-slate-500">API status</span>
                <span className="text-slate-300">CrunchWebServices API</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                <motion.div
                  initial={{ width: '0%' }}
                  animate={{ width: '100%' }}
                  className="h-full rounded-full bg-gradient-to-r from-indigo-400 via-emerald-400 to-amber-400"
                />
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
