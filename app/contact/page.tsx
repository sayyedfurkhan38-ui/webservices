'use client';

import { FormEvent, useState } from 'react';
import { Mail, Send } from 'lucide-react';

const SUPPORT_EMAIL = 'crunchwebservices@email.com';

export default function ContactPage() {
  const [submitted, setSubmitted] = useState(false);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const subject = encodeURIComponent(`CrunchWebServices support: ${form.get('topic')}`);
    const body = encodeURIComponent(
      `Name: ${form.get('name')}\nEmail: ${form.get('email')}\n\n${form.get('message')}`
    );
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
    setSubmitted(true);
  };

  return (
    <main className="min-h-[70vh] bg-[#07090f] px-4 py-16 text-slate-200 sm:px-6">
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <section>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-cyan-300">We’re here to help</p>
          <h1 className="mt-4 text-3xl font-bold tracking-tight text-white sm:text-4xl">Contact Us</h1>
          <p className="mt-4 leading-7 text-slate-400">
            Send our support team a message about your account, billing, or cloud services.
          </p>
          <a
            href={`mailto:${SUPPORT_EMAIL}`}
            className="mt-8 inline-flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-4 text-sm text-cyan-200 hover:border-cyan-300/30"
          >
            <Mail className="h-5 w-5" />
            {SUPPORT_EMAIL}
          </a>
        </section>

        <form onSubmit={submit} className="rounded-2xl border border-white/10 bg-white/[0.03] p-6 sm:p-8">
          <div className="grid gap-5 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-300">
              Name
              <input
                name="name"
                required
                autoComplete="name"
                className="mt-2 w-full rounded-lg border border-white/10 bg-[#0a0d16] px-3 py-2.5 text-white outline-none focus:border-cyan-300/50"
              />
            </label>
            <label className="text-sm font-medium text-slate-300">
              Email
              <input
                name="email"
                type="email"
                required
                autoComplete="email"
                className="mt-2 w-full rounded-lg border border-white/10 bg-[#0a0d16] px-3 py-2.5 text-white outline-none focus:border-cyan-300/50"
              />
            </label>
          </div>
          <label className="mt-5 block text-sm font-medium text-slate-300">
            Topic
            <select
              name="topic"
              className="mt-2 w-full rounded-lg border border-white/10 bg-[#0a0d16] px-3 py-2.5 text-white outline-none focus:border-cyan-300/50"
            >
              <option>Account support</option>
              <option>Billing and wallet</option>
              <option>Cloud services</option>
              <option>Privacy or legal request</option>
              <option>Other</option>
            </select>
          </label>
          <label className="mt-5 block text-sm font-medium text-slate-300">
            Message
            <textarea
              name="message"
              required
              rows={6}
              className="mt-2 w-full resize-y rounded-lg border border-white/10 bg-[#0a0d16] px-3 py-2.5 text-white outline-none focus:border-cyan-300/50"
            />
          </label>
          <button
            type="submit"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-cyan-400 to-sky-400 px-5 py-3 text-sm font-semibold text-[#04121a] hover:brightness-110"
          >
            <Send className="h-4 w-4" /> Open email to send
          </button>
          {submitted && (
            <p role="status" className="mt-4 text-sm text-emerald-300">
              Your email app should open with your message addressed to {SUPPORT_EMAIL}. If it doesn’t, email us directly.
            </p>
          )}
          <p className="mt-4 text-xs leading-5 text-slate-500">
            Submitting opens your email app; your message is sent only after you confirm it there.
          </p>
        </form>
      </div>
    </main>
  );
}
