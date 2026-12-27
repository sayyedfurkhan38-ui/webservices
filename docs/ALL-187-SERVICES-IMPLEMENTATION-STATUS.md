# All 187 Services — Implementation Status

## Baseline
- Catalog entries: 187
- Current provider route families reviewed: Compute/E2E, R2, Neon, Bunny CDN, Upstash Redis, OpenRouter inference
- Current verified-live count: 0 (no complete authenticated create/read/data-plane/billing/cleanup E2E evidence in this branch)
- Catalog-only entries must not be exposed as operational products.

## Adapter acceptance gate per service
A service may be marked live only after all gates pass:
1. Provider documented API and SKU/region validated
2. Credentials verified without exposing secrets
3. Authenticated customer/organization context
4. Provider create or connect succeeds and ID is persisted
5. Provider read/status confirms actual state
6. Real data-plane or service operation succeeds
7. Customer wallet/usage billing is atomic, idempotent, and reconciled
8. Lifecycle actions update provider and local state consistently
9. Provider delete/cleanup succeeds; orphan recovery documented
10. Cross-tenant access denied and tests pass
11. Failure, timeout, retry, and malformed response tests pass
12. Service UI/API advertises correct capability and limitations

## Batch execution order
- P0: Wallet atomic charging/idempotency, Clerk identity ↔ Supabase RLS isolation, resource persistence/orphan recovery
- P1: Fix/test existing 6 provider adapters (E2E, R2, Neon, Bunny, Upstash, OpenRouter)
- P2: Add object data-plane (R2), Redis PING/SET/GET, Neon SQL connectivity, Bunny origin/cache test, compute status readback
- P3: Expand providers and APIs for catalog-only service families based on supported provider contracts
- P4: Run authenticated multi-user E2E suite, usage reconciliation, cleanup, production smoke checks

## Cost and safety
No paid compute/GPU/database/CDN resources should be created in CI or production smoke tests by default. Live resource tests require explicit approval, isolated test account, bounded spend, and cleanup verification.

## Latest commits
- `fa4ade3741a17c108dd523dcfcead58209ccfb6d`: adapter audit
- `2e456098515f0e91bf1b1a1215b88a01b26047d9`: readiness regression tests
