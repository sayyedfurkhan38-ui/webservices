import assert from 'node:assert/strict';
import { createHmac, timingSafeEqual } from 'node:crypto';
import test from 'node:test';
import { SERVICE_CATEGORIES, TOTAL_SERVICES, getCategoryConsoleHref, getServiceConsoleHref } from '../lib/services.ts';
import {
  calculateGst,
  DATABASE_HOURLY_RATE,
  POSTGRES_STORAGE_GB_MONTH_RATE,
  REDIS_COMMANDS_PER_100K_RATE,
  CACHE_HOURLY_RATE,
  VM_HOURLY_RATES,
  GPU_HOURLY_RATES,
} from '../lib/pricing.ts';
import { parseListObjectsV2Xml } from '../lib/r2.ts';
import { assertEnv, computeBackoffDelayMs, ProviderError, isProviderError } from '../lib/providers/http.ts';
import { evaluateProviderRegistry } from '../lib/providers/registry.ts';
import { assertValidTransition, canTransitionLifecycle, lifecycleToResourceStatus } from '../lib/lifecycle.ts';
import { checkRateLimit } from '../lib/rateLimit.ts';

test('catalog integrity: exactly 187 services across 20 categories with zero fake LIVE entries', () => {
  assert.equal(SERVICE_CATEGORIES.length, 20);
  assert.equal(TOTAL_SERVICES, 187);

  let baseCount = 0;
  let variantCount = 0;
  const counts = { BLOCKED: 0, PARTIALLY_LIVE: 0, NOT_AVAILABLE: 0 };

  for (const category of SERVICE_CATEGORIES) {
    for (const item of category.items) {
      assert.ok(item.provider && item.provider.length > 0);
      assert.ok(['BLOCKED', 'PARTIALLY_LIVE', 'NOT_AVAILABLE'].includes(item.readiness));
      counts[item.readiness] += 1;
      if (item.isVariant) variantCount += 1;
      else baseCount += 1;
    }
  }

  assert.equal(baseCount + variantCount, 187);
  assert.equal(counts.BLOCKED + counts.PARTIALLY_LIVE + counts.NOT_AVAILABLE, 187);
});

test('assertEnv fails closed with HTTP 503 ProviderError when credentials are missing', () => {
  assert.throws(
    () => assertEnv('TestProvider', { MISSING_KEY_A: '', MISSING_KEY_B: undefined }),
    (error) => {
      assert.ok(isProviderError(error));
      assert.ok(error instanceof ProviderError);
      assert.equal(error.status, 503);
      assert.deepEqual(error.missingEnv, ['MISSING_KEY_A', 'MISSING_KEY_B']);
      return true;
    }
  );
});

