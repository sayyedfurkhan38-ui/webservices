'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpCircle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import Script from 'next/script';
import { jsPDF } from 'jspdf';
import { useConsoleData } from '@/hooks/useConsoleData';
import { useSupabaseAuth } from '@/components/SupabaseAuthProvider';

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
  theme?: { color?: string };
  prefill?: { name?: string; email?: string };
  notes?: Record<string, string>;
  retry?: { enabled?: boolean; max_count?: number };
  method?: { upi?: boolean; card?: boolean; netbanking?: boolean; wallet?: boolean };
  handler(response: RazorpayResponse): void;
  modal: { ondismiss(): void };
}

interface InvoiceLineItem {
  service: string;
  unit: string;
  quantity: number;
  amount: number;
}

interface InvoiceRecord {
  id: string;
  invoice_number: string;
  period_start: string;
  period_end: string;
  currency: string;
  subtotal: number;
  tax_rate: number;
  tax_amount: number;
  total: number;
  status: string;
  line_items: InvoiceLineItem[];
  created_at?: string;
}

interface ReconciliationSummary {
  currency: string;
  wallet_balance: number;
  deposits_completed: number;
  deposits_pending: number;
  usage_total: number;
  expected_balance: number;
  discrepancy: number;
  reconciled: boolean;
  metering_cycles_count: number;
}

interface OrgProfile {
  organization_name?: string;
  legal_name?: string;
  billing_address?: string;
  country?: string;
  tax_id?: string;
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayCheckout;
  }
}

