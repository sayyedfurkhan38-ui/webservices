# Crunch Web Services implementation status

## Scope and current reality

The catalogue is a product catalogue, not proof that every listed item is independently provisionable. The current `lib/services.ts` catalogue expands base definitions into Spot, Reserved, Dedicated and Edge pricing variants. Those variants are not separate provider integrations or separate capacity pools.

The first provider adapters found in the repository are:

| Provider | Existing adapter | Main required configuration | Current verification |
| --- | --- | --- | --- |
| E2E Networks | `lib/providers/e2e.ts` | `E2E_API_KEY`, `E2E_API_TOKEN`, `E2E_PROJECT_ID` | Not verified by this code change |
| Cloudflare R2 | `lib/providers/cloudflare.ts` | Account ID and R2 access/secret credentials | Not verified by this code change |
| Bunny.net | `lib/providers/bunny.ts` | `BUNNY_API_KEY` | Not verified by this code change |
| Neon | `lib/providers/neon.ts` | `NEON_API_KEY` | Not verified by this code change |
| Upstash | `lib/providers/upstash.ts` | `UPSTASH_EMAIL`, `UPSTASH_API_KEY` | Not verified by this code change |

Other platform dependencies in the existing environment template include Supabase, Clerk, Razorpay, OpenRouter and Resend. A configured key alone does not mean an adapter or product workflow is implemented.

## Safe readiness endpoint

`GET /api/platform/readiness` returns:
- Service catalogue counts, including base services versus generated pricing variants.
- Provider adapter/configuration status based only on environment-variable presence.
- Missing environment-variable **names only**; values are never returned.
- Zero verified-live providers until explicit safe provider probes are implemented and pass.

The endpoint deliberately does not make billable API calls, provision resources, or reveal secret values.

## Rebuild phases

1. **Control-plane foundations:** authenticated tenant ownership, resource lifecycle state machine, idempotency, audit logs, provider error normalization and reconciliation.
2. **Provider adapters:** validate credentials with read-only probes; add contract tests and provider-specific plan/region mapping.
3. **Provisioning workflows:** create/list/operate/delete resources with compensation and reconciliation for partial failures.
4. **Billing:** idempotent usage events, signed payment webhooks, metering correctness and stop-on-low-balance verification.
5. **Remaining catalogue:** implement only where a real upstream provider/API and supported product mapping exist; otherwise mark unavailable rather than simulate.
6. **Release:** preview deployment, build/typecheck/test validation, then separately approved production rollout.

## Secret handling

Never commit provider keys, access tokens, connection strings, service-role keys, payment secrets, or decrypted Vercel environment values. Configure secrets in Vercel Project Settings or a secret manager. The readiness endpoint only checks whether expected variable names are populated.
