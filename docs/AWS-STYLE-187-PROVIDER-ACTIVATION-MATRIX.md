# AWS-style 187-service catalog — provider activation truth

The 187 entries are an AWS-like product catalog/navigation layer. Generated Spot/Reserved/Dedicated/Edge names are presentation variants, not claims that CrunchWebServices owns equivalent hardware or that each name maps to a separate upstream SKU.

## Activation contract

A catalog entry may be marked **Live** only when all are true:
1. A named upstream provider or operated platform is approved for that product family and region.
2. Provider SKU/plan/price is resolved from the provider's current API or signed rate card (not a guessed static price).
3. Authenticated tenant-scoped create, list/read/status, operation and delete flows work.
4. Provider resource ID and encrypted credentials/connection secrets are persisted safely; secrets never appear in list APIs or logs.
5. Usage is metered from provider usage data and charged through an atomic, idempotent ledger; failed provisioning is not charged and orphan resources are reconciled.
6. Automated contract tests plus isolated live smoke test pass, including cleanup and cross-tenant denial.

## Current code adapters (presence is not live proof)

| Catalog family | Current adapter | Real product coverage | Live status |
|---|---|---|---|
| Compute / GPU | E2E Networks `/api/compute` | Only provider-accepted exact VM/GPU SKUs after SKU/region contract validation | Not live-verified |
| Object Storage | Cloudflare R2 `/api/storage` | Bucket lifecycle; object data-plane and usage tests still required | Not live-verified |
| PostgreSQL / Vector | Neon `/api/database` | PostgreSQL project/branch/role; MySQL, Redis, document DB are not Neon PostgreSQL equivalents | Not live-verified |
| Cache | Upstash `/api/cache` | Redis service only; connectivity and data-plane smoke test required | Not live-verified |
| CDN | Bunny `/api/cdn` | Pull-zone CDN only; DNS/private network/DDoS/LB/TLS need separate provider capabilities | Not live-verified |
| Model inference | OpenRouter `/api/ai` | Supported model inference only; GPU training/fine-tuning/managed hosting need separate services | Not live-verified |

## AWS-like families needing provider selection or platform build

| Catalog family | Required real capability / provider class |
|---|---|
| Block, file, archive storage, snapshots, cross-region DR | Block/file storage API or operated storage cluster; snapshots, replication, restore and metering |
| MySQL, document DB, Kafka, queues, analytics warehouse | Managed DB/stream/queue/OLAP provider APIs or operated clusters; lifecycle, backup and usage APIs |
| Private networking, DNS, DDoS, TLS, L4/L7/global load balancing | Network/DNS/security provider APIs, tenant isolation, health checks, certificates and traffic metrics |
| IAM, MFA, secrets, KMS, WAF, SSO, governance/compliance | Identity and security product implementation; policy enforcement and audit evidence, not catalog labels |
| Serverless functions/containers, CI runners, registry, Kubernetes/node pools | Runtime/build/registry/Kubernetes provider or operated control plane; deploy, scale, logs, teardown and usage |
| AI training, fine-tuning, model endpoints | GPU capacity plus orchestration, model lifecycle, autoscaling and cost metering; inference gateway alone is insufficient |
| Logs, metrics, tracing, uptime, alerts, incident support/status | Telemetry stack, retention/search/alert delivery, status incident workflow and actual support operations |
| API gateway, analytics, developer SDK/CLI, marketplace | Working gateway policies, ingestion/reporting, published client/API contracts and vetted marketplace fulfillment |

## Required environment configuration

Set provider credentials only in Vercel/server-side secret settings. Never paste secret values into chat, source files, public responses, or logs. Configure the existing providers first, then add credentials only after selecting/contracting additional providers.

## Release gate

The catalog can remain AWS-style and broad, but unavailable product families must be shown as **Coming soon / Not provisionable** until the activation contract passes. Do not return `verifiedLive: 187` unless all 187 entries have passing live test evidence.
