'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { Award, BookOpen, Clock, Cloud, LayoutDashboard } from 'lucide-react';
import type { Course } from '@/lib/types';

const LEVEL_COLOR: Record<string, string> = {
  Beginner: 'bg-emerald-400/10 text-emerald-300',
  Intermediate: 'bg-amber-400/10 text-amber-300',
  Advanced: 'bg-red-400/10 text-red-300',
};

export default function AcademyPage() {
  const [courses, setCourses] = useState<Course[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase.from('courses').select('*').order('slug').then(({ data }) => {
      setCourses((data as Course[]) || []);
      setLoading(false);
    });
  }, []);

  return (
    <div className="min-h-screen bg-[#07090f] text-slate-200">
      {/* Academy header */}
      <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#07090f]/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400 to-violet-500">
              <Cloud className="h-4 w-4 text-[#07090f]" strokeWidth={2.5} />
            </span>
            <span className="text-[17px] font-semibold text-white">
              CrunchWebServices <span className="text-cyan-300">Training</span>
            </span>
          </Link>
          <Link href="/academy" aria-current="page" className="hidden rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[11px] font-semibold text-emerald-300 sm:block">
            Training &amp; Certification
          </Link>
          <span className="hidden rounded-full border border-white/10 px-3 py-1 text-[11px] font-semibold text-slate-400 sm:block">
            100% FREE · no card required
          </span>
          <Link
            href="/console"
            className="ml-auto flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-cyan-300 px-4 py-2 text-sm font-semibold text-[#04121a] hover:brightness-110"
          >
            <LayoutDashboard className="h-4 w-4" /> Console
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-4 pb-20 pt-28 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-300">
            <Award className="h-3.5 w-3.5" /> Free Cloud Academy & Certification
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-white">
            Learn cloud & DevOps. Get certified. Pay nothing.
          </h1>
          <p className="mt-3 text-[15px] leading-relaxed text-slate-400">
            Four structured courses with lessons and a 10-question certification exam each.
            Score 70% or higher and your branded certificate with a unique verification ID is generated instantly.
          </p>
        </div>

        {loading ? (
          <div className="mt-16 text-center text-slate-500">Loading courses…</div>
        ) : (
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            {courses.map((course) => (
              <Link
                key={course.slug}
                href={`/academy/${course.slug}`}
                className="group rounded-xl border border-white/10 bg-white/[0.03] p-6 transition-all hover:-translate-y-0.5 hover:border-cyan-400/40"
              >
                <div className="flex items-start justify-between gap-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-400/20 to-violet-500/20">
                    <BookOpen className="h-5 w-5 text-cyan-300" />
                  </span>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${LEVEL_COLOR[course.level] || LEVEL_COLOR.Beginner}`}>
                    {course.level}
                  </span>
                </div>
                <h2 className="mt-4 text-lg font-semibold text-white">{course.title}</h2>
                <p className="mt-2 text-[13.5px] leading-relaxed text-slate-500">{course.description}</p>
                <div className="mt-5 flex items-center gap-4 text-[12px] text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="h-3.5 w-3.5" /> {course.lessons.length} lessons
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5" /> 10-question exam
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="h-3.5 w-3.5" /> ~45 min
                  </span>
                  <span className="ml-auto font-semibold text-cyan-300 group-hover:text-cyan-200">Start →</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
