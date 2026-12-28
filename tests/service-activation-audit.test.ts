import test from 'node:test';
import assert from 'node:assert/strict';
import { buildServiceActivationAudit, summarizeServiceActivationAudit } from '../lib/service-activation-audit';

test('activation audit covers every catalog item and never invents live proof', () => {
  const rows = buildServiceActivationAudit();
  const summary = summarizeServiceActivationAudit(rows);
  assert.equal(rows.length, summary.catalogCount);
  assert.ok(rows.length >= 187, 'expected at least 187 advertised catalog services');
  assert.equal(summary.liveVerified, 0);
  assert.equal(summary.exactSkuConfirmed, 0);
  for (const row of rows) {
    assert.equal(row.evidence.createConfirmed, false);
    assert.equal(row.evidence.authoritativeStatusConfirmed, false);
    assert.equal(row.evidence.dataPlaneConfirmed, false);
    assert.equal(row.evidence.billingReconciled, false);
    assert.equal(row.evidence.tenantIsolationConfirmed, false);
    assert.equal(row.evidence.cleanupConfirmed, false);
    assert.ok(row.activationBlockers.length > 0);
  }
});

test('catalog-only entries cannot appear as provider route backed', () => {
  for (const row of buildServiceActivationAudit()) {
    if (row.gate === 'catalog-only') {
      assert.equal(row.provider, null);
      assert.equal(row.route, null);
    }
  }
});
