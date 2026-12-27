import { describe, expect, it } from 'vitest';
import { getServiceReadiness, getCatalogReadinessSummary } from '../lib/service-readiness';

describe('provider readiness claims', () => {
  it('never equates catalog count with verified live provisioning', () => {
    const summary = getCatalogReadinessSummary();
    expect(summary.catalogEntries).toBe(187);
    expect(summary.verifiedLive).toBe(0);
    expect(summary.catalogOnly).toBeGreaterThan(0);
  });

  it('limits database adapter claim to PostgreSQL/vector and not generic DB offerings', () => {
    expect(getServiceReadiness('database', 'Crunch Postgres').readiness).toBe('provider-api-present');
    expect(getServiceReadiness('database', 'Managed MySQL').readiness).toBe('catalog-only');
    expect(getServiceReadiness('database', 'Managed Redis').readiness).toBe('catalog-only');
  });

  it('limits networking adapter claim to CDN rather than private networking/security', () => {
    expect(getServiceReadiness('networking', 'Crunch Global CDN').readiness).toBe('provider-api-present');
    expect(getServiceReadiness('networking', 'Private Network').readiness).toBe('catalog-only');
    expect(getServiceReadiness('networking', 'DDoS Protection').readiness).toBe('catalog-only');
  });

  it('limits AI provider claim to inference, not GPU training', () => {
    expect(getServiceReadiness('ai-ml', 'Llama 3.3 70B').readiness).toBe('provider-api-present');
    expect(getServiceReadiness('ai-ml', 'GPU Training Cluster').readiness).toBe('catalog-only');
  });
});
