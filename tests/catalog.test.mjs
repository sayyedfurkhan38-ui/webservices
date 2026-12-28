import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { getCatalogInventory, getServiceCapability, SERVICE_CATEGORIES } from '../lib/services.ts';

const rows = getCatalogInventory();

test('catalog counts do not imply live availability', () => {
  assert.equal(SERVICE_CATEGORIES.length, 20);
  assert.equal(rows.length, 187);
  assert.equal(rows.filter((row) => row.generatedVariant).length, 87);
  assert.equal(new Set(rows.map((row) => `${row.categoryId}/${row.slug}`)).size, 187);
  assert.ok(rows.every((row) => row.verification === 'not_live_verified'));
  assert.equal(rows.filter((row) => row.coverage === 'module_available').length, 9);
  assert.equal(rows.filter((row) => row.coverage === 'partial').length, 20);
});

test('generated and unsupported entries do not resolve to unrelated handlers', () => {
  assert.ok(rows.filter((row) => row.generatedVariant).every((row) => row.coverage === 'catalog_only' && !row.moduleHref && row.apiRoutes.length === 0));
  for (const [category, name] of [['database', 'Crunch MySQL'], ['load-balancing', 'L4 Load Balancer'], ['ai-ml', 'Fine-Tuning Jobs']]) {
    assert.equal(getServiceCapability(category, { name }).coverage, 'catalog_only');
  }
});

test('mapped modules and APIs are present in the source tree', () => {
  for (const row of rows.filter((item) => item.coverage !== 'catalog_only')) {
    assert.ok(row.moduleHref && row.apiRoutes.length > 0);
    assert.ok(existsSync(new URL(`../app${row.moduleHref}/page.tsx`, import.meta.url)), row.moduleHref);
    for (const api of row.apiRoutes) assert.ok(existsSync(new URL(`../app${api}/route.ts`, import.meta.url)), api);
  }
});
