import type { ReactNode } from 'react';

type LegalPageProps = {
  title: string;
  intro: string;
  children: ReactNode;
};

export default function LegalPage({ title, intro, children }: LegalPageProps) {
  return (
    <main className="min-h-[70vh] bg-[#07090f] px-4 py-16 text-slate-200 sm:px-6">
      <article className="mx-auto max-w-4xl">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">CrunchWebServices · Policies</p>
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">{title}</h1>
        <p className="mt-4 max-w-3xl leading-7 text-slate-400">{intro}</p>
        <div className="mt-10 space-y-8">{children}</div>
        <p className="mt-12 border-t border-white/10 pt-5 text-xs text-slate-500">
          Effective date: December 22, 2026. For questions, contact{' '}
          <a className="text-cyan-300 hover:text-cyan-200" href="mailto:crunchwebservices@email.com">
            crunchwebservices@email.com
          </a>
          .
        </p>
      </article>
    </main>
  );
}
