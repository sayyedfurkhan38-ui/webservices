# Postpaid billing rollout

This branch introduces a postpaid billing foundation. It is not safe to treat it as production-ready until the migration, provider metering, payment test, tax configuration, and deployment checks are completed.

## Billing behavior
- Hourly metering writes verified, non-placeholder running-resource usage to `billing_usage_ledger`.
- The hourly meter no longer debits `wallet.balance`.
- `billing_accounts.outstanding` tracks accrued pre-tax usage; the default soft credit threshold is ₹1,000 and can be adjusted per customer.
- The billing page shows outstanding usage, usage ledger entries, monthly invoices, and Razorpay invoice payment.
- Monthly invoice generation runs on the first day of the month for the previous calendar month.
- Razorpay payment is confirmed server-side and settled idempotently through `settle_postpaid_invoice`.

## Required deployment steps
1. Apply `supabase/migrations/20261231120000_postpaid_usage_billing.sql` after the existing invoice/base schema migrations.
2. Deploy the branch to a Vercel preview first. Do not merge to production until build/type checks pass.
3. Configure Vercel environment variables: `CRON_SECRET`, `RAZORPAY_KEY_ID` (or `NEXT_PUBLIC_RAZORPAY_KEY_ID`), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. Keep secrets server-side; never commit them.
4. In Razorpay Dashboard, add webhook URL `https://YOUR_DOMAIN/api/billing/invoices/webhook`, subscribe to `payment.captured` and `order.paid`, and set the same webhook secret in Vercel.
5. Confirm Razorpay account activation, KYC, INR payment methods, and automatic capture settings. Test using Razorpay test mode first.
6. Vercel Hobby allows only daily Cron runs, so hourly metering must use a trusted external scheduler (or upgrade Vercel to a plan that supports hourly Cron). Call `/api/billing/meter` hourly with `Authorization: Bearer $CRON_SECRET`. The monthly invoice route remains on Vercel Cron.
7. Run a controlled test with a provider-backed resource whose external ID is real. Verify one hourly ledger row, no wallet debit, invoice generation, Razorpay test payment, and one idempotent settlement.

## Important limitations / launch gates
- Existing prepaid wallet balances and historical records are not migrated or deleted. Keep historical balances visible for reconciliation; decide how to handle them before production cutover.
- The initial metering unit is one hourly rate per running resource. It is not yet granular CPU, bandwidth, storage byte-hour, API-call, or GPU utilization metering.
- A ₹1,000 soft credit threshold is a default account policy, not a hard provider-side stop. Do not offer unlimited postpaid access until provider stop/suspend actions and new-resource admission checks are enforced and tested.
- Tax is currently calculated at 18% to match the prior implementation. Confirm GST applicability, place-of-supply, registration, invoice numbering, and customer tax details with a qualified tax professional before issuing real tax invoices.
- Payment webhooks and signature verification must be tested in Razorpay test mode before live mode. Never manually credit balances from browser callbacks.
- Apply migration to a staging database first and back up production before migration. This migration creates new tables and adds invoice columns; it does not delete existing wallet data.
