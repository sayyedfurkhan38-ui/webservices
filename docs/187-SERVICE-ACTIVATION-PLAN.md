# CrunchWebServices: 187-entry honest activation plan

## Meaning of "working"
A catalog entry is working only when it has a real provider/product mapping, authenticated create/provision API, provider-confirmed resource ID, read/status, supported lifecycle operations, owner-scoped database record, usage/billing logic, cleanup, and passing integration tests. A UI card, shared category route, generated label, or API credential check is not a live service.

## Current backend adapters discovered in this branch
- Compute/GPU: E2E Networks adapter in `app/api/compute/route.ts`. Provider call and DB persistence exist; live provider test, SKU availability, actual status polling and metering are not proven.
- Object Storage: Cloudflare R2 adapter in `app/api/storage/route.ts`. Bucket create/delete exists; upload/download, archive-tier correctness and metering need work.
- Managed Postgres/pgvector: Neon adapter in `app/api/database/route.ts`. It does not provision MySQL, Redis, document DB, analytics warehouse or all catalog DBs.
- CDN: Bunny pull-zone adapter in `app/api/cdn/route.ts`. It does not provision private networking, DNS, TLS, WAF, DDoS or load balancers.
- Redis cache: Upstash adapter in `app/api/cache/route.ts`. Provider create/delete exists; test connectivity, provider ID lifecycle and billing correctness.
- AI inference: OpenRouter adapter in `app/api/ai/route.ts`. Only supported inference models; no training/fine-tuning/GPU endpoints.

## Catalog families requiring real implementation or partner adapter
Networking (private VPC/peering, DNS, DDoS, managed TLS), security (IAM/MFA/secrets/KMS/WAF), serverless functions/containers, monitoring/logging/tracing/alerts, L4/L7/global load balancers, CI/CD runners, container registry, managed Kubernetes/node pools, AI training/fine-tuning/endpoints, analytics/event ingestion/warehouse, Kafka/queues/email/webhooks, API gateway/policies/analytics, wallet/usage/invoices/budget alerts, teams/RBAC/SSO, backup/snapshots/cross-region recovery, support/ticket/docs/status, CLI/SDK/API keys, audit/compliance/policy center, marketplace stacks.

## Required adapter contract
Each adapter must implement:
1. Validate authenticated tenant/user, permission, service-specific input, wallet and quotas.
2. Create real resource at the named provider and persist provider resource ID + tenant ownership.
3. Poll provider until stable state; never mark RUNNING just because create was accepted.
4. GET/list provider-backed status and reconcile drift.
5. Only expose lifecycle actions the provider supports; verify returned state.
6. Meter actual provider usage; idempotent billing and ledger reconciliation.
7. Delete at provider first, confirm outcome, then clean local row; support orphan reconciliation.
8. Secrets stored only in Vercel env/secret manager; never return provider credentials in API responses.
9. Tenant RLS, audit logs, rate limits, retries, idempotency, timeout and tests.
10. CI test against mock contracts plus credentialed sandbox/low-cost provider test; live PASS only after real external verification.

## Safe activation phases
A. Fix existing adapters and end-to-end test Compute, R2, Neon, Bunny, Upstash and OpenRouter.
B. Pick a real provider/partner for each missing service family; add adapter and supported product mapping. Do not invent backend SKUs.
C. Add provider status/reconciliation, secure connection secret handling, usage metering and tenant isolation.
D. Build/deploy and test each provider's resource lifecycle; label catalog entries live only on evidence.
E. Publish per-entry status and provider/pricing disclosure; remove unsupported price claims until supplier quotes are confirmed.

## Current truthful state
187 catalog entries advertised. A handful of backend adapter families exist in code. 187/187 real live services are not currently evidenced. Provider secrets, plan availability, production tests and partner contracts are required for activation; resource creation can incur costs.
