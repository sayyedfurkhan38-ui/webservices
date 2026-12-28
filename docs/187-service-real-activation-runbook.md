# CrunchWebServices — 187 Service Real Activation Runbook

Date: 2026-12-28
Working branch: cws-187-real-provider-readiness
Baseline: aws-compatible-cloud-platform
Scope: safe implementation and operator activation checklist. This document does not claim provider tests have passed or that any service is live.

## Production contract for every catalog item

A catalog entry may show **Live** only after all applicable gates pass:

1. **Capability mapping**: stable catalog ID → implemented product/API → named provider → exact provider product/plan/region; variants such as Spot/Reserved/Dedicated/Edge must be real provider capabilities, not generated display names.
2. **Authentication and tenancy**: authenticated user, organization/project scope, RBAC permission check, server-side provider credential, Supabase RLS; never trust a client-supplied user/org ID alone.
3. **Lifecycle API**: Create, List, Details, Update/configure, Delete; Start/Stop/Reboot only where the provider supports it. Validate input and provider plan/region availability.
4. **Truthful state**: save provider resource ID and request/correlation ID; expose provider-confirmed state, timestamps, error code/message and retryability. Do not optimistically claim Running/Live before provider confirmation.
5. **Reliability**: idempotency key for create/payment/meter events; bounded retries with backoff for retryable failures; no retries for invalid/unauthorized requests; compensate/clean up if local persistence fails after provider creation.
6. **Metering and finance**: provider usage or a documented measured proxy; immutable usage/ledger records; idempotent wallet debit/refund; balance concurrency protection; invoice/receipt and reconciliation. Do not bill a paused/unconfirmed resource as running.
7. **Operations**: health/readiness checks, provider API health, resource metrics/logs, alerts, audit trail, rate limits, secret rotation and support diagnostics.
8. **Customer experience**: AWS-like terminology and familiar flow, onboarding/import helper, clear quota/region/plan choices, API docs, SDK/CLI, migration guides and errors that explain next action.
9. **Verification**: unit tests, auth/RLS negative tests, provider sandbox or approved low-cost real resource, create→read→update→lifecycle→meter→delete E2E, failure/retry/refund tests. Attach evidence and timestamp.
10. **Status policy**: Not Implemented / Needs Credentials / Provider Test Required / Degraded / Live. “Live” means the current deployment passed the defined smoke tests; never infer it from a UI card or successful build.

## Read-only audit snapshot (from current branch files; recheck before activation)

Existing provider route code was found for:
- Compute VM/GPU → E2E Networks (app/api/compute/route.ts, E2E_API_TOKEN)
- Managed PostgreSQL project → Neon (app/api/database/route.ts, NEON_API_KEY)
- R2 bucket → Cloudflare R2 (app/api/storage/route.ts, Cloudflare account/token or R2 keys)
- AI inference → OpenRouter (API key and reported usage/cost required by existing billing path)
- Local platform records/endpoint probes/secrets → app/api/platform/route.ts (not equivalent to hosted serverless, complete IAM or monitoring)

This is **code present**, not proof of live credentials, actual provider resources, or successful end-to-end tests.

Known gaps from source review:
- Compute records provider-accepted resources as paused pending confirmation; status polling/reconciliation and a complete lifecycle contract need verification. The console's “first hour billed” wording must match real ledger behavior.
- Neon PostgreSQL is not MySQL/Redis/document DB, and one adapter does not make those catalog items live.
- R2 bucket CRUD does not establish object upload/download, block storage, shared file systems, archive lifecycle or storage metering.
- OpenRouter inference does not establish GPU hosting, model training, fine-tuning or managed autoscaling endpoints.
- Catalog expansion creates display variants; each must be validated against provider capability and pricing.
- Auth/RLS, organization isolation, wallet reconciliation, Razorpay payment, and all real provider operations still need production E2E proof.

## Operator activation checklist — where the owner must configure/test

Do not paste credential values into chat or commit them. Add them as encrypted Production/Preview environment variables in Vercel Project → Settings → Environment Variables, then redeploy the correct environment.

