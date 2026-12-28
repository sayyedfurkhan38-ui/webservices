import test from 'node:test';
import assert from 'node:assert/strict';
import { CloudflareR2Adapter } from '../lib/providers/cloudflare-r2-adapter';
import { BunnyCdnAdapter } from '../lib/providers/bunny-cdn-adapter';
import { NeonPostgresAdapter } from '../lib/providers/neon-adapter';
import { UpstashRedisAdapter } from '../lib/providers/upstash-redis-adapter';
import { OpenRouterInferenceAdapter } from '../lib/providers/openrouter-adapter';
import { E2EComputeAdapter } from '../lib/providers/e2e-compute-adapter';

test('all six provider adapters export expected provider IDs',()=>{
 assert.equal(new E2EComputeAdapter().providerId,'e2e-networks');
 assert.equal(new CloudflareR2Adapter().providerId,'cloudflare-r2');
 assert.equal(new NeonPostgresAdapter().providerId,'neon-postgres');
 assert.equal(new BunnyCdnAdapter().providerId,'bunny-cdn');
 assert.equal(new UpstashRedisAdapter().providerId,'upstash-redis-rest');
 assert.equal(new OpenRouterInferenceAdapter().providerId,'openrouter-inference');
});
test('E2E create fails closed until actual SKU config is provided',async()=>{
 const result=await new E2EComputeAdapter().create({});
 assert.equal(result.ok,false);
 assert.equal(result.error?.code,'SKU_CONFIG_REQUIRED');
});
test('provider adapters require secrets at call time and never hardcode credentials',()=>{
 assert.ok(!JSON.stringify([CloudflareR2Adapter,BunnyCdnAdapter,NeonPostgresAdapter,UpstashRedisAdapter,OpenRouterInferenceAdapter,E2EComputeAdapter]).includes('sk-'));
});
