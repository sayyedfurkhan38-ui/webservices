# Cloudflare R2 object operations

The `/api/storage/objects` route uses the Cloudflare R2 S3-compatible API for new tenant-managed buckets. It requires an authenticated `storage:write` scope, a durable tenant-owned bucket record, and a provider bucket name bound to that same tenant. It does not retrofit existing bucket records. Sandbox buckets still store objects only in memory.

Provider operations need server-side R2 S3 credentials with Object Read & Write access to the intended Vercel Preview account or test bucket set, the account ID, and `CWS_R2_OBJECTS_ENABLED=true`. A Cloudflare REST API token alone is not an S3 credential. Leave the flag off until a disposable environment is ready; enabling it can incur provider charges. The app does not calculate R2 storage charges or debit wallets for these calls.

- `GET`: list up to 50 objects with an opaque cursor, or download one object by key.
- `POST`: create an object by multipart upload, only if the key does not already exist in R2.
- `PUT`: replace a provider object only if its ETag still matches. Send `bucket_id`, `key`, `file`, and the current quoted `etag` in the multipart form.
- `DELETE`: request idempotent deletion for a key. Provider acknowledgment does not prove the key previously existed.

Value limits are 4 MiB per console upload or download and 128 characters for application-managed object keys. New provider buckets require durable ownership persistence; an unconfirmed commit can require reconciliation. Old buckets stay untouched.

Run `node --test tests/r2-object-policy.test.mjs` on Node 22.18+ to check local namespace and request policy. Before enabling R2 on an environment, validate a two-tenant matrix against disposable buckets: cross-tenant bucket rejection, list pagination, upload/download byte equality, duplicate-create conflict, stale-ETag conflict, deletion, and storage-provider failure responses. The checked-in tests do not make provider calls.
