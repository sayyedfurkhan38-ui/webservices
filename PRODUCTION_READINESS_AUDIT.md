# CrunchWebServices production-readiness audit

**Assessment date:** 2026-12-24  
**Scope:** Local repository inspection and build validation. No production database or provider credentials were available to this process.

## Summary

This is an existing Next.js application with Supabase migrations, Clerk authentication, wallet/payment routes, and provider-specific API routes. This pass made a focused OpenRouter billing correction; it did not complete a full production audit or activate all catalogue services.

The repository reports 187 catalogue entries, but `lib/services.ts` creates them by expanding a smaller set of entries into variants across 20 custom categories. That is not the requested authoritative 10-category catalogue. The complete 187 service names were not present in the supplied prompt, so replacing the current catalogue would require inventing entries. No catalogue, customer, or production database data was changed.

## Changes completed

- The AI API now rejects unsupported model IDs rather than silently substituting another model.
- AI requests validate message roles and sizes, have a bounded output token count and provider timeout, and require OpenRouter-reported token counts and cost.
- Wallet usage charges are calculated from the reported provider cost, not a hardcoded per-model token price. The current conversion remains the existing fixed ₹88/USD rate, with rounding to paise and a ₹0.01 minimum for positive provider cost; this is not a configurable markup or live exchange rate.
- The AI console displays the reported provider cost separately from the wallet charge.

## Repository findings and deployment status

| Area | Local repository evidence | Live status |
| --- | --- | --- |
| E2E Networks | `app/api/compute/route.ts` makes an instance-creation request using `E2E_API_TOKEN`. The current handler does not consume a project ID. | Not tested; `E2E_API_TOKEN` is missing. |
| Cloudflare | `app/api/storage/route.ts` provisions/deletes R2 buckets using `CLOUDFLARE_ACCOUNT_ID` and either `CLOUDFLARE_API_TOKEN` or R2 credentials. | Not tested; account ID, API token, and R2 credentials are missing. |
| Bunny | `app/api/cdn/route.ts` creates and deletes pull zones using `BUNNY_API_KEY`. | Not tested; `BUNNY_API_KEY` is missing. |
| OpenRouter | `app/api/ai/route.ts` invokes Chat Completions and uses the returned usage cost for wallet billing. | Not tested; `OPENROUTER_API_KEY` is missing. |
| Supabase | Local migrations define profile sync, wallet initialization, wallet deposit, and organization-membership contracts. | Production schema, PostgREST cache, RLS state, and migration status could not be queried; `SUPABASE_SERVICE_ROLE_KEY` is missing. |
| Authentication | The application uses Clerk middleware and server-side Clerk auth helpers. | Production Clerk keys, domain redirects, and live sign-up/login could not be checked. |
| Payments | The Razorpay verification route checks the payment signature and verifies the order/payment with Razorpay before crediting through an RPC. | No live/test transaction was performed; Razorpay credentials were not checked in this process. |

The local migration contract includes `org_members.organization_id`, `profiles.updated_at`, `sync_clerk_profile(p_user_id, p_full_name, p_email)`, `ensure_clerk_wallet(p_user_id)`, and a six-argument `deposit_wallet_for_user`. These are source-control facts only; they do not prove that the production database has applied those migrations or refreshed its schema cache.

## Provider activation result

- **Provider connections verified:** None; credentials were absent, so no authenticated provider request was made.
- **Resources provisioned or lifecycle-tested:** None.
- **Provider API routes present locally:** E2E compute creation, Cloudflare R2 bucket create/delete, Bunny pull-zone create/delete, and OpenRouter chat inference.
- **Services fully activated:** Not established.
- **Services partially implemented locally:** The provider-backed flows listed above; live permissions, resource status synchronization, complete metering, and production billing were not verified.
- **Services unavailable / provider gaps:** The full catalogue cannot be mapped reliably without its authoritative service list and provider capability/account evidence. No unsupported service is reported as active.
- **Production readiness:** Not verified. Do not use this report as evidence of a production provider connection, completed migration, or end-to-end billing test.

## Required deployment configuration

Configure secrets in the Vercel project’s **Settings → Environment Variables** for the appropriate deployment environment. Do not put secret values in source control or chat.

- E2E: `E2E_API_TOKEN`. The current route has no project-ID environment variable or project-ID handling; confirm the official API’s project selection requirements before extending it.
- Cloudflare: `CLOUDFLARE_ACCOUNT_ID` and either `CLOUDFLARE_API_TOKEN` (with R2 bucket permissions) or `CLOUDFLARE_R2_ACCESS_KEY` plus `CLOUDFLARE_R2_SECRET_KEY`.
- Bunny: `BUNNY_API_KEY` with pull-zone permissions.
- OpenRouter: `OPENROUTER_API_KEY` with access to the models configured in the console.
- Supabase schema verification: `NEXT_PUBLIC_SUPABASE_URL` and server-only `SUPABASE_SERVICE_ROLE_KEY`.

After configuration, run read-only connection checks first. Provisioning, payment, and deletion tests require explicit approval and a low-cost test plan; none were attempted here.

## Validation

- `npm run build` — passed.
- `npm run typecheck` — passed after the build generated Next.js types.
- `npm run lint` — passed; Next.js reports that `next lint` is deprecated.
- Live provider, payment, authentication, and database tests — not run.
