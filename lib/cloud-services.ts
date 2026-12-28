/**
 * AWS-style service catalog and provider routing for CrunchWebServices.
 *
 * This is a routing/contract registry, not a claim that every service is live.
 * Provider-backed services must only report ACTIVE after the provider confirms
 * provisioning and the external resource ID is persisted.
 */
export type CloudServiceStatus = 'integrated' | 'partial' | 'planned';

export interface CloudServiceDefinition {
  id: string;
  name: string;
  awsEquivalent: string;
  category: string;
  provider: string;
  status: CloudServiceStatus;
  lifecycle: Array<'create' | 'list' | 'get' | 'start' | 'stop' | 'delete'>;
  api: string;
  notes: string;
}

export const CLOUD_SERVICES: CloudServiceDefinition[] = [
  { id: 'compute.instances', name: 'Crunch Compute (Instances)', awsEquivalent: 'Amazon EC2', category: 'Compute', provider: 'E2E Networks', status: 'partial', lifecycle: ['create','list','get','start','stop','delete'], api: '/api/compute', notes: 'Provider-backed instance operations; activation and metering status shown only after API verification.' },
  { id: 'compute.gpu', name: 'Crunch GPU Instances', awsEquivalent: 'Amazon EC2 GPU instances', category: 'Compute', provider: 'E2E Networks', status: 'partial', lifecycle: ['create','list','get','start','stop','delete'], api: '/api/compute', notes: 'Real GPU availability, quota, pricing and provisioning must be verified per region.' },
  { id: 'storage.object', name: 'Crunch Object Storage', awsEquivalent: 'Amazon S3', category: 'Storage', provider: 'Cloudflare R2', status: 'partial', lifecycle: ['create','list','get','delete'], api: '/api/storage', notes: 'Cloudflare R2 S3-compatible storage; live account status endpoint: /api/cloudflare/status. Customer bucket/object lifecycle remains to be verified.' },
  { id: 'cdn.distribution', name: 'Crunch CDN', awsEquivalent: 'Amazon CloudFront', category: 'Networking', provider: 'Bunny CDN', status: 'partial', lifecycle: ['create','list','get','delete'], api: '/api/cdn', notes: 'Bunny provider API integration is partial; verify live create/list/purge/delete and customer domain setup.' },
  { id: 'database.postgresql', name: 'Crunch RDS for PostgreSQL', awsEquivalent: 'Amazon RDS for PostgreSQL', category: 'Database', provider: 'Neon', status: 'partial', lifecycle: ['create','list','get','delete'], api: '/api/database', notes: 'Provision project, database, role, secure connection secret, status and cleanup.' },
  { id: 'database.mysql', name: 'Crunch RDS for MySQL', awsEquivalent: 'Amazon RDS for MySQL', category: 'Database', provider: 'Provider adapter required', status: 'planned', lifecycle: ['create','list','get','delete'], api: '/api/database', notes: 'Do not route to PostgreSQL or display ACTIVE until a MySQL provider is integrated.' },
  { id: 'database.redis', name: 'Crunch ElastiCache (Redis)', awsEquivalent: 'Amazon ElastiCache for Redis', category: 'Database', provider: 'Upstash', status: 'partial', lifecycle: ['create','list','get','delete'], api: '/api/cache', notes: 'Provider connectivity probe exists; tenant-scoped provisioning and lifecycle sync required.' },
  { id: 'containers.kubernetes', name: 'Crunch Kubernetes', awsEquivalent: 'Amazon EKS', category: 'Containers', provider: 'Provider adapter required', status: 'planned', lifecycle: ['create','list','get','delete'], api: '/api/kubernetes', notes: 'Cluster create, kubeconfig secret storage, node pool lifecycle and status sync required.' },
  { id: 'network.vpc', name: 'Crunch Virtual Private Cloud', awsEquivalent: 'Amazon VPC', category: 'Networking', provider: 'Provider adapter required', status: 'planned', lifecycle: ['create','list','get','delete'], api: '/api/network/vpc', notes: 'Real network, subnet, routing and isolation backend required.' },
  { id: 'network.dns', name: 'Crunch DNS', awsEquivalent: 'Amazon Route 53', category: 'Networking', provider: 'Cloudflare', status: 'partial', lifecycle: ['create','list','get','delete'], api: '/api/network/dns', notes: 'Cloudflare DNS read status is available at /api/cloudflare/status; managed zone and record CRUD requires customer-owned domain and live write verification.' },
  { id: 'security.ssl', name: 'Crunch Certificate Manager', awsEquivalent: 'AWS Certificate Manager', category: 'Security', provider: 'Cloudflare / Bunny', status: 'partial', lifecycle: ['create','list','get','delete'], api: '/api/security/ssl', notes: 'Cloudflare zone SSL status is reported at /api/cloudflare/status; certificate issuance, validation and customer-domain deployment are not yet verified.' },
  { id: 'security.firewall', name: 'Crunch Firewall & WAF', awsEquivalent: 'AWS Network Firewall / AWS WAF', category: 'Security', provider: 'Cloudflare', status: 'partial', lifecycle: ['create','list','get','delete'], api: '/api/security/firewall', notes: 'Cloudflare account security level is read in /api/cloudflare/status; customer WAF/firewall ruleset CRUD and tests remain pending.' },
  { id: 'monitoring.metrics', name: 'Crunch CloudWatch', awsEquivalent: 'Amazon CloudWatch', category: 'Monitoring', provider: 'Crunch control plane', status: 'planned', lifecycle: ['list','get'], api: '/api/monitoring', notes: 'Real provider metrics, logs, alerting and resource health aggregation required.' },
  { id: 'identity.iam', name: 'Crunch IAM', awsEquivalent: 'AWS IAM', category: 'Identity', provider: 'Crunch control plane', status: 'partial', lifecycle: ['create','list','get','delete'], api: '/api/iam', notes: 'Enforce org/tenant scopes, least privilege, audit logs and API key revocation.' },
  { id: 'billing.wallet', name: 'Crunch Billing & Wallet', awsEquivalent: 'AWS Billing / Cost Explorer', category: 'Billing', provider: 'Razorpay + Supabase', status: 'partial', lifecycle: ['list','get'], api: '/api/billing', notes: 'Atomic idempotent deposit ledger, provider metering, invoices and stop-on-zero tests required.' },
];

export function getCloudService(id: string): CloudServiceDefinition | undefined {
  return CLOUD_SERVICES.find((service) => service.id === id);
}

export function getCloudServicesByCategory(category: string): CloudServiceDefinition[] {
  return CLOUD_SERVICES.filter((service) => service.category.toLowerCase() === category.toLowerCase());
}
