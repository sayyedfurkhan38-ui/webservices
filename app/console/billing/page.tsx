'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  FileText,
  Loader2,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import Script from 'next/script';
import { useConsoleData } from '@/hooks/useConsoleData';
import type { Transaction } from '@/lib/types';

type DepositTab = 'india' | 'global';

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayCheckout {
  open(): void;
  on(
    event: 'payment.failed',
    handler: (response: { error?: { description?: string } }) => void
  ): void;
}

interface RazorpayOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler(response: RazorpayResponse): void;
  modal: { ondismiss(): void };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayCheckout;
  }
}

export default function BillingPage() {
  const { wallet, resources, refresh } = useConsoleData(5000);

  const [tab, setTab] = useState<DepositTab>('india');
  const [amount, setAmount] = useState('500');
  const [company, setCompany] = useState('');
  const [utr, setUtr] = useState('');
  const [razorpayReady, setRazorpayReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [meteringBusy, setMeteringBusy] = useState(false);
  const [message, setMessage] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const balance = Number(wallet?.balance ?? 0);

  const monthlyBurn = useMemo(
    () =>
      resources
        .filter(
          (r) =>
            r.status === 'running' &&
            ['compute', 'gpu', 'database', 'cache'].includes(r.kind)
        )
        .reduce((sum, r) => sum + r.hourly_rate * 730, 0),
    [resources]
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const depositViaRazorpay = async () => {
    if (!window.Razorpay) {
      setMessage({
        ok: false,
        text: 'Razorpay Checkout load nahi hua. Dobara try karein.',
      });
      return;
    }

    const value = Number(amount);

    if (!Number.isFinite(value) || value < 10 || value > 100000) {
      setMessage({
        ok: false,
        text: 'Deposit ₹10 se ₹1,00,000 ke beech hona chahiye.',
      });
      return;
    }

    setBusy(true);
    setMessage(null);

    try {
      const response = await fetch('/api/payment/razorpay-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: value }),
      });

      const order = await response.json();

      if (!response.ok) {
        throw new Error(order.error || 'Razorpay order create nahi hua.');
      }

      const checkout = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'CrunchWebServices',
        description: 'Prepaid Wallet Deposit',
        order_id: order.order_id,

        handler: async (payment) => {
          try {
            const verify = await fetch('/api/payment/razorpay-verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payment),
            });

            const result = await verify.json();

            if (!verify.ok || result.success !== true) {
              throw new Error(result.error || 'Payment verification failed.');
            }

            setMessage({
              ok: true,
              text: `₹${value.toFixed(2)} wallet mein add ho gaye.`,
            });

            await refresh();
          } catch (error) {
            setMessage({
              ok: false,
              text: error instanceof Error ? error.message : 'Verification error',
            });
          } finally {
            setBusy(false);
          }
        },

        modal: {
          ondismiss: () => setBusy(false),
        },
      });

      checkout.on('payment.failed', (response) => {
        setMessage({
          ok: false,
          text: response.error?.description || 'Payment failed.',
        });
        setBusy(false);
      });

      checkout.open();
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : 'Payment error',
      });
      setBusy(false);
    }
  };  
   const submitDepositIntent = async () => {
    const value = Number(amount);

    if (!Number.isFinite(value) || value < 10 || value > 100000) {
      setMessage({
        ok: false,
        text: 'Deposit ₹10 se ₹1,00,000 ke beech hona chahiye.',
      });
      return;
    }

    if (!utr.trim()) {
      setMessage({
        ok: false,
        text: 'UPI Transaction ID / UTR enter karein.',
      });
      return;
    }

    setBusy(true);
    setMessage(null);

    try {
      const response = await fetch('/api/wallet/deposit-intent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: value,
          company,
          utr: utr.trim(),
          method: tab,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Deposit request submit nahi hui.');
      }

      setMessage({
        ok: true,
        text: 'Deposit request submit ho gayi. Payment verify hone ke baad wallet credit hoga.',
      });

      setUtr('');
      await refresh();
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : 'Deposit request error',
      });
    } finally {
      setBusy(false);
    }
  };

  const runMetering = async () => {
    setMeteringBusy(true);
    setMessage(null);

    try {
      const response = await fetch('/api/billing/meter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || 'Metering update failed.');
      }

      setMessage({
        ok: true,
        text: 'Usage metering update ho gaya.',
      });

      await refresh();
    } catch (error) {
      setMessage({
        ok: false,
        text: error instanceof Error ? error.message : 'Metering error',
      });
    } finally {
      setMeteringBusy(false);
    }
  };

  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white sm:p-8">
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="afterInteractive"
        onLoad={() => setRazorpayReady(true)}
      />

      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-3xl font-bold">Billing & Wallet</h1>
            <p className="mt-2 text-slate-400">
              Manage wallet balance, deposits and cloud usage.
            </p>
          </div>

          <button
            onClick={() => void refresh()}
            className="rounded-lg border border-slate-700 px-4 py-2 hover:bg-slate-800"
          >
            Refresh Balance
          </button>
        </header>

        <section className="grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center gap-3 text-slate-400">
              <Wallet className="h-5 w-5" />
              Wallet Balance
            </div>
            <h2 className="mt-4 text-3xl font-bold">
              ₹{balance.toFixed(2)}
            </h2>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center gap-3 text-slate-400">
              <ArrowUpCircle className="h-5 w-5" />
              Estimated Monthly Usage
            </div>
            <h2 className="mt-4 text-3xl font-bold">
              ₹{monthlyBurn.toFixed(2)}
            </h2>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center gap-3 text-slate-400">
              <ShieldCheck className="h-5 w-5" />
              Billing Status
            </div>
            <h2 className="mt-4 text-xl font-semibold text-green-400">
              Wallet Billing
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Usage and deposits are managed through your account.
            </p>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-xl font-semibold">Add Funds</h2>

            <div className="mt-5 flex gap-2">
              <button
                onClick={() => setTab('india')}
                className={`rounded-lg px-4 py-2 ${
                  tab === 'india'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                India
              </button>

              <button
                onClick={() => setTab('global')}
                className={`rounded-lg px-4 py-2 ${
                  tab === 'global'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                Global
              </button>
            </div>

            <label className="mt-5 block text-sm text-slate-400">
              Deposit Amount (INR)
            </label>
            <input
              type="number"
              min="10"
              max="100000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3"
            />

            <label className="mt-4 block text-sm text-slate-400">
              Company Name (Optional)
            </label>
            <input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Company / Business name"
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3"
            />

            <button
              onClick={() => void depositViaRazorpay()}
              disabled={busy || !razorpayReady}
              className="mt-5 w-full rounded-lg bg-blue-600 p-3 font-semibold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy
                ? 'Processing...'
                : razorpayReady
                  ? 'Pay with Razorpay'
                  : 'Loading Razorpay...'}
            </button>

            <div className="my-5 border-t border-slate-800" />

            <h3 className="font-semibold">Manual UPI / Bank Transfer</h3>
            <p className="mt-2 text-sm text-slate-400">
              Payment karne ke baad transaction ID / UTR submit karein.
              Wallet credit manual verification ke baad hoga.
            </p>

            <label className="mt-4 block text-sm text-slate-400">
              UPI Transaction ID / UTR
            </label>
            <input
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="Enter UTR / transaction ID"
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3"
            />

            <button
              onClick={() => void submitDepositIntent()}
              disabled={busy}
              className="mt-4 w-full rounded-lg border border-slate-700 p-3 font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              Submit Deposit Request
            </button>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-xl font-semibold">Usage Billing</h2>
            <p className="mt-2 text-sm text-slate-400">
              Update resource usage and billing information.
            </p>

            <button
              onClick={() => void runMetering()}
              disabled={meteringBusy}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 p-3 font-semibold hover:bg-indigo-500 disabled:opacity-50"
            >
              {meteringBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              {meteringBusy ? 'Updating...' : 'Refresh Usage Metering'}
            </button>

            <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950 p-4">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-slate-400" />
                <div>
                  <p className="font-medium">Billing Estimate</p>
                  <p className="text-sm text-slate-400">
                    Running resources × estimated 730 hours per month.
                  </p>
                </div>
              </div>

              <p className="mt-4 text-2xl font-bold">
                ₹{monthlyBurn.toFixed(2)} / month
              </p>
            </div>
          </div>
        </section>

        {message && (
          <div
            className={`rounded-xl border p-4 ${
              message.ok
                ? 'border-green-800 bg-green-950 text-green-300'
                : 'border-red-800 bg-red-950 text-red-300'
            }`}
          >
            {message.text}
          </div>
        )}
      </div>
    </main>
  );
}
