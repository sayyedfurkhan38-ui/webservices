# Shared contract route wiring — current branch audit

The shared provider contract is now accompanied by a route registry and automated guard tests. This is a factual integration inventory, not a statement that the six routes have already been fully refactored into adapter instances.

| Family | Existing route | Provider | State |
|---|---|---|---|
| Compute/VM/GPU | /api/compute | E2E Networks legacy endpoint | Adapter present, unverified |
| Object storage | /api/storage | Cloudflare R2 | Adapter present, bucket only; data-plane tests pending |
| Managed PostgreSQL | /api/database | Neon | Adapter present, PostgreSQL only |
| CDN | /api/cdn | Bunny CDN | Adapter present, lifecycle/readback/metrics pending |
| Redis | /api/redis | Upstash intended | Route missing on current branch; catalog-only |
| AI inference | /api/ai | OpenRouter | Inference present, tenant/metering E2E gates pending |

## Shared contract adoption status
- Shared types: added in lib/provider-contract.ts.
- Route-family/provider inventory: added in lib/provider-route-registry.ts.
- Readiness tests: tests/provider-route-registry.test.ts and tests/provider-contract.test.ts.
- Existing route handlers still use legacy auth/persistence helpers and are not yet converted to ProviderAdapter objects.
- Existing user_id isolation is not equivalent to full organization/project RBAC. Organization/project-aware schema, policies, secret vault, idempotent wallet ledger, operation queue, polling/reconciliation and provider E2E suites remain implementation work.
- Never show a service as Live until provider SKU/region, create, authoritative status, data-plane, lifecycle, metering, cleanup, cross-tenant isolation and failure recovery tests all pass.