| Provider / platform | Variables / account setup | Owner verification |
|---|---|---|
| E2E Networks Compute | E2E_API_TOKEN; provider account must have API access, quotas, supported plans and regions | Provider console: verify created instance exists, actual plan/region, power state, network/IP and delete; use a budget-approved smallest VM |
| Neon PostgreSQL | NEON_API_KEY | Neon console: verify project/branch/database/role created, connection works, limits/region and delete |
| Cloudflare R2 | CLOUDFLARE_ACCOUNT_ID + scoped CLOUDFLARE_API_TOKEN, or R2 access/secret key pair | Cloudflare dashboard: verify bucket create/list/delete and test object upload/download with least-privilege credentials |
| Bunny CDN | BUNNY_API_KEY where adapter uses it | Bunny dashboard: confirm pull zone/origin configuration, DNS/TLS and real cache-hit test |
| OpenRouter AI | OPENROUTER_API_KEY | Run one low-cost test prompt; verify provider response, reported usage/cost, platform ledger debit and failure handling |
| Supabase | NEXT_PUBLIC_SUPABASE_URL, server-only SUPABASE_SERVICE_ROLE_KEY; migrations and RLS | Supabase SQL Editor: migration status, RLS policies, two-org negative test, ledger uniqueness/idempotency |
| Secrets encryption | CWS_SECRETS_ENCRYPTION_KEY (strong random key, store only in server env) | Verify encrypt/decrypt, no plaintext in DB/logs, rotation plan and key backup |
| Clerk / sign-in | Clerk production keys/domain and Supabase JWT integration as configured in project | Production sign-up/login/logout, session expiry, organization membership and API permission tests |
| Razorpay wallet | Razorpay test/live keys and webhook secret per project configuration | Test mode first: order→payment→signature/webhook verify→single wallet credit; replay webhook and ensure no duplicate credit |

If a variable is absent or provider access/quota is not enabled, the route must report **Needs Credentials/Provider Setup**, not silently fall back to a fake resource.

## AWS-like compatibility work order

1. **Compute / EC2 equivalent** — finish provider plan/region discovery, Create/List/Details/Update, provider-confirmed status polling, supported Start/Stop/Reboot/Delete, network/IP/SSH information, idempotency, usage metering, wallet/invoice, org/RLS, logs/alerts, and provider-backed E2E test. Do not launch expensive GPU/production instances without owner-approved budget.
2. **Storage / S3** — bucket and object CRUD, keys/permissions, upload/download/multipart, versioning/lifecycle, quotas, usage/egress metering, region/availability and S3-compatible API/CLI.
3. **Database / RDS** — each engine must have its own real adapter or be marked unsupported; provision, connection secret, backup/restore, status, resize, maintenance and billing.
4. **Networking / VPC** — real networks/subnets/routes/firewall/public IP/load balancer/DNS/TLS and provider-supported regions; avoid simulated resource IDs.
5. **Security / IAM** — organizations, users, roles/policies, scoped API keys, MFA/SSO where supported, secrets/KMS, audit and least privilege.
6. **Kubernetes / DevOps** — actual cluster/control plane/node pools, kubeconfig delivery securely, upgrades, autoscaling, registry and deployment pipelines.
7. **CDN / Monitoring / Messaging / Analytics / DR / Support / API management** — provider-backed setup, real traffic/telemetry, usage and failure tests; local mock features must be labelled clearly.
8. **AI/ML** — distinguish API inference, dedicated hosted endpoints, GPU compute, training and fine-tuning; only claim each separately when implemented and tested.
9. **All remaining catalog items** — generate a machine-readable 187-item map with stable IDs, provider adapter, capability coverage, plan/region source, test status and evidence. No generated variant inherits Live from its parent.

## Test evidence record

For each service, capture: catalog ID/name; provider and provider resource ID (redact secrets); deployment commit; test environment; region/plan; test time; create/list/details/update/lifecycle/delete results; org A vs org B access-denied result; provider state; usage record; wallet ledger/invoice reference; logs/request ID; cleanup confirmation; final status and known limitations.

## Important boundary

The repository can be updated and built without customer secrets, but real provider tests require the owner's configured credentials, quotas, provider dashboard access and approval for billable resources. This runbook is a starting deliverable; it is not a claim that all 187 entries are implemented or live.
