// AWS-like catalog provider activation map — generated catalog entries intentionally stay product names,
// but activation is gated by real provider capabilities. Never use this map to fake "live" status.
export type ProviderFamily =
  | 'e2e-compute' | 'cloudflare-r2' | 'neon-postgres' | 'upstash-redis'
  | 'bunny-cdn' | 'openrouter-inference' | 'platform-native'
  | 'provider-required';

export type ActivationState = 'adapter-present-unverified' | 'platform-build-required' | 'provider-required';

export interface ServiceActivationRule {
  category: string;
  provider: ProviderFamily;
  state: ActivationState;
  note: string;
}

export const SERVICE_ACTIVATION_RULES: Record<string, ServiceActivationRule> = {
  compute: { category: 'compute', provider: 'e2e-compute', state: 'adapter-present-unverified', note: 'Only provider-confirmed exact VM/GPU SKU and region; no generated variant guarantees availability.' },
  storage: { category: 'storage', provider: 'cloudflare-r2', state: 'adapter-present-unverified', note: 'R2 bucket lifecycle exists; object data plane, tier mapping and usage metering must pass.' },
  database: { category: 'database', provider: 'neon-postgres', state: 'adapter-present-unverified', note: 'Neon PostgreSQL only; MySQL, Redis, document DB, Kafka and ClickHouse are separate products.' },
  networking: { category: 'networking', provider: 'bunny-cdn', state: 'adapter-present-unverified', note: 'CDN adapter only; private networking, DNS, DDoS and TLS require distinct provider/platform APIs.' },
  security: { category: 'security', provider: 'platform-native', state: 'platform-build-required', note: 'IAM, MFA, KMS, secrets and WAF require enforced policies and audited implementations.' },
  'serverless-functions': { category: 'serverless-functions', provider: 'provider-required', state: 'provider-required', note: 'Function and container runtime provisioning, deployment, scaling, logs and metering needed.' },
  monitoring: { category: 'monitoring', provider: 'platform-native', state: 'platform-build-required', note: 'Telemetry ingestion, retention, search, alert delivery and uptime tests needed.' },
  'load-balancing': { category: 'load-balancing', provider: 'provider-required', state: 'provider-required', note: 'Real L4/L7/global routing, health checks and traffic metering required.' },
  devops: { category: 'devops', provider: 'provider-required', state: 'provider-required', note: 'CI runners, registry, Kubernetes and node pools require working control-plane APIs.' },
  'ai-ml': { category: 'ai-ml', provider: 'openrouter-inference', state: 'adapter-present-unverified', note: 'OpenRouter supports inference only; training, fine-tuning and hosted endpoints need separate GPU/provider APIs.' },
  analytics: { category: 'analytics', provider: 'provider-required', state: 'provider-required', note: 'OLAP, event ingestion, SQL analytics and report jobs need real data-plane services.' },
  messaging: { category: 'messaging', provider: 'provider-required', state: 'provider-required', note: 'Kafka, queue, email and webhook delivery require provider-backed operations and delivery metrics.' },
  'api-management': { category: 'api-management', provider: 'platform-native', state: 'platform-build-required', note: 'Gateway policies, routing, auth, rate limits and analytics must be enforced and tested.' },
  billing: { category: 'billing', provider: 'platform-native', state: 'platform-build-required', note: 'Atomic ledger, idempotent payment/webhook handling, provider usage reconciliation and invoices required.' },
  'user-management': { category: 'user-management', provider: 'platform-native', state: 'platform-build-required', note: 'Tenant membership, roles, SSO and cross-tenant authorization tests required.' },
  'disaster-recovery': { category: 'disaster-recovery', provider: 'provider-required', state: 'provider-required', note: 'Actual snapshots, backup retention, cross-region copy and restore drills required.' },
  support: { category: 'support', provider: 'platform-native', state: 'platform-build-required', note: 'Ticket workflow, docs and incident/status operations need functioning backend and on-call process.' },
  'developer-experience': { category: 'developer-experience', provider: 'platform-native', state: 'platform-build-required', note: 'SDK/CLI must call authenticated, documented and tested public APIs.' },
  governance: { category: 'governance', provider: 'platform-native', state: 'platform-build-required', note: 'Auditable policy enforcement, evidence and access-review workflows required.' },
  marketplace: { category: 'marketplace', provider: 'provider-required', state: 'provider-required', note: 'Templates must deploy complete tested stacks, not just display catalog entries.' },
};

export function activationRuleForCategory(categoryId: string): ServiceActivationRule {
  return SERVICE_ACTIVATION_RULES[categoryId] ?? {
    category: categoryId,
    provider: 'provider-required',
    state: 'provider-required',
    note: 'No verified provider adapter is mapped.',
  };
}
