/**
 * Truthful backend readiness map for the advertised CrunchWebServices catalog.
 * Catalog entries are not automatically provisionable. Only the service families
 * listed here have provider API routes in this codebase; variants inherit the
 * family capability but are NOT separate provider SKUs or guarantees.
 */
import { SERVICE_CATEGORIES, serviceSlug } from './services';

export type BackendReadiness = 'provider-api-present' | 'catalog-only';

export interface ServiceReadiness {
  categoryId: string;
  serviceName: string;
  slug: string;
  readiness: BackendReadiness;
  provider: string | null;
  apiRoute: string | null;
  caveat: string;
}

const PROVIDER_ROUTES: Record<string, { provider: string; route: string; caveat: string }> = {
  compute: {
    provider: 'E2E Networks',
    route: '/api/compute',
    caveat: 'Provider API route exists; live credentials, SKU mapping, create/status/start-stop/delete and billing require E2E verification.',
  },
  storage: {
    provider: 'Cloudflare R2',
    route: '/api/storage',
    caveat: 'Bucket create/delete route exists; object upload/download, policy and usage metering need E2E verification.',
  },
  database: {
    provider: 'Neon PostgreSQL',
    route: '/api/database',
    caveat: 'Neon PostgreSQL route exists only; MySQL, Redis and document database catalog entries are not covered by this adapter.',
  },
  networking: {
    provider: 'Bunny CDN',
    route: '/api/cdn',
    caveat: 'Bunny pull-zone create/delete route exists; DNS, private networking, DDoS and TLS catalog items are not covered.',
  },
  'ai-ml': {
    provider: 'OpenRouter',
    route: '/api/ai',
    caveat: 'Inference route exists for supported models; GPU training, fine-tuning and managed endpoints are not provisioned by this route.',
  },
};

export function getServiceReadiness(categoryId: string, serviceName: string): ServiceReadiness {
  const slug = serviceSlug(serviceName);
  const capability = PROVIDER_ROUTES[categoryId];
  // Narrow the generic category mapping: don't claim unsupported products inside
  // a category are backed just because a family route exists.
  const supported =
    (categoryId === 'compute' && /Crunch .*VM|NVIDIA .*|Bare Metal Dedicated/i.test(serviceName)) ||
    (categoryId === 'storage' && /Crunch Object Storage|Archive Tier|Volume Blocks|Shared File Storage|Egress Traffic/i.test(serviceName)) ||
    (categoryId === 'database' && /Crunch Postgres|Vector Search|DB Backups PITR/i.test(serviceName)) ||
    (categoryId === 'networking' && /Crunch Global CDN/i.test(serviceName)) ||
    (categoryId === 'ai-ml' && /Llama 3\.3 70B|DeepSeek V3|Qwen 2\.5 72B|Mistral Small|Embeddings API/i.test(serviceName));

  return {
    categoryId,
    serviceName,
    slug,
    readiness: capability && supported ? 'provider-api-present' : 'catalog-only',
    provider: capability && supported ? capability.provider : null,
    apiRoute: capability && supported ? capability.route : null,
    caveat: capability && supported
      ? capability.caveat
      : 'Catalog listing only: no verified dedicated provider adapter/provisioning lifecycle for this exact service.',
  };
}

export function getCatalogReadinessSummary() {
  const all = SERVICE_CATEGORIES.flatMap(category =>
    category.items.map(item => getServiceReadiness(category.id, item.name)),
  );
  return {
    catalogEntries: all.length,
    providerApiPresent: all.filter(item => item.readiness === 'provider-api-present').length,
    catalogOnly: all.filter(item => item.readiness === 'catalog-only').length,
    verifiedLive: 0,
    note: 'Provider API route presence is not live provisioning proof. verifiedLive is zero until real create, read/status, operation and cleanup tests pass.',
  };
}