export default function BillingPage() {
  const { wallet, resources, transactions, refresh } = useConsoleData(10000);
  const { user: authUser } = useSupabaseAuth();

  const [tab, setTab] = useState<DepositTab>('india');
  const [amount, setAmount] = useState('500');
  const [company, setCompany] = useState('');
  const [utr, setUtr] = useState('');
  const [invoiceMonth, setInvoiceMonth] = useState(() => {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const [razorpayReady, setRazorpayReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [meteringBusy, setMeteringBusy] = useState(false);
  const [invoiceBusy, setInvoiceBusy] = useState(false);
  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [invoicesReady, setInvoicesReady] = useState<boolean | null>(null);
  const [reconciliation, setReconciliation] = useState<ReconciliationSummary | null>(null);
  const [orgProfile, setOrgProfile] = useState<OrgProfile | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const balance = Number(wallet?.balance ?? 0);
  const paused = Boolean(wallet?.auto_paused);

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

  const loadInvoicesAndOrg = useCallback(async () => {
    try {
      const [invRes, orgRes] = await Promise.all([
        fetch('/api/billing/invoices', { cache: 'no-store' }),
        fetch('/api/console/organization', { cache: 'no-store' }),
      ]);
      if (invRes.ok) {
        const data = await invRes.json().catch(() => null);
        if (data) {
          setInvoices(Array.isArray(data.invoices) ? data.invoices : []);
          setInvoicesReady(Boolean(data.invoices_table_ready));
          if (data.reconciliation) setReconciliation(data.reconciliation);
        }
      }
      if (orgRes.ok) {
        const orgData = await orgRes.json().catch(() => null);
        if (orgData?.profile) setOrgProfile(orgData.profile);
      }
    } catch {
      // Keep UI honest with null states if backend is unreachable
    }
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.Razorpay) {
      setRazorpayReady(true);
    }
    void refresh();
    void loadInvoicesAndOrg();
  }, [refresh, loadInvoicesAndOrg]);

  const refreshAll = async () => {
    await Promise.all([refresh(), loadInvoicesAndOrg()]);
  };

  const depositViaRazorpay = async () => {
    if (!window.Razorpay) {
      setMessage({ ok: false, text: 'Razorpay Checkout has not loaded yet. Please try again.' });
      return;
    }

    const value = Number(amount);
    if (!Number.isFinite(value) || value < 10 || value > 100000) {
      setMessage({ ok: false, text: 'Razorpay deposits must be between ₹10 and ₹1,00,000.' });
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

      const order = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(order.error || 'Could not create Razorpay payment order.');
      }

      const checkout = new window.Razorpay({
        key: order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'CrunchWebServices',
        description: 'CrunchWebServices Cloud Wallet Deposit',
        order_id: order.order_id,
        theme: { color: '#06b6d4' },
        prefill: {
          name: authUser?.full_name || orgProfile?.legal_name || orgProfile?.organization_name || 'CrunchWebServices Customer',
          ...(authUser?.email ? { email: authUser.email } : {}),
        },
        notes: {
          brand: 'CrunchWebServices',
        },
        // Keep UPI, cards, netbanking and wallets inside Razorpay's hosted checkout.
        // Never construct or display a static merchant UPI QR/VPA on our own.
        method: { upi: true, card: true, netbanking: true, wallet: true },
        retry: { enabled: true, max_count: 2 },
        handler: async (payment) => {
          try {
            const verify = await fetch('/api/payment/razorpay-verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payment),
            });
            const result = await verify.json().catch(() => ({}));
            if (!verify.ok || result.success !== true) {
              throw new Error(result.error || 'Payment verification failed.');
            }
            setMessage({ ok: true, text: `₹${value.toFixed(2)} credited to your wallet.` });
            await refreshAll();
          } catch (error) {
            setMessage({ ok: false, text: error instanceof Error ? error.message : 'Payment verification error.' });
          } finally {
            setBusy(false);
          }
        },
        modal: { ondismiss: () => setBusy(false) },
      });

      checkout.on('payment.failed', (response) => {
        setMessage({ ok: false, text: response.error?.description || 'Payment failed.' });
        setBusy(false);
      });

      checkout.open();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Payment error.' });
      setBusy(false);
    }
  };

  const submitDepositIntent = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 100 || value > 100000) {
      setMessage({ ok: false, text: 'Manual UPI / bank transfer requests must be between ₹100 and ₹1,00,000.' });
      return;
    }

    if (!utr.trim()) {
      setMessage({ ok: false, text: 'Enter your UPI transaction ID or bank UTR reference.' });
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
          company_name: company.trim(),
          utr: utr.trim(),
          payment_method: tab === 'india' ? 'upi' : 'neft_rtgs',
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Could not submit deposit request.');
      }
      setMessage({
        ok: true,
        text: 'Deposit request submitted. Funds will be credited after bank verification.',
      });
      setUtr('');
      await refreshAll();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Deposit request error.' });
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
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(result.error || 'Usage metering failed.');
      }
      setMessage({ ok: true, text: 'Server-side usage metering completed.' });
      await refreshAll();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Metering error.' });
    } finally {
      setMeteringBusy(false);
    }
  };

  const generateInvoice = async () => {
    setInvoiceBusy(true);
    setMessage(null);
    try {
      const response = await fetch('/api/billing/invoices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ month: invoiceMonth }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Could not generate invoice.');
      }
      setMessage({
        ok: true,
        text: data.already_existed
          ? `Invoice ${data.invoice?.invoice_number} already exists for ${invoiceMonth}.`
          : `Invoice ${data.invoice?.invoice_number} generated for ${invoiceMonth}.`,
      });
      await loadInvoicesAndOrg();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Invoice generation failed.' });
    } finally {
      setInvoiceBusy(false);
    }
  };

  const downloadInvoicePdf = (invoice: InvoiceRecord) => {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFontSize(18);
    doc.text('CrunchWebServices — Tax Invoice', 40, 56);

    doc.setFontSize(10);
    doc.text(`Invoice Number: ${invoice.invoice_number}`, 40, 84);
    doc.text(`Billing Period: ${invoice.period_start.slice(0, 10)} to ${invoice.period_end.slice(0, 10)}`, 40, 100);
    doc.text(`Status: ${invoice.status}`, 40, 116);
    doc.text(`Currency: ${invoice.currency || 'INR'}`, 40, 132);

    let y = 164;
    doc.setFontSize(11);
    doc.text('Bill To:', 40, y);
    y += 16;
    doc.setFontSize(10);
    const customerName = orgProfile?.legal_name || orgProfile?.organization_name || 'CrunchWebServices Customer';
    doc.text(customerName, 40, y);
    y += 14;
    if (orgProfile?.tax_id) {
      doc.text(`GSTIN / Tax ID: ${orgProfile.tax_id}`, 40, y);
      y += 14;
    }
    if (orgProfile?.billing_address) {
      const addressLines = doc.splitTextToSize(orgProfile.billing_address, 500) as string[];
      doc.text(addressLines, 40, y);
      y += addressLines.length * 14;
    }

    y += 20;
    doc.setFontSize(10);
    doc.text('Service', 40, y);
    doc.text('Quantity', 260, y);
    doc.text('Unit', 350, y);
    doc.text('Amount (INR)', 460, y);
    y += 8;
    doc.line(40, y, 555, y);
    y += 16;

    const items = Array.isArray(invoice.line_items) ? invoice.line_items : [];
    if (items.length === 0) {
      doc.text('No billable usage recorded during this period.', 40, y);
      y += 18;
    } else {
      for (const item of items) {
        if (y > 740) {
          doc.addPage();
          y = 56;
        }
        doc.text(String(item.service), 40, y);
        doc.text(Number(item.quantity || 0).toFixed(4), 260, y);
        doc.text(String(item.unit), 350, y);
        doc.text(Number(item.amount || 0).toFixed(2), 460, y);
        y += 16;
      }
    }

    y += 12;
    doc.line(330, y, 555, y);
    y += 18;
    doc.text(`Subtotal (excl. GST): INR ${Number(invoice.subtotal || 0).toFixed(2)}`, 335, y);
    y += 16;
    doc.text(`GST (${Math.round(Number(invoice.tax_rate || 0.18) * 100)}%): INR ${Number(invoice.tax_amount || 0).toFixed(2)}`, 335, y);
    y += 20;
    doc.setFontSize(12);
    doc.text(`Grand Total (incl. GST): INR ${Number(invoice.total || 0).toFixed(2)}`, 335, y);
    doc.setFontSize(8);
    doc.text('Issued by CrunchWebServices · Computer-generated tax invoice (no signature required).', 40, 800);

    doc.save(`${invoice.invoice_number}.pdf`);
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
            <h1 className="text-3xl font-bold">Billing, Ledger &amp; GST Invoices</h1>
            <p className="mt-2 text-slate-400">
              Secure prepaid deposits through Razorpay Checkout (UPI intent/QR, cards, netbanking and wallets), with server-side payment verification and wallet credit.
            </p>
          </div>
          <button
            onClick={() => void refreshAll()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm hover:bg-slate-800"
          >
            <RefreshCw className="h-4 w-4" /> Refresh
          </button>
        </header>

        <section className="grid gap-5 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center gap-3 text-slate-400">
              <Wallet className="h-5 w-5" />
              Wallet Balance
            </div>
            <h2 className="mt-4 text-3xl font-bold">₹{balance.toFixed(2)}</h2>
            <p className="mt-2 text-xs text-slate-400">
              {paused ? 'Auto-paused due to low/zero balance' : 'Active for billable workloads'}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center gap-3 text-slate-400">
              <ArrowUpCircle className="h-5 w-5" />
              Estimated Monthly Burn
            </div>
            <h2 className="mt-4 text-3xl font-bold">₹{monthlyBurn.toFixed(2)}</h2>
            <p className="mt-2 text-xs text-slate-400">
              Running hourly resources × 730 hours/month
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <div className="flex items-center gap-3 text-slate-400">
              <ShieldCheck className="h-5 w-5" />
              Ledger Reconciliation
            </div>
            {reconciliation ? (
              <>
                <h2 className={`mt-4 flex items-center gap-2 text-xl font-semibold ${reconciliation.reconciled ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {reconciliation.reconciled ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
                  {reconciliation.reconciled ? 'Reconciled' : `Variance ₹${reconciliation.discrepancy.toFixed(2)}`}
                </h2>
                <p className="mt-2 text-xs text-slate-400">
                  {reconciliation.metering_cycles_count} metering cycles · Pending ₹{reconciliation.deposits_pending.toFixed(2)}
                </p>
              </>
            ) : (
              <p className="mt-4 text-sm text-slate-400">Sign in with Supabase configured to inspect ledger balance.</p>
            )}
          </div>
        </section>

        {reconciliation && (
          <section className="grid gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-500">Completed Deposits</p>
              <p className="mt-1 font-mono text-lg text-emerald-300">₹{reconciliation.deposits_completed.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-500">Pending Deposits</p>
              <p className="mt-1 font-mono text-lg text-amber-300">₹{reconciliation.deposits_pending.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-500">Total Usage Debits</p>
              <p className="mt-1 font-mono text-lg text-slate-200">₹{reconciliation.usage_total.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-500">Expected Balance</p>
              <p className="mt-1 font-mono text-lg text-white">₹{reconciliation.expected_balance.toFixed(2)}</p>
            </div>
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-500">Discrepancy</p>
              <p className={`mt-1 font-mono text-lg ${reconciliation.reconciled ? 'text-emerald-300' : 'text-red-300'}`}>
                ₹{reconciliation.discrepancy.toFixed(2)}
              </p>
            </div>
          </section>
        )}

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
            <h2 className="text-xl font-semibold">Add Funds</h2>
            <p className="mt-2 text-sm text-slate-400">Use the Razorpay checkout below to pay by UPI app or checkout QR. CrunchWebServices does not create a static UPI QR or ask you to pay an unverified UPI ID. Wallet funds are credited only after Razorpay confirms capture.</p>

            <div className="mt-5 flex gap-2">
              <button
                onClick={() => setTab('india')}
                className={`rounded-lg px-4 py-2 text-sm ${
                  tab === 'india' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                India (INR)
              </button>
              <button
                onClick={() => setTab('global')}
                className={`rounded-lg px-4 py-2 text-sm ${
                  tab === 'global' ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300'
                }`}
              >
                Global
              </button>
            </div>

            <label className="mt-5 block text-sm text-slate-400">Deposit Amount (INR)</label>
            <input
              type="number"
              min="10"
              max="100000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3"
            />

            <label className="mt-4 block text-sm text-slate-400">Company Name (Optional)</label>
            <input
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="Company / business name"
              className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 p-3"
            />

            <button
              onClick={() => void depositViaRazorpay()}
              disabled={busy || !razorpayReady}
              className="mt-5 w-full rounded-lg bg-blue-600 p-3 font-semibold hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? 'Processing…' : razorpayReady ? 'Pay with Razorpay (min ₹10)' : 'Loading Razorpay…'}
            </button>

            <div className="my-5 border-t border-slate-800" />

            <h3 className="font-semibold">Manual UPI / Bank Transfer (min ₹100)</h3>
            <p className="mt-2 text-sm text-slate-400">
              After completing your transfer, submit the transaction ID / UTR below. Credits are posted after verification.
            </p>

            <label className="mt-4 block text-sm text-slate-400">UPI Transaction ID / UTR</label>
            <input
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              placeholder="Enter UTR / bank reference"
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

          <div className="space-y-6">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
              <h2 className="text-xl font-semibold">Usage Metering</h2>
              <p className="mt-2 text-sm text-slate-400">
                Trigger server-side metering for active billable resources and verify balance reconciliation.
              </p>
              <button
                onClick={() => void runMetering()}
                disabled={meteringBusy}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-indigo-600 p-3 font-semibold hover:bg-indigo-500 disabled:opacity-50"
              >
                {meteringBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {meteringBusy ? 'Running Metering…' : 'Run Usage Metering'}
              </button>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
              <div className="flex items-center gap-2">
                <FileText className="h-5 w-5 text-cyan-300" />
                <h2 className="text-xl font-semibold">Monthly GST Invoices</h2>
              </div>
              <p className="mt-2 text-sm text-slate-400">
                Generate an idempotent monthly GST invoice (18%) from persisted usage records and download a PDF copy.
              </p>
              {invoicesReady === false && (
                <p className="mt-3 rounded-lg border border-amber-700/60 bg-amber-950/60 p-3 text-xs text-amber-200">
                  The invoices table is not migrated yet. Apply the forward SQL migrations in Supabase first.
                </p>
              )}
              <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <input
                  type="month"
                  value={invoiceMonth}
                  onChange={(e) => setInvoiceMonth(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm"
                />
                <button
                  onClick={() => void generateInvoice()}
                  disabled={invoiceBusy || !invoiceMonth}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:brightness-110 disabled:opacity-50"
                >
                  {invoiceBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  Generate Invoice
                </button>
              </div>
            </div>
          </div>
        </section>

        {message && (
          <div
            className={`rounded-xl border p-4 text-sm ${
              message.ok
                ? 'border-emerald-800 bg-emerald-950 text-emerald-300'
                : 'border-red-800 bg-red-950 text-red-300'
            }`}
          >
            {message.text}
          </div>
        )}

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="text-xl font-semibold">Issued Invoices</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-800 text-left text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-3 pr-4">Invoice #</th>
                  <th className="py-3 pr-4">Period</th>
                  <th className="py-3 pr-4">Subtotal</th>
                  <th className="py-3 pr-4">GST</th>
                  <th className="py-3 pr-4">Total</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 text-right">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {invoices.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slate-500">
                      No invoices issued yet.
                    </td>
                  </tr>
                )}
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-3 pr-4 font-mono text-xs text-cyan-300">{inv.invoice_number}</td>
                    <td className="py-3 pr-4 text-slate-300">{inv.period_start.slice(0, 10)} → {inv.period_end.slice(0, 10)}</td>
                    <td className="py-3 pr-4 font-mono">₹{Number(inv.subtotal || 0).toFixed(2)}</td>
                    <td className="py-3 pr-4 font-mono">₹{Number(inv.tax_amount || 0).toFixed(2)}</td>
                    <td className="py-3 pr-4 font-mono font-semibold">₹{Number(inv.total || 0).toFixed(2)}</td>
                    <td className="py-3 pr-4">
                      <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-200">{inv.status}</span>
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => downloadInvoicePdf(inv)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
                      >
                        <Download className="h-3.5 w-3.5" /> Download PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-6">
          <h2 className="text-xl font-semibold">Transaction Ledger</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-slate-800 text-left text-xs uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-3 pr-4">Date</th>
                  <th className="py-3 pr-4">Type</th>
                  <th className="py-3 pr-4">Description</th>
                  <th className="py-3 pr-4">Status</th>
                  <th className="py-3 pr-4 text-right">Amount</th>
                  <th className="py-3 text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {transactions.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-500">
                      No transactions recorded yet.
                    </td>
                  </tr>
                )}
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-3 pr-4 text-xs text-slate-400">
                      {tx.created_at ? new Date(tx.created_at).toLocaleString() : '—'}
                    </td>
                    <td className="py-3 pr-4 uppercase text-xs text-slate-300">{tx.type}</td>
                    <td className="py-3 pr-4 text-slate-200">{tx.description}</td>
                    <td className="py-3 pr-4">
                      <span className="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-slate-300">
                        {tx.status || 'completed'}
                      </span>
                    </td>
                    <td className={`py-3 pr-4 text-right font-mono ${tx.type === 'deposit' ? 'text-emerald-300' : 'text-amber-200'}`}>
                      {tx.type === 'deposit' ? '+' : '-'}₹{Number(tx.amount || 0).toFixed(2)}
                    </td>
                    <td className="py-3 text-right font-mono text-slate-300">
                      ₹{Number(tx.balance_after || 0).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </main>
  );
}
