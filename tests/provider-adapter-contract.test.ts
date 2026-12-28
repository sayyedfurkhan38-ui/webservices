import test from 'node:test';
import assert from 'node:assert/strict';
import { getServiceReadiness, getCatalogReadinessSummary } from '../lib/service-readiness';

test('catalog count never implies verified live provisioning', () => {
  const summary = getCatalogReadinessSummary();
  assert.equal(summary.catalogEntries, 187);
  assert.equal(summary.verifiedLive, 0);
  assert.ok(summary.catalogOnly > 0);
});

test('database adapter claim is limited to PostgreSQL/vector', () => {
  assert.equal(getServiceReadiness('database', 'Crunch Postgres').readiness, 'provider-api-present');
  assert.equal(getServiceReadiness('database', 'Managed MySQL').readiness, 'catalog-only');
  assert.equal(getServiceReadiness('database', 'Managed Redis').readiness, 'catalog-only');
});

test('networking adapter claim is limited to CDN', () => {
  assert.equal(getServiceReadiness('networking', 'Crunch Global CDN').readiness, 'provider-api-present');
  assert.equal(getServiceReadiness('networking', 'Private Network').readiness, 'catalog-only');
  assert.equal(getServiceReadiness('networking', 'DDoS Protection').readiness, 'catalog-only');
});

test('AI provider claim is inference only, not GPU training', () => {
  assert.equal(getServiceReadiness('ai-ml', 'Llama 3.3 70B').readiness, 'provider-api-present');
  assert.equal(getServiceReadiness('ai-ml', 'GPU Training Cluster').readiness, 'catalog-only');
});
