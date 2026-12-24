'use client';

import { useState } from 'react';
import Link from 'next/link';
import type { Course, Certificate } from '@/lib/types';

export function submitExam(
  courseSlug: string,
  answers: number[],
  learnerName: string
): Promise<{ passed: boolean; score: number; certificate: Certificate | null; error?: string }> {
  return (async () => {
    let serverScore: number | null = null;
    let issuanceError = '';
    try {
      const response = await fetch('/api/certificates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ course_slug: courseSlug, answers, learner_name: learnerName }),
      });
      const result = await response.json();
      if (response.ok && result.certificate) {
        return { passed: true, score: result.score, certificate: result.certificate as Certificate };
      }
      if (result.passed === false && Number.isInteger(result.score)) {
        return { passed: false, score: result.score, certificate: null };
      }
      if (result.passed === true && Number.isInteger(result.score)) {
        serverScore = result.score;
        issuanceError = result.error || '';
      } else {
        return { passed: false, score: 0, certificate: null, error: result.error || 'Exam scoring is temporarily unavailable.' };
      }
    } catch {
      return { passed: false, score: 0, certificate: null, error: 'Exam scoring is unavailable. Please reconnect and submit again.' };
    }
    if (serverScore === null) return { passed: false, score: 0, certificate: null, error: 'Exam scoring is temporarily unavailable.' };

    try {
      const idBytes = crypto.getRandomValues(new Uint8Array(8));
      const suffix = Array.from(idBytes, (byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase();
      const year = new Date().getUTCFullYear();
      const certificate: Certificate = {
        id: crypto.randomUUID(),
        learner_name: learnerName.trim(),
        course_slug: courseSlug,
        score: serverScore,
        verification_id: `CWS-CERT-${year}-${suffix}`,
        created_at: new Date().toISOString(),
        local_only: true,
      };
      const stored = JSON.parse(localStorage.getItem('cws-local-certificates') || '[]') as Certificate[];
      localStorage.setItem('cws-local-certificates', JSON.stringify([...stored, certificate]));
      return {
        passed: true,
        score: serverScore,
        certificate,
        error: issuanceError || 'Saved only in this browser. Public verification is unavailable until it can be saved online.',
      };
    } catch {
      return { passed: true, score: serverScore, certificate: null, error: 'Could not save the certificate locally or online. Please try again.' };
    }
  })();
}

export function CertificateCard({
  course,
  certificate,
  onRetake,
}: {
  course: Course;
  certificate: Certificate;
  onRetake: () => void;
}) {
  const [printing, setPrinting] = useState(false);

  const downloadPdf = async () => {
    setPrinting(true);
    try {
      const { default: jsPDF } = await import('jspdf');
      const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
      const W = 297;
      const H = 210;

      // Background
      doc.setFillColor(10, 13, 22);
      doc.rect(0, 0, W, H, 'F');

      // Border frame
      doc.setDrawColor(34, 211, 238);
      doc.setLineWidth(1.2);
      doc.rect(10, 10, W - 20, H - 20);
      doc.setLineWidth(0.3);
      doc.rect(13, 13, W - 26, H - 26);

      // Accent bar
      doc.setFillColor(139, 92, 246);
      doc.rect(10, 10, 4, H - 20, 'F');
      doc.setFillColor(34, 211, 238);
      doc.rect(10, 10, W, 4, 'F');

      // Brand
      doc.setTextColor(103, 232, 249);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('CRUNCHWEBSERVICES', W / 2, 32, { align: 'center' });
      doc.setTextColor(148, 163, 184);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text('by CrunchWeb Services', W / 2, 38, { align: 'center' });

      doc.setTextColor(255, 255, 255);
      doc.setFontSize(30);
      doc.text('Certificate of Completion', W / 2, 62, { align: 'center' });

      doc.setFontSize(11);
      doc.setTextColor(148, 163, 184);
      doc.text('This certifies that', W / 2, 82, { align: 'center' });

      doc.setFontSize(26);
      doc.setTextColor(103, 232, 249);
      doc.setFont('helvetica', 'bold');
      doc.text(certificate.learner_name, W / 2, 98, { align: 'center' });

      doc.setFontSize(11);
      doc.setTextColor(148, 163, 184);
      doc.setFont('helvetica', 'normal');
      doc.text('has successfully completed the course', W / 2, 112, { align: 'center' });

      doc.setFontSize(18);
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.text(course.title, W / 2, 126, { align: 'center' });

      doc.setFontSize(12);
      doc.setTextColor(110, 231, 183);
      doc.setFont('helvetica', 'normal');
      doc.text(`Score: ${certificate.score}%  ·  PASSED`, W / 2, 142, { align: 'center' });

      doc.setFontSize(9);
      doc.setTextColor(148, 163, 184);
      doc.text(`Verification ID: ${certificate.verification_id}`, W / 2, 170, { align: 'center' });
      if (certificate.local_only) {
        doc.setTextColor(251, 191, 36);
        doc.text('LOCAL COPY — NOT PUBLICLY VERIFIED', W / 2, 164, { align: 'center' });
      }
      doc.text(
        `Issued ${new Date(certificate.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })} · Free Cloud Academy`,
        W / 2,
        177,
        { align: 'center' }
      );

      doc.save(`CrunchWebServices-Certificate-${course.slug}.pdf`);
    } finally {
      setPrinting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-cyan-400/30 bg-gradient-to-b from-cyan-400/[0.08] to-violet-500/[0.06] p-8 text-center">
      <div className="text-xs font-semibold uppercase tracking-[0.25em] text-cyan-300">CrunchWebServices Academy</div>
      <h2 className="mt-3 text-2xl font-bold text-white">Certificate earned — {certificate.score}%</h2>
      <p className="mt-2 text-sm text-slate-400">
        {course.title} · issued to <span className="font-semibold text-cyan-200">{certificate.learner_name}</span>
      </p>
      <p className="mt-1 font-mono text-[12px] text-slate-500">Verification ID: {certificate.verification_id}</p>
      {certificate.local_only ? (
        <p className="mx-auto mt-3 max-w-lg text-xs text-amber-300">
          This certificate is stored only in this browser and is not publicly verifiable. Reconnect and retake the exam to issue it online.
        </p>
      ) : (
        <Link href={`/verify?certificate=${encodeURIComponent(certificate.verification_id)}`} className="mt-2 inline-block text-xs text-cyan-300 hover:text-cyan-200">
          Verify certificate publicly
        </Link>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          onClick={downloadPdf}
          disabled={printing}
          className="rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-2.5 text-sm font-semibold text-[#04121a] hover:brightness-110 disabled:opacity-50"
        >
          {printing ? 'Generating…' : 'Download PDF certificate'}
        </button>
        <button
          onClick={() => window.print()}
          className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:border-cyan-400/40"
        >
          Print
        </button>
        <button
          onClick={onRetake}
          className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-400 hover:text-white"
        >
          Retake exam
        </button>
        <Link href="/academy" className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-400 hover:text-white">
          Back to courses
        </Link>
      </div>
    </div>
  );
}
