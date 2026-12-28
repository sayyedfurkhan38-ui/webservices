# Provider adapter implementation batch 1

Added server-side provider adapter modules:
- E2E MyAccount node list/get/action/delete wrapper; create fails closed until exact provider SKU, image, SSH key and create payload validated.
- Cloudflare R2 bucket list/get/create/delete.
- Neon PostgreSQL project list/get/create/delete.
- Bunny Pull Zone list/get/create/delete.
- Upstash Redis REST data-plane ping/get/set/delete (not managed Redis provisioning).
- OpenRouter inference with provider-reported token and USD usage.

Added adapter import/provider-ID and fail-closed tests.

Important: These are reusable adapter modules, not yet wired into the existing API route handlers. Existing routes still contain legacy direct calls. Provider lifecycle readback, per-tenant project/org isolation, secrets vault, atomic wallet ledger and E2E provider tests remain to be implemented. No provider resources were created and no production deployment was changed.
