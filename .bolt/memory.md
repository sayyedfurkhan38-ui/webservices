# Project memory

## Product intent & audience

- CrunchWebServices: dark-mode enterprise cloud and DevOps console built with Next.js App Router.
- Core surfaces: public service catalog, authenticated production console, prepaid wallet billing, native API/CLI connect, and a separate training and certification academy.
- Rates are shown in INR with included capabilities and a clearly marked S3 storage/egress free tier. Avoid unverified savings and certification claims.

## Brand personality & voice

- Enterprise-grade, direct, and transparent about service availability and deployment configuration.
- Trust messaging: uptime SLA, AES-256 and TLS 1.3 encryption, DPDP/GDPR readiness, and enterprise cloud native.

## Visual design & UX direction

- Dark mode with cyan/violet accents.
- The public header keeps Training & Certification separate from the production console.
- Console settings cover organization/tax details, account access, keys, webhooks, and audit history.
- Resource lifecycle actions must call the configured native CrunchWebServices control plane; do not report local-only status changes as provider operations.

## Architecture notes

- Application APIs live under `/api`; `/v1/*` rewrites to the same native API handlers.
- `tools/cws-cli` contains the first-party Node.js CLI using `CWS_API_KEY`.
- Console and billing data are scoped to the signed-in Clerk account through server-side Supabase service-role access.
- API secrets are stored as SHA-256 hashes and only returned once.
- Provider-backed provisioning and native lifecycle controls require deployment secrets and must fail explicitly when unavailable.
- Audit events are captured by database triggers; apply the latest Supabase migration before using the new console hubs.
