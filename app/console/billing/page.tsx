'use client';

import { useCallback, useEffect, useState } from 'react';
import Script from 'next/script';
import { Download, FileText, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { jsPDF } from 'jspdf';

interface InvoiceLineItem { service: string; unit: string; quantity: number; amount: number; }
interface InvoiceRecord {
  id: string; invoice_number: string; period_start: string; period_end: string;
  currency: string; subtotal: number; tax_rate: number; tax_amount: number;
  total: number; status: string; payment_status?: string; due_at?: string;
  line_items: InvoiceLineItem[];
}
interface BillingData {
  billing_mode: string;
  account: { credit_limit: number; outstanding: number; status: string; currency: string };
  usage_summary: { accrued_uninvoiced: number; ledger_entries: number; recent_usage: Array<{
    service: string; resource_name: string; quantity: number; unit: string; unit_rate: number;
    amount: number; cycle_start: string; status: string;
  }> };
  invoices: InvoiceRecord[];
}
interface RazorpayPayment {
  razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string;
}
interface CheckoutOptions {
  key: string; amount: number; currency: string; name: string; description: string;
  order_id: string; theme?: { color?: string };
  handler(payment: RazorpayPayment): void;
  modal: { ondismiss(): void };
}
interface Checkout { open(): void; on(event: 'payment.failed', handler: (response: { error?: { description?: string } }) => void): void; }
declare global { interface Window { Razorpay?: new (options: CheckoutOptions) => Checkout; } }

export default function BillingPage() {
  const [data, setData] = useState<BillingData | null>(null);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    d.setUTCMonth(d.getUTCMonth() - 1);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/billing/invoices', { cache: 'no-store' });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Could not load billing details.');
      setData(result as BillingData);
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Billing load failed.' });
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const generateInvoice = async () => {
    setBusy(true); setMessage(null);
    try {
      const response = await fetch('/api/billing/invoices', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ month }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Invoice generation failed.');
      setMessage({ ok: true, text: `Invoice ${result.invoice?.invoice_number || ''} is ready.` });
      await load();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Invoice generation failed.' });
    } finally { setBusy(false); }
  };

  const payInvoice = async (invoice: InvoiceRecord) => {
    if (!window.Razorpay) { setMessage({ ok: false, text: 'Razorpay Checkout is still loading.' }); return; }
    setBusy(true); setMessage(null);
    try {
      const response = await fetch('/api/billing/invoices/pay', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ invoice_id: invoice.id }),
      });
      const order = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(order.error || 'Could not create payment order.');
      const checkout = new window.Razorpay({
        key: order.key_id, amount: order.amount, currency: order.currency,
        name: 'CrunchWebServices', description: `Invoice ${invoice.invoice_number}`,
        order_id: order.order_id, theme: { color: '#06b6d4' },
        handler: async (payment) => {
          try {
            const verify = await fetch('/api/billing/invoices/verify', {
              method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payment),
            });
            const result = await verify.json().catch(() => ({}));
            if (!verify.ok || result.success !== true) throw new Error(result.error || 'Payment verification failed.');
            setMessage({ ok: true, text: 'Invoice payment verified and account settled.' });
            await load();
          } catch (error) {
            setMessage({ ok: false, text: error instanceof Error ? error.message : 'Payment verification failed.' });
          } finally { setBusy(false); }
        },
        modal: { ondismiss: () => setBusy(false) },
      });
      checkout.on('payment.failed', (event) => {
        setMessage({ ok: false, text: event.error?.description || 'Payment failed.' });
        setBusy(false);
      });
      checkout.open();
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Payment failed.' });
      setBusy(false);
    }
  };

  const downloadInvoice = (invoice: InvoiceRecord) => {
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    pdf.setFontSize(18); pdf.text('CrunchWebServices — Invoice', 40, 55);
    pdf.setFontSize(10);
    pdf.text(`Invoice: ${invoice.invoice_number}`, 40, 82);
    pdf.text(`Period: ${invoice.period_start.slice(0, 10)} to ${invoice.period_end.slice(0, 10)}`, 40, 98);
    pdf.text(`Payment status: ${invoice.payment_status || 'unpaid'}`, 40, 114);
    let y = 150;
    pdf.text('Service', 40, y); pdf.text('Quantity', 300, y); pdf.text('Amount (INR)', 450, y); y += 18;
    for (const item of invoice.line_items || []) {
      if (y > 730) { pdf.addPage(); y = 50; }
      pdf.text(String(item.service), 40, y);
      pdf.text(`${Number(item.quantity).toFixed(4)} ${item.unit}`, 300, y);
      pdf.text(Number(item.amount).toFixed(2), 450, y); y += 17;
    }
    y += 15;
    pdf.text(`Subtotal: INR ${Number(invoice.subtotal).toFixed(2)}`, 370, y); y += 16;
    pdf.text(`Tax: INR ${Number(invoice.tax_amount).toFixed(2)}`, 370, y); y += 18;
    pdf.setFontSize(12); pdf.text(`Total: INR ${Number(invoice.total).toFixed(2)}`, 370, y);
    pdf.save(`${invoice.invoice_number}.pdf`);
  };

  const account = data?.account;
  const usage = data?.usage_summary;
  return (
    <main className="min-h-screen bg-slate-950 p-4 text-white sm:p-8">
      <Script src="https://checkout.razorpay.com/v1/checkout.js" strategy="afterInteractive" onLoad={() => setReady(true)} />
      <div className="mx-auto max-w-6xl space-y-7">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">Usage &amp; Billing</h1>
            <p className="mt-2 text-slate-400">Postpaid billing: pay for verified cloud usage, not advance wallet deposits.</p>
          </div>
          <button onClick={() => void load()} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-sm"><RefreshCw className="h-4 w-4" /> Refresh</button>
        </header>

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Current outstanding</p>
            <p className="mt-2 text-3xl font-bold">₹{Number(account?.outstanding || 0).toFixed(2)}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="text-sm text-slate-400">Account credit limit</p>
            <p className="mt-2 text-3xl font-bold">₹{Number(account?.credit_limit || 0).toFixed(2)}</p>
          </div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <p className="flex items-center gap-2 text-sm text-slate-400"><ShieldCheck className="h-4 w-4" /> Account status</p>
            <p className="mt-2 text-2xl font-semibold capitalize">{account?.status || 'Loading'}</p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <h2 className="text-xl font-semibold">Usage ledger</h2>
          <p className="mt-1 text-sm text-slate-400">{usage?.ledger_entries || 0} recorded usage entries · Uninvoiced usage ₹{Number(usage?.accrued_uninvoiced || 0).toFixed(2)}</p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-2">Time</th><th>Resource</th><th>Service</th><th>Usage</th><th className="text-right">Charge</th></tr></thead>
              <tbody className="divide-y divide-slate-800">
                {(usage?.recent_usage || []).slice(0, 50).map((row, index) => (
                  <tr key={`${row.cycle_start}-${index}`}><td className="py-3 text-slate-400">{new Date(row.cycle_start).toLocaleString()}</td><td>{row.resource_name}</td><td>{row.service}</td><td>{row.quantity} {row.unit}</td><td className="text-right">₹{Number(row.amount).toFixed(2)}</td></tr>
                ))}
                {(!usage?.recent_usage || usage.recent_usage.length === 0) && <tr><td colSpan={5} className="py-6 text-center text-slate-500">No metered usage recorded yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
          <div className="flex items-center gap-2"><FileText className="h-5 w-5 text-cyan-300" /><h2 className="text-xl font-semibold">Monthly invoices</h2></div>
          <div className="mt-4 flex flex-wrap gap-3">
            <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2" />
            <button onClick={() => void generateInvoice()} disabled={busy || !month} className="rounded-lg bg-cyan-500 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50">{busy ? 'Working…' : 'Generate invoice'}</button>
          </div>
          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[650px] text-sm">
              <thead className="text-left text-xs uppercase text-slate-500"><tr><th className="py-2">Invoice</th><th>Period</th><th>Total</th><th>Payment</th><th className="text-right">Actions</th></tr></thead>
              <tbody className="divide-y divide-slate-800">
                {(data?.invoices || []).map((invoice) => (
                  <tr key={invoice.id}>
                    <td className="py-3 font-mono text-cyan-300">{invoice.invoice_number}</td>
                    <td>{invoice.period_start.slice(0, 10)} – {invoice.period_end.slice(0, 10)}</td>
                    <td>₹{Number(invoice.total).toFixed(2)}</td>
                    <td className="capitalize">{invoice.payment_status || 'unpaid'}</td>
                    <td className="text-right">
                      <button onClick={() => downloadInvoice(invoice)} className="mr-2 rounded border border-slate-700 px-3 py-1.5"><Download className="inline h-3 w-3" /> PDF</button>
                      {invoice.payment_status !== 'paid' && Number(invoice.total) > 0 && (
                        <button disabled={busy || !ready} onClick={() => void payInvoice(invoice)} className="rounded bg-blue-600 px-3 py-1.5 disabled:opacity-50">{busy ? <Loader2 className="inline h-3 w-3 animate-spin" /> : 'Pay with Razorpay'}</button>
                      )}
                    </td>
                  </tr>
                ))}
                {(!data?.invoices || data.invoices.length === 0) && <tr><td colSpan={5} className="py-6 text-center text-slate-500">No invoices yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        {message && <p className={`rounded-xl border p-4 text-sm ${message.ok ? 'border-emerald-800 bg-emerald-950 text-emerald-300' : 'border-red-800 bg-red-950 text-red-300'}`}>{message.text}</p>}
      </div>
    </main>
  );
}
