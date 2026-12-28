# Provider Adapter Test & Fix Audit

Date: 2026-12-27
Branch: aws-compatible-cloud-platform

## Scope
Static review of the provider-backed routes; this is not a live provider E2E result. No provider resources were created and no secrets were read.

## Confirmed code-level defects / risks

### Compute / E2E Networks (`app/api/compute/route.ts`)
- Create sends `plan`, `region`, `image`, and `resource_type` as an assumed request contract; the code has no contract fixture or provider response schema validation beyond ID extraction.
- Create persists `status: paused` after provider accepts creation, and does not read provider state back. UI must not treat this as verified running.
- PATCH start/stop must be checked against actual provider API action/response and then read status back; current route updates local state after action without authoritative provider state confirmation.
- Prices/plans are locally hard-coded. Never imply provider rates match customer rate until validated and margin/usage accounting reconciled.

### Neon (`app/api/database/route.ts`)
- The generated `connectionUri` embeds the newly created role password and is returned in JSON. It must be treated as a secret: expose only to the owner, avoid logs, and preferably return once with clear handling; never store plaintext in general resource rows.
- `engine` only accepts PostgreSQL/vector, despite broader database catalog claims.
- Provider project/role creation can succeed before later steps fail; partial-failure cleanup/reconciliation path is needed.
- First-hour usage is recorded after provisioning; if charge fails, resource can remain provisioned without confirmed billing.

### Upstash Redis (`app/api/cache/route.ts`)
- Create returns a credential-bearing Redis URI in JSON; secure one-time secret handling needed.
- No data-plane smoke test (PING/SET/GET) confirms connection details after provisioning.
- First-hour usage charge occurs after resource creation; failure handling/reconciliation needed.
- Delete uses external ID or name fallback; verify API contract and don't silently delete wrong database.

### Cloudflare R2 (`app/api/storage/route.ts`, `lib/r2.ts`)
- Route provisions/deletes bucket only. No object PUT/GET/DELETE, ownership/policy, or usage metering E2E.
- S3-compatible signature helper has only empty-payload bucket operations; don't claim object data plane works based on it.
- Token path and S3 key path are alternative credential modes; test both separately and ensure exact provider API response contract.

### Bunny CDN (`app/api/cdn/route.ts`)
- Pull-zone create/delete only. No DNS/custom hostname/TLS, origin fetch/cache-hit, bandwidth metering or purge tests.
- Origin normalization strips path/query and forces HTTPS; validate whether origin path is intended and document behavior.
- Create must be followed by provider GET/readback before marking operational.

### OpenRouter (`app/api/ai/route.ts`)
- Chat inference is the only backed capability; not GPU hosting, training, fine-tuning, or managed AI endpoint provisioning.
- Usage cost is validated and recorded, but wallet debit/ledger atomicity and provider cost reconciliation depend on `recordUsageResilient` implementation and require tests.
- Add non-secret request IDs and safe provider error diagnostics for support.

## Safe test matrix

1. Static typecheck/build and route-level contract tests with mocked provider fetch: success, 4xx, 5xx, timeout, malformed JSON, missing provider ID, DB persistence failure.
2. Credential presence-only check in CI/Vercel runtime; never print secret values.
3. Live non-resource calls: provider account/credential validation where API supports it.
4. Paid resource create/readback/data-plane/delete tests only with explicit cost approval and dedicated test credentials/account.
5. Verify two different authenticated users cannot list/get/update/delete each other's resource records; include Clerk JWT subject vs Supabase policy subject checks.
6. Test wallet insufficient funds, provider failure no-charge, successful provisioning and charge, charge failure reconciliation, duplicate retries/idempotency, deletion and metering stop.

## Status
- Static adapter review: completed for compute, R2, Neon, Bunny, Upstash, OpenRouter.
- Live provider tests: not run in this audit; require provider credentials and safe test configuration.
- 187 catalog entries: not equivalent to 187 live provider adapters.
