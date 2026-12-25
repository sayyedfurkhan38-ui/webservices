'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownCircle,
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

interface RazorpayCheckoutResponse {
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

interface RazorpayCheckoutOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler(response: RazorpayCheckoutResponse): void;
  modal: { ondismiss(): void };
  config?: {
    display: {
      hide: {
        method: string;
        flows: string[];
      }[];
    };
  };
}

declare global {
  interface Window {
    Razorpay?: new (
      options: RazorpayCheckoutOptions
    ) => RazorpayCheckout;
  }
}

interface DepositRequest {
  id: string;
  amount: number;
  currency: 'INR' | 'USD';
  payment_method: 'upi' | 'neft_rtgs' | 'wire_invoice';
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[char] || char);
}

export default function BillingPage() {
  const { wallet, resources, transactions, refresh } =
    useConsoleData(5000);

  const [tab, setTab] = useState<DepositTab>('india');
  const [amount, setAmount] = useState('1000');
  const [paymentMethod, setPaymentMethod] =
    useState<'upi' | 'neft_rtgs'>('upi');
  const [utr, setUtr] = useState('');
  const [company, setCompany] = useState('');
  const [companyAddress, setCompanyAddress] = useState('');
  const [taxId, setTaxId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [razorpayAmount, setRazorpayAmount] = useState('500');
  const [razorpayReady, setRazorpayReady] = useState(false);
  const [razorpayBusy, setRazorpayBusy] = useState(false);
  const [meteringBusy, setMeteringBusy] = useState(false);
  const [balanceOverride, setBalanceOverride] =
    useState<number | null>(null);
  const [message, setMessage] =
    useState<{ ok: boolean; text: string } | null>(null);
  const [depositRequests, setDepositRequests] =
    useState<DepositRequest[]>([]);
  const [optimisticDeposits, setOptimisticDeposits] =
    useState<Transaction[]>([]);

  const monthlyBurn = useMemo(
    () =>
      resources
        .filter(
          (resource) =>
            resource.status === 'running' &&
            (
              resource.kind === 'compute' ||
              resource.kind === 'gpu' ||
              resource.kind === 'database' ||
              resource.kind === 'cache'
            )
        )
        .reduce(
          (sum, resource) =>
            sum + resource.hourly_rate * 730,
          0
        ),
    [resources]
  );

  const balance = balanceOverride ?? wallet?.balance ?? 0;

  useEffect(() => {
    if (
      wallet &&
      balanceOverride !== null &&
      Number(wallet.balance) === balanceOverride
    ) {
      setBalanceOverride(null);
    }
  }, [wallet, balanceOverride]);

  const loadDepositRequests = async () => {
    const response = await fetch(
      '/api/wallet/deposit-intent',
      { cache: 'no-store' }
    );

    const result = await response.json();

    if (!response.ok) {
      throw new Error(
        result.error || 'Could not load deposit requests.'
      );
    }

    setDepositRequests(result.requests || []);
  };

  useEffect(() => {
    void loadDepositRequests().catch((error: unknown) =>
      setMessage({
        ok: false,
        text:
          error instanceof Error
            ? error.message
            : 'Could not load deposit requests.',
      })
    );
  }, []);

  const submitDeposit = async () => {
    const depositAmount = Number(amount);

    if (!Number.isFinite(depositAmount) || depositAmount < 10) {
      setMessage({
        ok: false,
        text: 'Minimum bank transfer deposit is ₹10.',
      });
      return;
    }

    if (!utr.trim()) {
      setMessage({
        ok: false,
        text: 'Enter your bank transaction reference / UTR.',
      });
      return;
    }

    setSubmitting(true);
    setMessage(null);

    try {
      const response = await fetch(
        '/api/wallet/deposit-intent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: depositAmount,
            payment_method: paymentMethod,
            utr,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'Could not submit deposit.'
        );
      }

      setMessage({
        ok: true,
        text: `Payment reference submitted for review. Request ${result.request.id}. Funds are credited after verification.`,
      });

      setUtr('');
      await refresh();
      await loadDepositRequests();
    } catch (error) {
      setMessage({
        ok: false,
        text:
          error instanceof Error
            ? error.message
            : 'Could not submit deposit.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const depositViaRazorpay = async () => {
    const depositAmount = Number(razorpayAmount);

    if (!Number.isFinite(depositAmount) || depositAmount < 10) {
      setMessage({
        ok: false,
        text: 'Minimum Razorpay deposit is ₹10.',
      });
      return;
    }

    if (!window.Razorpay) {
      setMessage({
        ok: false,
        text: 'Razorpay checkout is loading. Try again shortly.',
      });
      return;
    }

    setRazorpayBusy(true);
    setMessage(null);

    try {
      const orderResponse = await fetch(
        '/api/payment/razorpay-order',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: depositAmount,
          }),
        }
      );

      const order = await orderResponse.json();

      if (!orderResponse.ok) {
        throw new Error(
          order.error || 'Could not create Razorpay order.'
        );
      }

      const checkout = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'CrunchWebServices',
        description: 'Prepaid wallet deposit',
        order_id: order.order_id,

        config: {
          display: {
            hide: [
              {
                method: 'upi',
                flows: ['collect'],
              },
            ],
          },
        },

        handler: async (payment) => {
          try {
            const verifyResponse = await fetch(
              '/api/payment/razorpay-verify',
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify(payment),
              }
            );

            const result = await verifyResponse.json();

            if (!verifyResponse.ok) {
              throw new Error(
                result.error ||
                  'Could not verify Razorpay payment.'
              );
            }

            if (
              result.success !== true ||
              !Number.isFinite(Number(result.newBalance))
            ) {
              throw new Error(
                'Payment verification did not return a valid wallet balance.'
              );
            }

            const depositedAmount = Number(order.amount) / 100;
            const newBalance = Number(result.newBalance);

            setBalanceOverride(newBalance);

            setOptimisticDeposits((current) => [
              {
                id: `razorpay:${payment.razorpay_payment_id}`,
                type: 'deposit',
                status: 'completed',
                amount: depositedAmount,
                description:
                  `Razorpay wallet deposit (${payment.razorpay_payment_id})`,
                balance_after: newBalance,
                created_at: new Date().toISOString(),
              },
              ...current,
            ]);

            setMessage({
              ok: true,
              text: `₹${depositedAmount.toFixed(2)} added to your wallet.`,
            });

            await refresh();
          } catch (error) {
            setMessage({
              ok: false,
              text:
                error instanceof Error
                  ? error.message
                  : 'Could not verify Razorpay payment.',
            });
          } finally {
            setRazorpayBusy(false);
          }
        },

        modal: {
          ondismiss: () => setRazorpayBusy(false),
        },
      });

      checkout.on('payment.failed', (response) => {
        setMessage({
          ok: false,
          text:
            response.error?.description ||
            'Razorpay payment failed. No funds were added.',
        });

        setRazorpayBusy(false);
      });

      checkout.open();
    } catch (error) {
      setMessage({
        ok: false,
        text:
          error instanceof Error
            ? error.message
            : 'Could not start Razorpay checkout.',
      });

      setRazorpayBusy(false);
    }
  };

  const runMeteringCycle = async () => {
    setMeteringBusy(true);
    setMessage(null);

    try {
      const response = await fetch('/api/billing/meter', {
        method: 'POST',
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'Could not run metering cycle.'
        );
      }

      setBalanceOverride(Number(result.balance));

      setMessage({
        ok: true,
        text: result.already_processed
          ? 'This UTC hour has already been metered.'
          : `Metering completed · ${result.resource_count} resources · ₹${Number(result.amount).toFixed(2)} charged.`,
      });

      await refresh();
    } catch (error) {
      setMessage({
        ok: false,
        text:
          error instanceof Error
            ? error.message
            : 'Could not run metering cycle.',
      });
    } finally {
      setMeteringBusy(false);
    }
  };

  const printProforma = async () => {
    const invoiceWindow = window.open(
      '',
      '_blank',
      'width=800,height=900'
    );

    if (!invoiceWindow) {
      setMessage({
        ok: false,
        text: 'Allow pop-ups to generate invoice.',
      });
      return;
    }

    try {
      const response = await fetch(
        '/api/wallet/deposit-intent',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: Number(amount),
            payment_method: 'wire_invoice',
            company_name: company,
            billing_address: companyAddress,
            tax_id: taxId,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(
          result.error || 'Could not save invoice request.'
        );
      }

      const invoiceId = escapeHtml(result.request.id);

      await loadDepositRequests();

      setMessage({
        ok: true,
        text: `Invoice request ${result.request.id} saved.`,
      });

      const safeCompany = escapeHtml(
        company || 'Enterprise customer'
      );

      const safeAddress = escapeHtml(
        companyAddress || 'Address not provided'
      );

      const safeTaxId = escapeHtml(
        taxId || 'Not provided'
      );

      const safeAmount = Number(amount).toLocaleString(
        'en-US',
        {
          minimumFractionDigits: 2,
        }
      );

      invoiceWindow.document.write(`
        <!doctype html>
        <html>
        <head>
          <title>CrunchWebServices Proforma Invoice</title>
          <style>
            body {
              font: 15px Arial, sans-serif;
              max-width: 760px;
              margin: 48px auto;
              color: #152033;
            }
            h1 {
              font-size: 26px;
            }
            .muted {
              color: #667085;
            }
            .row {
              display: flex;
              justify-content: space-between;
              border-bottom: 1px solid #ddd;
              padding: 14px 0;
            }
            button {
              padding: 10px 16px;
              margin-top: 24px;
            }
            @media print {
              button {
                display: none;
              }
            }
          </style>
        </head>
        <body>
          <h1>Proforma invoice</h1>
          <p class="muted">
            CrunchWebServices · Request ${invoiceId} ·
            Not a tax invoice or payment receipt
          </p>
          <div class="row">
            <strong>Bill to</strong>
            <span>${safeCompany}</span>
          </div>
          <div class="row">
            <strong>Address</strong>
            <span>${safeAddress}</span>
          </div>
          <div class="row">
            <strong>Tax registration</strong>
            <span>${safeTaxId}</span>
          </div>
          <div class="row">
            <strong>Wallet deposit estimate</strong>
            <span>USD ${safeAmount}</span>
          </div>
          <p class="muted">
            This proforma is an estimate only. No funds are
            transferred or credited by generating this document.
          </p>
          <button onclick="window.print()">Print / save PDF</button>
        </body>
        </html>
      `);

      invoiceWindow.document.close();
    } catch (error) {
      invoiceWindow.close();

      setMessage({
        ok: false,
        text:
          error instanceof Error
            ? error.message
            : 'Could not save invoice request.',
      });
    }
  };

  const allTransactions = [
    ...optimisticDeposits,
    ...(transactions || []),
  ];

  return (
    <div className="p-6 lg:p-8">
      <Script
        src="https://checkout.razorpay.com/v1/checkout.js"
        strategy="afterInteractive"
        onReady={() => setRazorpayReady(true)}
      />

      <header className="mb-8">
        <h1 className="flex items-center gap-2.5 text-2xl font-bold tracking-tight text-white">
          <Wallet className="h-6 w-6 text-cyan-300" />
          Wallet &amp; Billing
        </h1>

        <p className="mt-1 text-sm text-slate-400">
          Prepaid wallet · 0% platform deposit fee · bank charges may apply
        </p>
      </header>

      {message && (
        <div
          role="alert"
          className={`mb-6 rounded-xl border p-4 text-sm ${
            message.ok
              ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
              : 'border-red-400/30 bg-red-400/10 text-red-200'
          }`}
        >
          {message.text}
        </div>
      )}

      <section className="mb-8 grid gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-cyan-400/20 bg-cyan-400/[0.04] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Wallet balance · INR
          </p>
          <p className="mt-2 text-3xl font-bold text-white">
            ₹{Number(balance).toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {monthlyBurn
              ? `About ${Math.floor(balance / (monthlyBurn / 730))} hours at current usage`
              : 'No billable resources running'}
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Projected monthly usage
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-100">
            ₹{monthlyBurn.toFixed(2)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Estimate from running hourly resources
          </p>
        </div>

        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Prepaid metering
          </p>
          <p className="mt-2 flex items-center gap-2 text-lg font-semibold text-emerald-300">
            <ShieldCheck className="h-5 w-5" />
            Enabled
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Compute and AI usage · Storage/CDN telemetry pending
          </p>
          <button
            type="button"
            onClick={runMeteringCycle}
            disabled={meteringBusy}
            className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-300/30 px-3 py-2.5 text-sm font-semibold text-cyan-200 hover:bg-cyan-300/10 disabled:opacity-50"
          >
            {meteringBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowUpCircle className="h-4 w-4" />
            )}
            Run Hourly Metering Cycle
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
        <div className="border-b border-white/10 p-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">
            Deposit funds
          </p>
          <h2 className="mt-1 text-xl font-semibold text-white">
            Choose your payment method
          </h2>
        </div>

        <div className="flex gap-2 border-b border-white/10 px-5 pt-4">
          <button
            type="button"
            onClick={() => setTab('india')}
            className={`rounded-t-lg border px-4 py-2.5 text-sm ${
              tab === 'india'
                ? 'border-cyan-400/40 bg-cyan-400/10 text-cyan-200'
                : 'border-transparent text-slate-400'
            }`}
          >
            India · UPI / NEFT
          </button>
          <button
            type="button"
            onClick={() => setTab('global')}
            className={`rounded-t-lg border px-4 py-2.5 text-sm ${
              tab === 'global'
                ? 'border-cyan-400/40 bg-cyan-400/10 text-cyan-200'
                : 'border-transparent text-slate-400'
            }`}
          >
            Global Enterprise
          </button>
        </div>

        {tab === 'india' ? (
          <div className="grid gap-8 p-5 lg:grid-cols-2 lg:p-7">
            <div className="space-y-4">
              <h3 className="text-base font-semibold text-white">
                Instant online deposit · Razorpay
              </h3>
              <p className="text-sm text-slate-400">
                Pay with supported UPI apps, cards or net banking through Razorpay Checkout.
              </p>

              <div className="flex flex-wrap gap-2">
                {['10', '100', '500', '2000'].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setRazorpayAmount(preset)}
                    className={`rounded-lg border px-3 py-2 text-sm ${
                      razorpayAmount === preset
                        ? 'border-cyan-300/50 bg-cyan-300/10 text-cyan-200'
                        : 'border-white/10 text-slate-300'
                    }`}
                  >
                    ₹{Number(preset).toLocaleString('en-IN')}
                  
