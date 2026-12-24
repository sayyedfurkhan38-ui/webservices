'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabase';
import {
  ArrowLeft, BookOpen, Award, ChevronRight, CheckCircle2, XCircle,
  Loader2, ArrowRight, User,
} from 'lucide-react';
import type { Course, ExamQuestion, Certificate } from '@/lib/types';
import { CertificateCard, submitExam } from '@/components/academy/certificate';

type Phase = 'lessons' | 'exam' | 'result';

export default function CoursePage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const slug = params?.slug;

  const [course, setCourse] = useState<Course | null>(null);
  const [questions, setQuestions] = useState<ExamQuestion[]>([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');

  const [phase, setPhase] = useState<Phase>('lessons');
  const [lessonIdx, setLessonIdx] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [currentQ, setCurrentQ] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ passed: boolean; score: number; certificate: Certificate | null; error?: string } | null>(null);
  const [learnerName, setLearnerName] = useState('');
  const [nameNeeded, setNameNeeded] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let active = true;
    Promise.all([
      supabase.from('courses').select('*').eq('slug', slug).maybeSingle(),
      fetch(`/api/academy/exam?course=${encodeURIComponent(slug)}`, { cache: 'no-store' })
        .then(async (response) => ({ ok: response.ok, body: await response.json() })),
    ]).then(([courseResult, exam]) => {
      if (!active) return;
      setCourse((courseResult.data as Course) || null);
      if (courseResult.error) setPageError('Could not load course details. Please refresh.');
      else if (!exam.ok) setPageError(exam.body.error || 'Could not load exam questions. Please refresh.');
      else setQuestions((exam.body.questions as ExamQuestion[]) || []);
      setLoading(false);
    }).catch(() => {
      if (!active) return;
      setPageError('Could not load this course right now. Please refresh.');
      setLoading(false);
    });
    return () => { active = false; };
  }, [slug]);

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-[#07090f] text-slate-500"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  }
  if (!course) {
    return (
      <div className="min-h-screen bg-[#07090f] p-8 text-center text-slate-400">
        {pageError || 'Course not found.'} <Link href="/academy" className="text-cyan-300">Back to Academy</Link>
      </div>
    );
  }

  const startExam = () => {
    setAnswers(new Array(questions.length).fill(-1));
    setCurrentQ(0);
    setPhase('exam');
  };

  const pick = (idx: number) => {
    setAnswers((prev) => {
      const next = [...prev];
      next[currentQ] = idx;
      return next;
    });
  };

  const finishExam = async () => {
    if (!answers.every((a) => a >= 0)) {
      setNameNeeded(false);
      setPhase('exam');
      return;
    }
    const name = learnerName.trim();
    if (!name) {
      setNameNeeded(true);
      return;
    }
    setSubmitting(true);
    const res = await submitExam(course.slug, answers, name);
    setResult(res);
    setSubmitting(false);
    setPhase('result');
  };

  const answered = answers.filter((a) => a >= 0).length;
  const lesson = course.lessons[lessonIdx];

  return (
    <div className="min-h-screen bg-[#07090f] text-slate-200">
      <div className="mx-auto max-w-4xl px-4 pb-20 pt-10 sm:px-6">
        {pageError && <p role="alert" className="mb-5 rounded-lg border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{pageError}</p>}
        <button onClick={() => (phase === 'lessons' ? router.push('/academy') : setPhase('lessons'))} className="inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-cyan-300">
          <ArrowLeft className="h-4 w-4" /> {phase === 'lessons' ? 'All courses' : 'Back to lessons'}
        </button>

        {phase === 'lessons' && (
          <>
            <div className="mt-6 flex items-start justify-between gap-4">
              <div>
                <h1 className="text-3xl font-bold tracking-tight text-white">{course.title}</h1>
                <p className="mt-2 max-w-2xl text-slate-400">{course.description}</p>
              </div>
              <button
                onClick={startExam}
                disabled={!questions.length}
                className="shrink-0 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-2.5 text-sm font-semibold text-[#04121a] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Take exam
              </button>
            </div>

            <div className="mt-8 space-y-3">
              {course.lessons.map((l, i) => (
                <button
                  key={i}
                  onClick={() => setLessonIdx(i)}
                  className={`flex w-full items-center gap-4 rounded-xl border p-4 text-left transition-colors ${
                    lessonIdx === i ? 'border-cyan-400/50 bg-cyan-400/[0.06]' : 'border-white/10 bg-white/[0.03] hover:border-white/25'
                  }`}
                >
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-bold ${lessonIdx === i ? 'bg-cyan-400/20 text-cyan-300' : 'bg-white/5 text-slate-500'}`}>
                    {i + 1}
                  </span>
                  <span className="flex-1">
                    <span className={`block text-sm font-semibold ${lessonIdx === i ? 'text-cyan-200' : 'text-slate-200'}`}>{l.title}</span>
                    <span className="mt-0.5 line-clamp-1 block text-[12px] text-slate-500">{l.body}</span>
                  </span>
                  <ChevronRight className={`h-4 w-4 ${lessonIdx === i ? 'text-cyan-300' : 'text-slate-600'}`} />
                </button>
              ))}
            </div>

            {lesson && (
              <article className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-8">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-cyan-300">
                  <BookOpen className="h-4 w-4" /> Lesson {lessonIdx + 1} of {course.lessons.length}
                </div>
                <h2 className="mt-3 text-2xl font-bold text-white">{lesson.title}</h2>
                <p className="mt-4 leading-[1.8] text-slate-300">{lesson.body}</p>
                <div className="mt-8 flex items-center justify-between">
                  <button
                    onClick={() => setLessonIdx((i) => Math.max(0, i - 1))}
                    disabled={lessonIdx === 0}
                    className="rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-300 disabled:opacity-30 hover:border-white/30"
                  >
                    Previous
                  </button>
                  {lessonIdx === course.lessons.length - 1 ? (
                    <button
                      onClick={startExam}
                      disabled={!questions.length}
                      className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-2 text-sm font-semibold text-[#04121a] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Finish — take the exam <Award className="h-4 w-4" />
                    </button>
                  ) : (
                    <button
                      onClick={() => setLessonIdx((i) => Math.min(course.lessons.length - 1, i + 1))}
                      className="inline-flex items-center gap-2 rounded-lg bg-cyan-400/10 px-5 py-2 text-sm font-semibold text-cyan-300 hover:bg-cyan-400/20"
                    >
                      Next lesson <ArrowRight className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </article>
            )}
          </>
        )}

        {phase === 'exam' && (
          <>
            <div className="mt-6">
              <h1 className="text-3xl font-bold tracking-tight text-white">Certification exam — {course.title}</h1>
              <p className="mt-2 text-sm text-slate-400">
                10 multiple-choice questions · 70% to pass · {answered}/{questions.length} answered
              </p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400 transition-all" style={{ width: `${(answered / questions.length) * 100}%` }} />
              </div>
            </div>

            <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.03] p-8">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Question {currentQ + 1} of {questions.length}
              </div>
              <h2 className="mt-3 text-xl font-semibold leading-relaxed text-white">{questions[currentQ]?.question}</h2>
              <div className="mt-6 space-y-3">
                {(questions[currentQ]?.options || []).map((opt, i) => (
                  <button
                    key={i}
                    onClick={() => pick(i)}
                    className={`flex w-full items-center gap-3 rounded-xl border p-4 text-left text-sm transition-colors ${
                      answers[currentQ] === i
                        ? 'border-cyan-400/60 bg-cyan-400/10 text-cyan-100'
                        : 'border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[12px] font-bold ${answers[currentQ] === i ? 'bg-cyan-400/25 text-cyan-200' : 'bg-white/5 text-slate-500'}`}>
                      {String.fromCharCode(65 + i)}
                    </span>
                    {opt}
                  </button>
                ))}
              </div>

              <div className="mt-8 flex items-center justify-between">
                <button
                  onClick={() => setCurrentQ((q) => Math.max(0, q - 1))}
                  disabled={currentQ === 0}
                  className="rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-300 disabled:opacity-30 hover:border-white/30"
                >
                  Previous
                </button>
                {currentQ === questions.length - 1 ? (
                  <div className="flex items-center gap-3">
                    {nameNeeded && (
                      <input
                        autoFocus
                        value={learnerName}
                        onChange={(e) => setLearnerName(e.target.value)}
                        placeholder="Your full name for the certificate"
                        className="w-56 rounded-lg border border-amber-400/50 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-amber-300/60 focus:outline-none"
                      />
                    )}
                    <button
                      onClick={finishExam}
                      disabled={submitting || answered < questions.length}
                      className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2 text-sm font-semibold text-[#04120f] hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Award className="h-4 w-4" />}
                      Submit exam
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => setCurrentQ((q) => Math.min(questions.length - 1, q + 1))}
                    disabled={answers[currentQ] < 0}
                    className="inline-flex items-center gap-2 rounded-lg bg-cyan-400/10 px-5 py-2 text-sm font-semibold text-cyan-300 hover:bg-cyan-400/20 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next <ArrowRight className="h-4 w-4" />
                  </button>
                )}
              </div>
              {answered < questions.length && currentQ === questions.length - 1 && (
                <p className="mt-3 text-right text-[12px] text-amber-300/80">Answer all {questions.length} questions to submit.</p>
              )}
            </div>

            {/* Question navigator */}
            <div className="mt-4 flex flex-wrap gap-2">
              {questions.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setCurrentQ(i)}
                  className={`h-8 w-8 rounded-lg text-[12px] font-bold transition-colors ${
                    i === currentQ
                      ? 'bg-cyan-400 text-[#04121a]'
                      : answers[i] >= 0
                        ? 'bg-cyan-400/20 text-cyan-300'
                        : 'bg-white/5 text-slate-500 hover:bg-white/10'
                  }`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
          </>
        )}

        {phase === 'result' && result && (
          <div className="mt-10">
            {result.error && !result.passed ? (
              <div role="alert" className="rounded-xl border border-red-400/30 bg-red-400/10 p-6 text-center text-red-200">
                <p>{result.error}</p>
                <button onClick={() => setPhase('exam')} className="mt-4 rounded-lg border border-red-300/30 px-4 py-2 text-sm font-semibold hover:bg-red-300/10">Return to exam</button>
              </div>
            ) : result.passed && result.certificate ? (
              <CertificateCard course={course} certificate={result.certificate} onRetake={() => { setResult(null); setPhase('exam'); }} />
            ) : result.passed && !result.certificate ? (
              <div className="rounded-xl border border-red-400/30 bg-red-400/10 p-6 text-center text-red-300">
                You passed with {result.score}% but the certificate could not be saved. {result.error}
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-400/30 bg-amber-400/[0.07] p-10 text-center">
                <XCircle className="mx-auto h-10 w-10 text-amber-400" />
                <h2 className="mt-4 text-2xl font-bold text-white">{result.score}% — just short of the 70% pass mark</h2>
                <p className="mx-auto mt-2 max-w-md text-sm text-slate-400">
                  Review the lessons once more and try again. The exam draws from every lesson, and you can retake it as many times as you need — it is free, forever.
                </p>
                <div className="mt-6 flex justify-center gap-3">
                  <button onClick={() => setPhase('lessons')} className="rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-2.5 text-sm font-semibold text-[#04121a] hover:brightness-110">
                    Review lessons
                  </button>
                  <button onClick={startExam} className="rounded-lg border border-white/15 px-5 py-2.5 text-sm font-semibold text-slate-200 hover:border-cyan-400/40">
                    Retake exam
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
