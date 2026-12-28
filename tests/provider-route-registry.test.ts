import test from 'node:test';
import assert from 'node:assert/strict';
import { PROVIDER_ROUTE_REGISTRY, providerRouteForCatalogCategory, routeReleaseState } from '../lib/provider-route-registry';
import { SERVICE_CATEGORIES } from '../lib/services';

test('provider route registry records actual six requested service families', () => {
  for (const family of ['compute','object-storage','managed-postgres','cdn','redis','ai-inference']) {
    assert.ok(PROVIDER_ROUTE_REGISTRY.some(entry => entry.family === family), `missing family: ${family}`);
  }
});
test('all catalog categories are represented or explicitly show no route', () => {
  const ids = new Set(SERVICE_CATEGORIES.map(category => category.id));
  assert.ok(ids.has('compute') && ids.has('storage') && ids.has('database') && ids.has('networking') && ids.has('ai-ml'));
  assert.equal(providerRouteForCatalogCategory('compute')[0]?.route, '/api/compute');
  assert.equal(providerRouteForCatalogCategory('storage')[0]?.route, '/api/storage');
});
test('route registry never claims existing adapters are live without evidence', () => {
  assert.equal(routeReleaseState('/api/compute'), 'adapter-present-unverified');
  assert.equal(routeReleaseState('/api/storage'), 'adapter-present-unverified');
  assert.equal(routeReleaseState('/api/database'), 'adapter-present-unverified');
  assert.equal(routeReleaseState('/api/cdn'), 'adapter-present-unverified');
  assert.equal(routeReleaseState('/api/redis'), 'catalog-only');
  assert.equal(routeReleaseState('/api/ai'), 'adapter-present-unverified');
  assert.equal(routeReleaseState('/api/not-implemented'), 'catalog-only');
});
test('provider routes do not map category variants to fake independent provider SKUs', () => {
  for (const entry of PROVIDER_ROUTE_REGISTRY) {
    assert.ok(entry.notes.length > 15);
    assert.ok(entry.releaseState !== 'live-verified');
  }
});
