'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Loader2, Search, ShieldAlert } from 'lucide-react';
import SiteHeader from '@/components/SiteHeader';
import type { Certificate } from '@/lib/types';

type VerificationResult = {
  learner_name: string;
  course_slug: string;
  course_title: string;
  score: number;
  verification_id: string;
  created_at: string;
  status: 'verified' | 'invalid';
  local_only?: boolean;
};

function localCertificate(id: string): Certificate | null {
  try {
    const stored = JSON.parse(localStorage.getItem('cws-local-certificates') || '[]') as Certificate[];
    return stored.find((certificate) => certificate.verification_id.toUpperCase() === id) || null;
  } catch {
    return null;
  }
}

export default function VerifyPage() {
  const [verificationId, setVerificationId] = useState('');
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get('certificate');
    if (id) setVerificationId(id.toUpperCase());
  }, []);

  const verify = async (event: React.FormEvent) => {
    event.preventDefault();
    const id = verificationId.trim().toUpperCase();
    setVerificationId(id);
    setResult(null);
    setError('');
    if (!/^CWS-CERT-\d{4}-[A-F0-9]{16}$/.test(id)) {
      setError('Enter the full certificate ID in the format CWS-CERT-YYYY-XXXXXXXXXXXXXXXX.');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`/api/certificates?id=${encodeURIComponent(id)}`, { cache: 'no-store' });
      const data = await response.json();
      if (response.ok && data.certificate) {
        setResult(data.certificate as VerificationResult);
      } else {
        const local = localCertificate(id);
        if (local) {
          setResult({
            ...local,
            course_title: local.course_slug,
            status: 'invalid',
            local_only: true,
          });
        } else {
          setError(data.error || 'No certificate matches that ID.');
        }
      }
    } catch {
      const local = localCertificate(id);
      if (local) {
        setResult({
          ...local,
          course_title: local.course_slug,
          status: 'invalid',
          local_only: true,
        });
      } else {
        setError('Verification is unavailable right now. Please try again later.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07090f] text-slate-200">
      <SiteHeader />
      <main className="mx-auto max-w-3xl px-4 pb-24 pt-32 sm:px-6">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">CrunchWebServices Academy</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">Certificate Verification</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-slate-400">
          Verify an Academy certificate using its unique verification ID. Public results confirm the learner name, course, score, and issue date.
        </p>

        <form onSubmit={verify} className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6">
          <label htmlFor="verification-id" className="mb-2 block text-sm font-medium text-slate-200">Verification ID</label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              id="verification-id"
              value={verificationId}
              onChange={(event) => setVerificationId(event.target.value.toUpperCase())}
              placeholder="CWS-CERT-2026-1A2B3C4D5E6F7A8B"
              maxLength={30}
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-[#07090f] px-3.5 py-3 font-mono text-sm text-white placeholder:text-slate-600 focus:border-cyan-300/50 focus:outline-none"
            />
            <button disabled={loading} className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-300 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-200 disabled:opacity-50">
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Verify
            </button>
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-red-300">{error}</p>}
        </form>

        {result && <section aria-live="polite" className={`mt-6 rounded-2xl border p-6 ${result.local_only ? 'border-amber-300/30 bg-amber-300/[0.06]' : result.status === 'verified' ? 'border-emerald-300/30 bg-emerald-300/[0.06]' : 'border-red-300/30 bg-red-300/[0.06]'}`}>
          <div className="flex items-start gap-3">
            {result.local_only || result.status !== 'verified' ? <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" /> : <BadgeCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" />}
            <div className="min-w-0">
              <h2 className={`font-semibold ${result.local_only ? 'text-amber-200' : result.status === 'verified' ? 'text-emerald-200' : 'text-red-200'}`}>
                {result.local_only ? 'Local copy only — not publicly verified' : result.status === 'verified' ? 'Certificate verified' : 'Certificate is not valid'}
              </h2>
              {result.local_only && <p className="mt-1 text-sm text-amber-100/80">This record exists only in this browser. It is not an issuer-confirmed certificate.</p>}
              <dl className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
                <div><dt className="text-slate-500">Learner</dt><dd className="mt-1 break-words text-white">{result.learner_name}</dd></div>
                <div><dt className="text-slate-500">Course</dt><dd className="mt-1 text-white">{result.course_title}</dd></div>
                <div><dt className="text-slate-500">Exam score</dt><dd className="mt-1 text-white">{result.score}%</dd></div>
                <div><dt className="text-slate-500">Issued</dt><dd className="mt-1 text-white">{new Date(result.created_at).toLocaleDateString()}</dd></div>
                <div className="sm:col-span-2"><dt className="text-slate-500">Verification ID</dt><dd className="mt-1 break-all font-mono text-xs text-slate-300">{result.verification_id}</dd></div>
              </dl>
            </div>
          </div>
        </section>}

        <p className="mt-8 text-sm text-slate-500">
          Looking to earn a certificate? <Link href="/academy" className="text-cyan-300 hover:text-cyan-200">Explore free courses and exams</Link>.
        </p>
      </main>
    </div>
  );
}
