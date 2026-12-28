import test from 'node:test';
import assert from 'node:assert/strict';
import { SERVICE_CATEGORIES } from '../lib/services';
import { assertProvisionable, assertTenantContext, isLiveVerified, type ServiceActivationEvidence, type TenantContext } from '../lib/provider-contract';

const evidence = (overrides: Partial<ServiceActivationEvidence> = {}): ServiceActivationEvidence => ({
  catalogServiceId: 'compute.vm',
  releaseState: 'live-verified',
  provider: 'provider-test',
  providerSku: 'sku-test',
  supportedRegions: ['test-region'],
  verifiedAt: '2026-12-28T00:00:00.000Z',
  testRunId: 'run-test-1',
  evidence: { create:true, readStatus:true, dataPlane:true, lifecycle:true, billingReconciled:true, cleanup:true, tenantIsolation:true, failureRecovery:true },
  ...overrides,
});
const tenant: TenantContext = { userId:'u1', organizationId:'org1', projectId:'p1', roles:['owner'], requestId:'req1' };

test('catalog contains 187 entries and each entry has stable family/name identity', () => {
  const entries = SERVICE_CATEGORIES.flatMap(c => c.items.map(i => ({ category:c.id, name:i.name })));
  assert.equal(entries.length, 187);
  assert.ok(entries.every(e => e.category && e.name.trim().length > 0));
});

test('live status requires all lifecycle, data plane, billing, cleanup and isolation evidence', () => {
  assert.equal(isLiveVerified(evidence()), true);
  assert.equal(isLiveVerified(evidence({ evidence: { create:true, readStatus:true, dataPlane:true, lifecycle:true, billingReconciled:false, cleanup:true, tenantIsolation:true, failureRecovery:true } })), false);
  assert.equal(isLiveVerified(evidence({ verifiedAt:undefined })), false);
});

test('catalog-only services cannot provision', () => {
  assert.throws(() => assertProvisionable(evidence({ releaseState:'catalog-only' })), /catalog-only/);
  assert.throws(() => assertProvisionable(evidence({ providerSku:'' })), /Provider, exact SKU/);
});

test('tenant context requires authenticated scope and project', () => {
  assert.doesNotThrow(() => assertTenantContext(tenant));
  assert.throws(() => assertTenantContext({ ...tenant, organizationId:'' }), /required/);
  assert.throws(() => assertTenantContext({ ...tenant, userId:'' }), /required/);
});
