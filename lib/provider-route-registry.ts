import type { ProviderOperation, ServiceReleaseState } from './provider-contract';

export interface ProviderRouteRegistration {
  family: string;
  catalogCategoryIds: string[];
  provider: string;
  route: string;
  operations: ProviderOperation[];
  releaseState: ServiceReleaseState;
  notes: string;
}

/**
 * Routing inventory for the shared control-plane contract.
 * "adapter-present-unverified" deliberately does not mean provider E2E passed.
 * The registry makes gaps explicit rather than returning fake Live states.
 */
export const PROVIDER_ROUTE_REGISTRY: ProviderRouteRegistration[] = [
  { family:'compute', catalogCategoryIds:['compute'], provider:'E2E Networks (current legacy route)', route:'/api/compute', operations:['create','list','get','start','stop','restart','delete'], releaseState:'adapter-present-unverified', notes:'Existing handler uses legacy /v1/instances; reconcile official MyAccount API auth, SKU/project/region and poll authoritative status.' },
  { family:'object-storage', catalogCategoryIds:['storage'], provider:'Cloudflare R2', route:'/api/storage', operations:['create','list','get','delete'], releaseState:'adapter-present-unverified', notes:'Bucket control-plane exists; object upload/download, lifecycle, provider usage and data-plane tests still required.' },
  { family:'managed-postgres', catalogCategoryIds:['database'], provider:'Neon', route:'/api/database', operations:['create','list','get','delete'], releaseState:'adapter-present-unverified', notes:'PostgreSQL adapter only; catalog MySQL, Redis, document DB and backup variants are not fulfilled by this route.' },
  { family:'cdn', catalogCategoryIds:['networking'], provider:'Bunny CDN', route:'/api/cdn', operations:['create','list','get','delete'], releaseState:'adapter-present-unverified', notes:'Pull-zone create/list/delete route; provider sync, cache purge, analytics and end-to-end origin checks needed.' },
  { family:'redis', catalogCategoryIds:['database'], provider:'Upstash (env/adapter to be confirmed)', route:'/api/redis', operations:['create','list','get','delete'], releaseState:'catalog-only', notes:'No matching API route was found at app/api/redis/route.ts on the current branch; do not mark Redis live.' },
  { family:'ai-inference', catalogCategoryIds:['ai-ml'], provider:'OpenRouter', route:'/api/ai', operations:['create'], releaseState:'adapter-present-unverified', notes:'Inference endpoint and provider usage-cost read exist; needs tenant/project scope, idempotent wallet ledger and provider E2E test.' },
];

export function providerRouteForCatalogCategory(categoryId: string): ProviderRouteRegistration[] {
  return PROVIDER_ROUTE_REGISTRY.filter(item => item.catalogCategoryIds.includes(categoryId));
}
export function routeReleaseState(route: string): ServiceReleaseState {
  return PROVIDER_ROUTE_REGISTRY.find(item => item.route === route)?.releaseState ?? 'catalog-only';
}
