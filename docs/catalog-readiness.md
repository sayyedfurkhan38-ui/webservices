# Catalog inventory and release readiness

Assessment of the repository at `346c115`. Static code inventory only, not a live readiness sign-off or provider compatibility guarantee.

The catalog has **187 entries in 20 categories**: 100 named definitions and 87 generated variants. The capability registry classifies 9 entries as having a related module, 20 as partial, and 158 as catalog-only. All 187 are marked not live-verified. The repository does not contain an authoritative separate 10-category inventory. `getCatalogInventory()` in `lib/services.ts` emits an entry-level map; module links are descriptive, not provisioning grants. The catalog no longer maps an unknown SKU to an unrelated POST request.

## Release gates in this branch

- Paid compute and cache creation remain blocked until provider contract and lifecycle verification. The sandbox creates no provider instance or wallet charge. Cache cleanup by name is intentionally disabled for legacy paid records.
- Live vector launch is blocked until pgvector is installed and verified. Legacy buckets remain unchanged. Newly tenant-managed buckets have opt-in R2 object CRUD; see [the R2 release notes](r2-objects.md). The signed S3 fallback rejects archive requests rather than silently creating a different class.
- Provider email returns success only when accepted by Resend. Resource lifecycle failures retain the local status rather than fabricating results, and noncompute resources must use their dedicated modules. Health distinguishes configured, reachable, and unknown.
- Historical records are unchanged and still need reconciliation. The browser usage ticker and server meter remain separate; the checked-in Vercel schedule is daily, not hourly. Do not enable paid launches based on this assessment.

## Production blockers

- **Compute and cache:** Verify provider contracts, account/project and SKU mapping, asynchronous readiness, stable provider identifiers, and deletion before enabling paid workflows. The pre-audit code could persist or bill on failed provisioning.
- **Storage and CDN:** Verify R2 archive classes, actual object operations, quotas, ownership and nonempty-bucket deletion semantics, plus Bunny DNS/TLS and data-plane delivery. Creating a bucket or zone is not evidence of service availability.
- **Database:** Verify Neon create/connection/delete with a dedicated project and validate pgvector separately. Reconcile timeouts and partial resources before enabling routine charging.
- **Platform and messaging:** HTTP registrations/probes are not managed function deployment, an API gateway, or scheduled monitoring. Resend acceptance alone is not delivery evidence. Validate webhook delivery rather than relying on registration.
- **Billing:** Reconcile first-hour charges, client ticks, and hourly processing. Verify scheduling, currency conversions, idempotency, atomic debits, retries, insufficient funds, Razorpay settlement, and refunds without production charges.
- **Security:** Verify tenant boundaries for resource lists, individual resources, object flows, lifecycle actions, scope enforcement, and provider credentials. Run two-tenant tests with isolated accounts and a disposable data store, not the existing production Supabase database.

## Release checks still needed

1. Run a clean install, `npm run typecheck`, and `npm run build`. On Node 22.18+ run `node --test tests/catalog.test.mjs` for catalog invariants. This does not test the routes at runtime.
2. In isolated test accounts, validate authentication, authorization, correct provider request and response shapes, timeouts, retries, status transitions, read/update/delete, and cleanup. Exercise payment test mode and reconcile provider usage with the test ledger.
3. Reconcile any historical fallback records separately; this audit does not modify databases, existing resources, or charges.

## API routes

GitHub contained the following 30 Next.js route files on the audit base. Listed methods are source exports, not runtime verification.

| Path | Exported methods |
| --- | --- |
| `/api/academy/exam` | GET |
| `/api/admin` | GET |
| `/api/ai` | POST |
| `/api/billing/meter` | GET, POST |
| `/api/cache` | POST, DELETE |
| `/api/cdn` | POST, DELETE |
| `/api/certificates` | GET, POST |
| `/api/compute` | POST |
| `/api/console/api-keys` | GET, POST, DELETE |
| `/api/console/audit` | GET |
| `/api/console/data` | GET |
| `/api/console/organization` | GET, PUT |
| `/api/console` | GET |
| `/api/console/ssh-keys` | GET, POST, DELETE |
| `/api/console/webhooks` | GET, POST, DELETE |
| `/api/database` | POST, DELETE |
| `/api/diagnostics` | POST |
| `/api/email` | POST |
| `/api/health-check` | GET |
| `/api/keys` | GET, POST, DELETE |
| `/api/payment/razorpay-order` | POST |
| `/api/payment/razorpay-verify` | POST |
| `/api/platform` | GET, POST, DELETE |
| `/api/resources/[id]/actions` | POST |
| `/api/storage/objects` | GET, POST, PUT, DELETE |
| `/api/storage` | POST, DELETE |
| `/api/support-ai` | POST |
| `/api/wallet/deposit-intent` | GET, POST |
| `/api/wallet/deposit` | POST |
| `/api/wallet/usage` | POST |
