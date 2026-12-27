# CrunchWebServices Provider Activation Matrix

Branch: aws-compatible-cloud-platform
Audit date: 2026-12-27

## Important status
The storefront catalog count (187) is not proof of 187 independently provisioned services. `lib/services.ts` uses `expand()` to create variants such as Spot/Reserved/Dedicated/Edge from a smaller set of definitions. A variant is not a separate provider integration unless its backend implements and validates that capability.

## Existing provider-backed API paths (code present; live credentials/test still required)
| Product capability | Route | Provider | Environment |
|---|---|---|---|
| VM/GPU create/list/start/stop/delete | `app/api/compute/route.ts` | E2E Networks | `E2E_API_TOKEN` |
| PostgreSQL project/role/endpoint create, list/delete | `app/api/database/route.ts` | Neon | `NEON_API_KEY` |
| R2 bucket create/list/delete | `app/api/storage/route.ts` | Cloudflare R2 | `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN` or R2 access/secret keys |
| User endpoint invocation, HTTP uptime probe, platform IAM-like local roles, encrypted secret records | `app/api/platform/route.ts` | External endpoint / local Supabase record | `CWS_SECRETS_ENCRYPTION_KEY` recommended |

These are code-level integrations, not a claim of successful live provisioning. Provider credentials, API permissions, account limits, schema, deployment, and end-to-end tests must be verified.

## Catalog categories requiring distinct provider adapters or implementation
The catalog includes service families that the above routes do not provision as real managed products:
- Block volumes, shared file storage, archive lifecycle and storage metering
- MySQL, Redis, Mongo/document DB, managed backup/PITR
- CDN delivery configuration, private networking, DNS zones, DDoS/WAF, TLS automation
- IAM/MFA/API-key provider integration, KMS/key rotation
- Serverless functions/containers/schedulers/event triggers
- Full metrics/logs/traces/alerts/incident delivery
- L4/L7/global load balancers and health checks
- CI runners, OCI registry/scanning, managed Kubernetes/node pools/autopilot, deployment pipelines
- AI model hosting/training/fine-tuning/endpoints (OpenRouter route/API key alone is not GPU hosting)
- Analytics warehouse/event ingestion/reporting
- Kafka/queues/email/webhook gateway
- API gateway/route stages/analytics
- Wallet billing/invoices/budget alerts/cost explorer end-to-end reconciliation
- Organization/team/SSO membership controls
- Snapshots/cross-region backups/recovery orchestration
- Support tickets/status/announcements, CLI/SDK, audit/compliance/policy/access reviews
- Marketplace templates that must orchestrate multiple actual resources

## Safe activation sequence
1. Configure provider credentials as Vercel encrypted environment variables (never commit keys or paste secrets into chat).
2. Deploy the backend route/adapter for a service family.
3. Add authenticated, organization/user-scoped create/read/update/delete and provider status reconciliation.
4. Store provider resource IDs in Supabase; don't mark resources running until provider status confirms.
5. Meter from provider usage/status, apply wallet deductions idempotently, and reconcile failures/refunds.
6. Run a real test resource with an approved budget; verify create, status, lifecycle, usage and delete.
7. Only then label that service family ACTIVE. Mark unsupported catalog variants BLOCKED/NOT IMPLEMENTED instead of advertising them as live.

## Known gaps from inspected routes
- Compute POST stores new resources as paused pending provider state confirmation; no provider status polling/reconciliation route was seen in this file.
- Compute/database lifecycle APIs are not a complete common service adapter layer.
- Database uses Neon PostgreSQL project provisioning; catalog entries for MySQL/Redis/document DB are not fulfilled by this route.
- Storage route provisions R2 buckets only; it does not provide block/file storage or full object upload/download lifecycle.
- Platform route contains local resource records and endpoint probes; these are not equivalent to hosted functions, managed IAM, or full monitoring products.
- Catalog `expand()` creates pricing/name variants without matching distinct provider plans/adapters.

## Required environment variables listed by project
`E2E_API_TOKEN`, `NEON_API_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_R2_ACCESS_KEY`, `CLOUDFLARE_R2_SECRET_KEY`, `BUNNY_API_KEY`, `OPENROUTER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CWS_SECRETS_ENCRYPTION_KEY`, plus Clerk and Razorpay configuration for auth/payment flows.

## Activation reporting
Do not report all 187 services active until each catalog item is mapped to an implemented provider capability and passes a real provision/status/lifecycle/billing test.