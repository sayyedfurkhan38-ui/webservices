# CrunchWebServices — Shared Backend Contract for 187 Catalog Services

## Control-plane contract
All 187 catalog records must use one control-plane contract. Product-specific adapters may vary; auth, tenant scope, secrets, resource persistence, status, audit, usage, wallet ledger, retries and release gates must not.

## Resource lifecycle
`requested → provisioning → running → stopping → stopped → restarting → running → deleting → deleted`
Any provider timeout or non-authoritative result moves to `unknown` or `failed`, never optimistic `running`. Persist provider ID and request correlation ID before accepting further actions. Poll provider read/status until a terminal/steady state or timeout. Reconcile orphan provider resources against DB records. Start/stop/restart/delete must call the provider and confirm readback.

## Tenant and identity
- Derive user identity from verified Clerk session/JWT.
- Resolve active organization/project membership and role on server.
- Never trust organizationId/projectId passed by browser without membership check.
- Every resource, secret, usage, wallet, invoice and audit query filters by organization and project.
- Require owner/admin/developer role for resource mutations; read-only role can list/get/logs.
- Supabase RLS is defense in depth; server-side checks are mandatory too.
- Cross-tenant resource ID probing must return denial without leaking resource existence.

## Provider adapter
Every adapter implements exact current provider APIs and maps provider-supported SKUs, prices and regions. It must expose plan discovery, create, list, get/status, start/stop/restart where supported, delete, provider error/request IDs, optional logs/metrics. Unsupported operations are returned as explicit capability errors, not simulated success. Secrets stay server-side.

## Secrets
Store provider credentials in Vercel server environment or encrypted secret vault; use scoped least-privilege keys and rotation. Never return secrets in API JSON, client bundles, logs or exception text. Only return secret references and masked metadata.

## Usage and wallet
- Meter provider-confirmed usage windows/usage IDs; no estimated local tick as the sole billing authority.
- Deduplicate provider usage and wallet charges using unique idempotency keys.
- Atomic DB transaction locks/updates balance, writes ledger and usage charge together.
- Never charge on failed provisioning; reconcile provider bills with platform ledger.
- Reject negative/invalid amounts; use integer minor currency units and immutable ledger.
- Payment webhooks must be signature verified and idempotent; credit wallet only after provider-confirmed payment.

## Observability and reliability
Every operation emits request ID, organization/project, provider, resource, action, outcome and safe error metadata. Redact secrets/tokens/credentials. Retry only idempotent/transient errors with bounded exponential backoff. Use queue/outbox for long provisioning workflows. Expose operation status, provider sync time, logs, metrics and alerts.

## Per-service release gate
A service can show Live only when evidence records provider + exact SKU + provider region + test run ID + timestamp and all tests pass: credential/auth, create, provider read/status, data-plane action, lifecycle, metering/billing reconciliation, cleanup, tenant isolation, timeout/retry/failure recovery. Catalog variants such as Spot/Reserved/Dedicated/Edge are not provider SKUs until exact upstream mapping exists.

## Present known state
Catalog is 187 entries. Existing provider adapter families are E2E Compute, Cloudflare R2, Neon PostgreSQL, Upstash Redis, Bunny CDN and OpenRouter inference. Code presence does not mean live verification. Other service families require separate provider capability or platform implementation. Use readiness endpoint and activation matrix; never report all 187 live without evidence.
