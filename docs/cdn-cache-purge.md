# Bunny CDN cache purging

Use **Purge cache** in the CDN console for a full purge of an existing provider-backed pull zone. The API also accepts a single exact cache tag. Both operations use Bunny's [Pull Zone Purge Cache API](https://bunny.net/docs/api-reference/core/pull-zone/purge-cache). This does not configure DNS, TLS, or cache-tag emission at the origin.

`POST /api/cdn/{id}/purge` requires an authenticated `cdn:write` caller and the application's durable pull-zone record ID, not a user-supplied Bunny zone ID. Sandbox, other-tenant, and unconfirmed records cannot trigger it. Set the server-side `BUNNY_PURGE_API_KEY` with permission to purge the corresponding Bunny pull zone, or use the existing `BUNNY_API_KEY` if already appropriately scoped. Do not put this key in a client environment variable.

Send JSON `{ "mode": "all" }` or `{ "mode": "tag", "tag": "build:v2" }`. Only Bunny HTTP 204 is accepted as acknowledgment. A timeout does not establish whether the purge happened. Full purges can increase traffic to your origin; the application does not make wallet or billing changes here.

Run `node --test tests/cdn-purge.test.mjs` with Node 22.18+ for mocked request and validation checks. Before using it on a real zone, verify cache behavior on a disposable pull zone, including tagging at the origin, an ownership denial, and provider rate limiting. This change does not run a real purge.