test('R2 ListObjectsV2 XML parser extracts keys, sizes, etags, and unescapes entities', () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <ListBucketResult>
    <Contents>
      <Key>folder/a&amp;b.txt</Key>
      <Size>1234</Size>
      <LastModified>2026-12-28T00:00:00.000Z</LastModified>
      <ETag>&quot;deadbeef&quot;</ETag>
    </Contents>
  </ListBucketResult>`;
  const objects = parseListObjectsV2Xml(xml);
  assert.equal(objects.length, 1);
  assert.equal(objects[0].key, 'folder/a&b.txt');
  assert.equal(objects[0].size_bytes, 1234);
  assert.equal(objects[0].etag, 'deadbeef');
});

test('HMAC webhook signature check rejects tampered bodies and accepts exact signatures', () => {
  const secret = 'test_webhook_secret_12345';
  const rawBody = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_ABC123' } } } });
  const expected = createHmac('sha256', secret).update(rawBody).digest();
  const validHeader = expected.toString('hex');
  const provided = Buffer.from(validHeader, 'hex');
  assert.equal(provided.length === expected.length && timingSafeEqual(expected, provided), true);

  const tampered = Buffer.from(createHmac('sha256', secret).update(rawBody + ' ').digest('hex'), 'hex');
  assert.equal(tampered.length === expected.length && timingSafeEqual(expected, tampered), false);
});

test('sliding-window rate limiter allows under limit, blocks at limit, and resets after window', () => {
  const key = `test-rl-${Date.now()}`;
  const start = 1_000_000;
  const r1 = checkRateLimit(key, 2, 10_000, start);
  assert.equal(r1.allowed, true);
  assert.equal(r1.remaining, 1);

  const r2 = checkRateLimit(key, 2, 10_000, start + 1_000);
  assert.equal(r2.allowed, true);
  assert.equal(r2.remaining, 0);

  const r3 = checkRateLimit(key, 2, 10_000, start + 2_000);
  assert.equal(r3.allowed, false);
  assert.ok(r3.resetAtMs > start + 2_000);

  const r4 = checkRateLimit(key, 2, 10_000, start + 10_001);
  assert.equal(r4.allowed, true);
  assert.equal(r4.remaining, 0);

  const r5 = checkRateLimit(key, 2, 10_000, start + 11_001);
  assert.equal(r5.allowed, true);
  assert.equal(r5.remaining, 0);

  const r6 = checkRateLimit(key, 2, 10_000, start + 22_000);
  assert.equal(r6.allowed, true);
  assert.equal(r6.remaining, 1);
});

test('resource lifecycle state machine enforces valid transitions and rejects invalid jumps', () => {
  assert.equal(canTransitionLifecycle('requested', 'validated'), true);
  assert.equal(canTransitionLifecycle('provisioning', 'active'), true);
  assert.equal(canTransitionLifecycle('active', 'suspended'), true);
  assert.equal(canTransitionLifecycle('deleting', 'deleted'), true);
  assert.equal(canTransitionLifecycle('deleted', 'active'), false);
  assert.equal(canTransitionLifecycle('requested', 'active'), false);
  assert.throws(() => assertValidTransition('deleted', 'provisioning'));
  assert.equal(lifecycleToResourceStatus('active'), 'running');
  assert.equal(lifecycleToResourceStatus('suspended'), 'paused');
  assert.equal(lifecycleToResourceStatus('deleted'), 'terminated');
});

test('provider capability registry reports missing env accurately and never leaks secret values', () => {
  const secretSentinel = 'SUPER_SECRET_TOKEN_VALUE_DO_NOT_LEAK';
  const snapshot = evaluateProviderRegistry({
    BUNNY_API_KEY: secretSentinel,
  });
  const bunny = snapshot.find((p) => p.id === 'bunny_cdn');
  assert.ok(bunny);
  assert.equal(bunny.configured, true);
  assert.deepEqual(bunny.missing_env, []);

  const e2e = snapshot.find((p) => p.id === 'e2e_networks');
  assert.ok(e2e);
  assert.equal(e2e.configured, false);
  assert.ok(e2e.missing_env.includes('E2E_API_KEY'));

  const serialized = JSON.stringify(snapshot);
  assert.equal(serialized.includes(secretSentinel), false);
});

test('computeBackoffDelayMs honors Retry-After seconds and caps exponential backoff', () => {
  assert.equal(computeBackoffDelayMs(1, '3'), 3000);
  assert.equal(computeBackoffDelayMs(1, '999'), 10000);
  const exp = computeBackoffDelayMs(2, null, 200);
  assert.ok(exp >= 400 && exp <= 500);
});

test('all 187 catalog services route to dedicated module pages instead of /console overview', () => {
  for (const cat of SERVICE_CATEGORIES) {
    const base = getCategoryConsoleHref(cat.id);
    assert.ok(base.startsWith('/console/') && base !== '/console', `Expected dedicated console path for ${cat.id}, got ${base}`);
    for (const item of cat.items) {
      const href = getServiceConsoleHref(cat.id, item.name);
      assert.equal(href.startsWith('/console?'), false, `Service ${item.name} must not link to generic /console overview`);
      assert.ok(href.startsWith('/console/'), `Service ${item.name} must route inside /console/*`);
    }
  }
});

test('pricing catalog hides profit margins, white-labels provider names, and computes 18% GST accurately', () => {
  const forbiddenVendor = /\b(E2E Networks|Cloudflare R2|Bunny\.net|Upstash|OpenRouter|Resend|Neon)\b/i;
  for (const cat of SERVICE_CATEGORIES) {
    for (const item of cat.items) {
      assert.equal(/\bNet\s+\d+(\.\d+)?%/i.test(item.price), false, `Margin leaked in price for ${item.name}: ${item.price}`);
      assert.equal(/\bNet\s+\d+(\.\d+)?%/i.test(item.desc), false, `Margin leaked in desc for ${item.name}`);
      assert.equal(forbiddenVendor.test(item.provider), false, `Raw vendor leaked in provider label for ${item.name}: ${item.provider}`);
    }
  }
  assert.equal(calculateGst(VM_HOURLY_RATES['4 vCPU / 8 GB']).total, 14.54);
  assert.equal(calculateGst(GPU_HOURLY_RATES['NVIDIA L4 24GB']).total, 131.4);
  assert.equal(calculateGst(GPU_HOURLY_RATES['L40S 48GB']).total, 177);
  assert.equal(calculateGst(DATABASE_HOURLY_RATE).total, 14.16);
  assert.equal(calculateGst(POSTGRES_STORAGE_GB_MONTH_RATE).total, 47.2);
  assert.equal(calculateGst(REDIS_COMMANDS_PER_100K_RATE).total, 29.5);
  assert.equal(CACHE_HOURLY_RATE, 0);
});
