# 187 Services — Batch Work and Blocking Dependencies

This is the complete shared execution checklist; it does not label catalog items as live merely because a route or UI exists.

## 1. Catalog + product truth
- Preserve all 187 entries and categories.
- Replace generated Spot/Reserved/Dedicated/Edge variants with explicit product metadata; don't imply separate provider SKUs without supplier confirmation.
- Each item needs provider, product/SKU, region, price source, API route, lifecycle, usage metric, capability limits, and readiness state.
- Hide or mark unavailable any product without an adapter, real provider, or implementation.

## 2. Shared platform foundation (blocker for every service)
- Resolve Clerk identity and map it to a stable Supabase user/org identity.
- Enforce tenant isolation and RBAC on every resource, wallet, transaction, credential, and API route.
- Make wallet debit/deposit and usage ledger atomic, idempotent, and concurrency-safe.
- Add provider request IDs, idempotency, retries with bounded backoff, timeouts, audit records, and orphan-resource reconciliation.
- Store provider credentials only in server-side secret management; never return connection secrets in catalog/list APIs or logs.
- Add per-resource metering source, price reconciliation, stop-on-low-wallet policy and billing dispute/recovery records.

## 3. Existing provider-backed adapters
- Compute/E2E Networks: validate documented SKU/region/request contract, create/read/status/start/stop/delete, status-based billing and orphan cleanup.
- R2: bucket lifecycle plus object PUT/GET/DELETE, tenant policies, size/operation/egress metering, and delete-empty safety.
- Neon: project/branch/endpoint/role creation, SQL connectivity, encrypted credential storage/one-time secure reveal, exact project delete and partial-failure cleanup.
- Upstash: create/read/connect, Redis PING and SET/GET/DEL smoke, provider-ID lifecycle, secure connection info and charge reconciliation.
- Bunny: pull zone readback, preserve origin scheme/path, hostname/TLS/cache/purge/health checks and traffic metering.
- OpenRouter: model availability/price lookup, inference request/usage/cost verification, idempotent charge ledger and provider error redaction.

## 4. Additional catalog service families
For each family, select a real supplier/API or build and operate the underlying infrastructure before enabling customer provisioning: block/file/archive storage, MySQL/document DB, private networking/DNS/DDoS/TLS, IAM/MFA/secrets/KMS/WAF, serverless, logs/metrics/tracing, L4/L7/global load balancing, CI runners/registry/Kubernetes, training/fine-tuning/model hosting, analytics warehouse/event ingest, Kafka/queues/email/webhooks, API gateway, teams/SSO, snapshots/DR, support/status, SDK/CLI, governance/compliance, marketplace stacks.

## 5. Verification suite
- Unit/mock contract tests for every provider adapter: success, 4xx/5xx, timeout, invalid JSON, missing ID, persistence failure, duplicate requests, cleanup failures.
- Two distinct users/orgs: resource list/read/update/delete, wallet and API key cross-tenant access all denied.
- Wallet: insufficient funds, concurrent deductions, provider fail/no charge, provider success/charge, duplicate event/idempotency, charge failure/reconciliation, hourly metering, stop at threshold.
- Live provider tests: credential preflight first; create/read/data-plane/delete only in isolated test accounts, bounded spend and approved resources; no production customer resources.
- Build/typecheck, route smoke tests, production deployment status, and customer workflow end-to-end.

## 6. Required secure configuration (names only; values go in Vercel/provider secret settings)
- Clerk publishable/secret keys and webhook signing secret as applicable
- Supabase project URL, anon key, service role key (server only)
- E2E Networks API token
- Cloudflare account ID, API token and/or R2 access key/secret
- Neon API key
- Upstash email/API key
- Bunny API key and dedicated test origin
- OpenRouter API key
- Provider-specific credentials for new suppliers, plus price/region/SKU agreements

## Important
This repo currently has six provider adapter families reviewed, not 187 independently implemented provider products. API credentials alone cannot activate missing provider SKUs, hardware, network capacity, contracts, data-plane code, metering or tenant isolation. Never run paid create/delete tests without explicit spend approval and cleanup plan.
