# Provider connection setup (zero-cost checks)

This guide is for the existing CrunchWebServices provider adapters. It does not provision infrastructure.

## Safety rules
- Store credentials only in Vercel Project Settings > Environment Variables or a local ignored .env.local.
- Never commit real tokens, database URLs, service-role keys, or passwords.
- Use Preview first. Do not expose provider secrets with NEXT_PUBLIC_ variables.
- The smoke test below performs read-only GET requests only. It does not create, update, delete, deploy, or purchase resources.
- A successful credential check does not prove that every product/API permission is enabled.

## Environment variables

| Provider | Required variables | Notes |
|---|---|---|
| E2E Networks | E2E_API_TOKEN | Existing app variable. Confirm the token's read-only account/instance-list scope and the official API base URL from the E2E account/API documentation before implementing an HTTP probe. |
| Cloudflare | CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN | Token should have only the read permissions needed for the enabled products. |
| Cloudflare R2 | CLOUDFLARE_R2_ACCESS_KEY, CLOUDFLARE_R2_SECRET_KEY, CLOUDFLARE_ACCOUNT_ID | S3-compatible credentials are distinct from the Cloudflare API token. Bucket name/endpoint must be configured per storage adapter, not guessed. |
| Bunny | BUNNY_API_KEY | Add storage-zone or pull-zone credentials only if the relevant adapter requires them; do not reuse the account API key as a storage password. |
| OpenRouter | OPENROUTER_API_KEY | Used for model listing/inference. The smoke test only lists models and does not run billable inference. |
| Neon | NEON_API_KEY | Database connection strings are separate runtime secrets and should be provisioned per customer/database workflow. |
| Upstash | UPSTASH_EMAIL, UPSTASH_API_KEY | Management API credentials. Redis REST URL/token are per database and are not interchangeable with management credentials. |

Existing application variables also include Supabase, Clerk, Razorpay, Resend and internal control-plane secrets. Do not rotate or rename them as part of this provider check.

## Zero-cost smoke test

Run:
```bash
npm run providers:smoke
```

The test checks variable presence and makes only read-only provider metadata/list calls:
- Cloudflare token verification
- Bunny pull-zone listing
- OpenRouter model catalogue
- Neon project listing
- Upstash database listing

E2E is reported as NOT TESTED until its exact official API base URL and documented read-only endpoint are confirmed. No endpoint is guessed.

A 401/403 means invalid credentials or insufficient scope. A timeout/network error is inconclusive. A 200 response proves only that the tested read endpoint accepted the credential.

## Current known issue
A prior Vercel environment audit surfaced a misspelled legacy Cloudflare variable name, `cloudfare_api_tocken`. The app expects `CLOUDFLARE_API_TOKEN`. Do not delete the legacy variable until deployment references have been checked; add/verify the correctly named variable in Preview and Production separately.

## Rollout
1. Add missing values in Vercel Preview environment only.
2. Run the smoke test in a trusted local environment or CI with masked secrets.
3. Review provider-specific permissions and adapter implementation.
4. Run unit/contract tests.
5. Only after separate approval, deploy to Production.
