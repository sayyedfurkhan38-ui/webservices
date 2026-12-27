# CrunchWebServices live verification audit — 2026-12-27

## Deployment
- Vercel production deployment: READY
- Production commit: `bd72968a766beaeb2cac920d900031669735110a`
- Production alias: `https://crunchwebservices.vercel.app`
- Build warnings observed: npm peer-dependency overrides and deprecated packages; no build failure in deployment status.
- Runtime log check: last 30 minutes returned no error/fatal logs. This is not proof of successful provider provisioning.
- 24-hour runtime log request was unavailable because Vercel Hobby retains only a short log window; 24-hour error-cluster query returned no runtime errors.

## Supabase RLS policy review
- 16 public tables have Row Level Security enabled.
- Each inspected table currently has a single authenticated-user ownership policy.
- Most policies compare `user_id` to `auth.jwt()->>'sub'`; profiles compares `id` to JWT sub.
- RLS enabled is not equivalent to verified tenant isolation. JWT subject mapping (Clerk vs Supabase Auth), service-role API access, organization membership, admin roles, and cross-user denial still need authenticated negative tests.
- No policy changes were made in this audit to avoid breaking live customer access.

## Provider coverage caveat
Current code has adapters/routes for:
- E2E Networks compute/GPU (provider create, list, delete, start/stop calls; provider status polling and verified SKU availability still need testing)
- Cloudflare R2 buckets (create/list/delete; object upload/download, policy and usage meter tests remain)
- Neon PostgreSQL/pgvector (project/branch/role provisioning; DB connectivity, secret handling and lifecycle tests remain)
- Bunny CDN pull zones (create/delete; DNS, TLS, WAF, networking and load balancing are not represented by this adapter)
- Upstash Redis (create/delete; live ping/write/read and billing tests remain)
- OpenRouter inference (supported chat models; no GPU training/fine-tuning or managed model endpoint provisioning)

Catalog total is 187 entries, many generated variants. These are not 187 distinct provider SKUs. Readiness status must distinguish catalog-only, adapter-present, provider-verified and lifecycle/billing-verified.

## Required test gates before calling services live
1. Credentialed provider preflight without printing secret values.
2. Authenticated create and provider-confirmed ID.
3. Provider status polling/readback and lifecycle operation verification.
4. Tenant ownership and cross-user/organization denial tests.
5. Object/data-plane operation test (upload/download, DB connection, Redis read/write, CDN fetch, AI response).
6. Meter actual provider usage, verify idempotent wallet deduction and ledger consistency.
7. Delete at provider, confirm provider cleanup, then local record cleanup; reconcile orphan resources.
8. CI build/typecheck/test and production deployment smoke tests.
9. Mark each individual catalog entry live only after the relevant gates pass.

## Cost and safety
- No paid compute/GPU, database or CDN test resources were created by this audit.
- Run the existing provider E2E script in safe preflight mode first. Resource creation mode requires explicit budget approval and temporary-resource cleanup.
- Provider credentials must stay in Vercel environment/secret storage; never paste or log secret values.

## Audit result
Production deployment is READY, the catalog is present, and RLS is enabled on the inspected public tables. The audit does not establish that 187/187 services are provisioned or live. Provider credentials, authenticated live tests, metering verification and partner coverage remain required.
