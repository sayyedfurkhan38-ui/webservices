import { SERVICE_CATEGORIES, serviceSlug } from './services';
import { getServiceReadiness } from './service-readiness';
import { PROVIDER_ROUTE_REGISTRY } from './provider-route-registry';

export type ActivationGate = 'catalog-only' | 'adapter-present-unverified' | 'live-verified';

export interface CatalogActivationAudit {
  serviceId: string;
  categoryId: string;
  categoryName: string;
  serviceName: string;
  advertisedPrice: string;
  provider: string | null;
  route: string | null;
  gate: ActivationGate;
  exactProviderSkuConfirmed: boolean;
  requiredOperations: string[];
  coveredOperations: string[];
  missingOperations: string[];
  evidence: {
    createConfirmed: boolean;
    authoritativeStatusConfirmed: boolean;
    dataPlaneConfirmed: boolean;
    lifecycleConfirmed: boolean;
    billingReconciled: boolean;
    tenantIsolationConfirmed: boolean;
    cleanupConfirmed: boolean;
    liveE2eRunId: string | null;
  };
  activationBlockers: string[];
}

const REQUIRED_OPERATIONS = ['create', 'list', 'get', 'refresh', 'start', 'stop', 'restart', 'delete'];

export function buildServiceActivationAudit(): CatalogActivationAudit[] {
  return SERVICE_CATEGORIES.flatMap(category => category.items.map(item => {
    const readiness = getServiceReadiness(category.id, item.name);
    const route = readiness.apiRoute;
    const registry = route ? PROVIDER_ROUTE_REGISTRY.find(entry => entry.route === route) : undefined;
    const covered = registry?.operations ?? [];
    const missing = REQUIRED_OPERATIONS.filter(operation => !covered.includes(operation as typeof covered[number]));
    const gate: ActivationGate = readiness.readiness === 'provider-api-present'
      ? 'adapter-present-unverified'
      : 'catalog-only';
    const blockers = [
      'Exact provider SKU and supported region are not proven from this catalog entry.',
      'No live provider end-to-end evidence is attached to this service.',
      ...(!route ? ['No provider-backed API route is mapped.'] : []),
      ...(missing.length ? ['Missing provider lifecycle operations: ' + missing.join(', ')] : []),
      'Provider status, data-plane behavior, tenant isolation, usage billing and cleanup must pass live tests.',
    ];
    return {
      serviceId: category.id + ':' + serviceSlug(item.name),
      categoryId: category.id,
      categoryName: category.name,
      serviceName: item.name,
      advertisedPrice: item.price,
      provider: readiness.provider,
      route,
      gate,
      exactProviderSkuConfirmed: false,
      requiredOperations: REQUIRED_OPERATIONS,
      coveredOperations: covered,
      missingOperations: missing,
      evidence: {
        createConfirmed: false,
        authoritativeStatusConfirmed: false,
        dataPlaneConfirmed: false,
        lifecycleConfirmed: false,
        billingReconciled: false,
        tenantIsolationConfirmed: false,
        cleanupConfirmed: false,
        liveE2eRunId: null,
      },
      activationBlockers: blockers,
    };
  }));
}

export function summarizeServiceActivationAudit(rows = buildServiceActivationAudit()) {
  return {
    catalogCount: rows.length,
    catalogOnly: rows.filter(row => row.gate === 'catalog-only').length,
    adapterPresentUnverified: rows.filter(row => row.gate === 'adapter-present-unverified').length,
    liveVerified: rows.filter(row => row.gate === 'live-verified').length,
    exactSkuConfirmed: rows.filter(row => row.exactProviderSkuConfirmed).length,
    allLifecycleOperationsCovered: rows.filter(row => row.missingOperations.length === 0).length,
    endToEndEvidenceComplete: rows.filter(row => Object.values(row.evidence).every(value => value === true)).length,
    note: 'This is a code/catalog audit. Live status is never inferred from a display catalog or adapter file presence.',
  };
}
