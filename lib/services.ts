export interface ServiceItem {
  name: string;
  desc: string;
  price: string;
  popular?: boolean;
  generatedVariant?: true;
}

export interface ServiceCategory {
  id: string;
  name: string;
  icon: string;
  blurb: string;
  items: ServiceItem[];
}

function expand(defs: [string, string, string][], count: number): ServiceItem[] {
  const items: ServiceItem[] = defs.map(([name, desc, price]) => ({ name, desc, price }));
  const variants = ['Spot', 'Reserved', 'Dedicated', 'Edge'];
  let index = 0;
  while (items.length < count) {
    const variant = variants[index % variants.length];
    const base = defs[index % defs.length];
    items.push({
      name: `${base[0]} ${variant}`,
      desc: `${variant} option for ${base[0].toLowerCase()} — ${base[1].toLowerCase()}`,
      price: base[2],
      generatedVariant: true,
    });
    index += 1;
  }
  return items;
}

export function serviceSlug(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: 'compute',
    name: 'Compute',
    icon: 'Cpu',
    blurb: 'Virtual machines, bare metal, GPUs, and scalable compute capacity.',
    items: expand([
      ['Crunch vSeries VM', '4-vCPU general purpose virtual machines', '₹6.50/hr'],
      ['Crunch cSeries VM', 'Compute-optimized for web servers and CI', '₹1.20/hr'],
      ['Crunch mSeries VM', 'Memory-optimized virtual machines', '₹2.40/hr'],
      ['NVIDIA L4 24GB', 'Efficient inference and graphics workloads', '₹85/hr'],
      ['NVIDIA H100 80GB Spot', 'SXM, NVLink, CUDA 12 — interruptible hourly capacity', '₹149/hr'],
      ['NVIDIA H100 80GB On-Demand', 'SXM, NVLink, CUDA 12 — on-demand hourly capacity', '₹499/hr'],
      ['NVIDIA A100 80GB', 'Training and large-batch inference', '₹28/hr'],
      ['NVIDIA L40S', 'Inference and rendering workhorse', '₹12/hr'],
      ['Bare Metal Dedicated', 'Single-tenant physical servers', '₹180/hr'],
    ], 17),
  },
  {
    id: 'storage',
    name: 'Storage',
    icon: 'HardDrive',
    blurb: 'Durable object, block, file, and archive storage with transparent pricing.',
    items: expand([
      ['Crunch Object Storage', 'First 10 GB of S3-compatible storage included; then ₹2.10/GB-mo; ₹0 S3 egress', 'Free Tier: 10 GB, then ₹2.10/GB-mo'],
      ['Archive Tier', 'Infrequently accessed S3-compatible storage', '₹2.10/GB-mo'],
      ['Volume Blocks', 'NVMe block volumes for compute instances', '₹1.1/GB-mo'],
      ['Shared File Storage', 'Managed shared file systems for workloads', '₹2.2/GB-mo'],
      ['Egress Traffic', 'Outbound data transfer from S3-compatible storage', 'Free Tier'],
    ], 11),
  },
  {
    id: 'database',
    name: 'Database',
    icon: 'Database',
    blurb: 'Managed relational, cache, search, and vector databases.',
    items: expand([
      ['Crunch Postgres', 'Managed PostgreSQL 16 with daily backups', '₹4.90/hr'],
      ['Crunch MySQL', 'Managed MySQL 8 with read replicas', '₹4.90/hr'],
      ['Crunch Redis', 'In-memory cache with persistence', '₹4.90/hr'],
      ['Vector Search', 'pgvector-powered similarity search', '₹4.90/hr'],
      ['Document Database', 'Managed document storage and queries', '₹4.90/hr'],
      ['DB Backups PITR', 'Point-in-time recovery for managed databases', '₹1.55/GB-mo'],
    ], 13),
  },
  {
    id: 'networking',
    name: 'Networking',
    icon: 'Globe',
    blurb: 'Private networks, DNS, edge delivery, and secure connectivity.',
    items: expand([
      ['Crunch Global CDN', 'Anycast content delivery across global PoPs', '₹3.90/GB'],
      ['Private Network', 'Private network peering across regions', '₹1.20/hr'],
      ['DNS Management', 'Managed DNS with fast propagation', '₹150/zone-mo'],
      ['DDoS Shield', 'Network-layer attack mitigation', '₹2.50/hr'],
      ['Wildcard TLS', 'Managed certificates with automatic renewal', '₹99/domain-mo'],
    ], 10),
  },
  {
    id: 'security',
    name: 'Security (IAM/MFA/API Keys)',
    icon: 'ShieldCheck',
    blurb: 'Identity policies, multi-factor authentication, secrets, and API keys.',
    items: expand([
      ['IAM & Policies', 'Fine-grained user and service roles', 'Included'],
      ['Multi-Factor Authentication', 'Add a second factor to account sign-in', 'Included'],
      ['API Keys', 'Manage scoped application credentials', 'Included'],
      ['Secrets Manager', 'Encrypted environment secrets and rotation', '₹2.00/secret-mo'],
      ['Web Application Firewall', 'Managed OWASP rulesets', '₹1/hr'],
      ['Key Management Service', 'Managed encryption keys for cloud data', '₹1.50/key-hr'],
    ], 10),
  },
  {
    id: 'serverless-functions',
    name: 'Serverless Functions',
    icon: 'Zap',
    blurb: 'Event-driven functions, scheduled jobs, and scale-to-zero runtimes.',
    items: expand([
      ['Crunch Functions', 'Deploy event-driven functions without servers', '₹0.00018/invocation'],
      ['Serverless Containers', 'Scale-to-zero container runtime', '₹0.00015/vCPU-s'],
      ['Scheduled Functions', 'Run functions on a managed schedule', '₹0.00018/invocation'],
      ['Event Triggers', 'Invoke functions from platform events', '₹0.1/M events'],
    ], 8),
  },
  {
    id: 'monitoring',
    name: 'Monitoring (Logs/Metrics/Alerts)',
    icon: 'Activity',
    blurb: 'Centralized logs, metrics, tracing, uptime probes, and alerting.',
    items: expand([
      ['Metrics & Alerts', 'Prometheus-compatible metrics and alert rules', '₹0.8/hr'],
      ['Log Explorer', 'Search and retain structured application logs', '₹0.4/GB'],
      ['Uptime Probes', 'HTTP/TCP checks from multiple regions', '₹0.2/probe'],
      ['Tracing (OTel)', 'OpenTelemetry distributed traces', '₹0.5/GB'],
      ['Incident Alerts', 'Route critical alerts to your team', 'Included'],
    ], 11),
  },
  {
    id: 'load-balancing',
    name: 'Load Balancing',
    icon: 'Network',
    blurb: 'Layer 4 and Layer 7 traffic distribution with health checks and TLS.',
    items: expand([
      ['L4 Load Balancer', 'TCP and UDP traffic distribution', '₹1.2/hr'],
      ['L7 Load Balancer', 'HTTP routing with host and path rules', '₹1.5/hr'],
      ['Global Load Balancer', 'Route requests across regions', '₹2.5/hr'],
      ['Health Checks', 'Active endpoint health monitoring', '₹0.10/probe-mo'],
    ], 7),
  },
  {
    id: 'devops',
    name: 'DevOps (CI/CD & Registry)',
    icon: 'Workflow',
    blurb: 'Build runners, deployment pipelines, Kubernetes, and image registry.',
    items: expand([
      ['CI/CD Runners', 'Ephemeral build and test runners', '₹1.20/hr'],
      ['Container Registry', 'Private OCI image registry with scanning', '₹0.8/GB-mo'],
      ['Crunch Kubernetes Engine', 'Managed Kubernetes control plane', '₹7.50/hr'],
      ['Managed Node Pools', 'Autoscaling Kubernetes worker nodes', '₹1.20/hr'],
      ['Deployment Pipelines', 'Build, test, and deploy automation', '₹0.5/build'],
      ['K8s Autopilot', 'Automated pod scaling with HPA and KEDA', '₹2/hr'],
    ], 11),
  },
  {
    id: 'ai-ml',
    name: 'AI/ML',
    icon: 'Sparkles',
    blurb: 'Foundation models, embeddings, model training, and inference endpoints.',
    items: expand([
      ['Llama 3.3 70B', 'Open model for chat and reasoning', '₹79.20/1M input · ₹105.60/1M output tokens'],
      ['DeepSeek V3', 'Efficient coding and reasoning model', '₹30.80/1M input · ₹79.20/1M output tokens'],
      ['Qwen 2.5 72B', 'Multilingual reasoning model', '₹61.60/1M input · ₹79.20/1M output tokens'],
      ['Mistral Small', 'Fast general-purpose language model', '₹26.40/1M input · ₹44.00/1M output tokens'],
      ['Embeddings API', 'Text embeddings for retrieval pipelines', '₹8.80/1M tokens'],
      ['Fine-Tuning Jobs', 'LoRA fine-tuning jobs on your data', '₹235/hr'],
      ['Model Endpoints', 'Managed, autoscaling model inference', '₹1.2/hr'],
    ], 12),
  },
  {
    id: 'analytics',
    name: 'Analytics',
    icon: 'BarChart3',
    blurb: 'Real-time warehousing, event ingestion, SQL analytics, and reports.',
    items: expand([
      ['Crunch ClickHouse', 'Real-time OLAP warehouse', '₹6/hr'],
      ['Event Ingest API', 'Collect and process application events', '₹0.2/M evts'],
      ['Log Analytics', 'Query structured logs with SQL', '₹0.4/GB'],
      ['Scheduled Reports', 'Automated recurring data rollups', '₹1.2/hr'],
      ['Business Dashboards', 'Share analytics dashboards with your team', '₹99/workspace-mo'],
    ], 9),
  },
  {
    id: 'messaging',
    name: 'Messaging (Queue/Email)',
    icon: 'Mail',
    blurb: 'Managed queues, event streams, email delivery, and webhooks.',
    items: expand([
      ['Crunch Kafka', 'Managed Kafka event streaming', '₹5/hr'],
      ['Message Queue', 'SQS-compatible managed queues', '₹0.1/M req'],
      ['Transactional Email', 'API-based transactional email delivery', '₹0.8/1K'],
      ['Webhook Gateway', 'Retrying signed webhook delivery', '₹0.1/M req'],
    ], 8),
  },
  {
    id: 'api-management',
    name: 'API Management (Gateway/Rate Limits)',
    icon: 'Route',
    blurb: 'Publish, secure, observe, and rate-limit your application APIs.',
    items: expand([
      ['API Gateway', 'Managed request routing and API stages', '₹0.2/M req'],
      ['Rate Limits', 'Per-key and per-route request policies', 'Included'],
      ['API Authentication', 'JWT and API key validation policies', 'Included'],
      ['API Analytics', 'Latency, traffic, and error dashboards', '₹0.4/GB'],
    ], 8),
  },
  {
    id: 'billing',
    name: 'Billing (Wallet/Usage/Invoices)',
    icon: 'Wallet',
    blurb: 'Prepaid wallet, usage metering, transaction ledger, and invoices.',
    items: expand([
      ['Prepaid Wallet', 'Add funds and track your available balance', 'Included'],
      ['Usage Metering', 'Review service usage and wallet deductions', 'Included'],
      ['Invoices', 'Download billing statements and receipts', 'Included'],
      ['Budget Alerts', 'Notifications for wallet and usage thresholds', 'Included'],
      ['Cost Explorer', 'Break down spend by service and time period', 'Included'],
    ], 10),
  },
  {
    id: 'user-management',
    name: 'User Management (Teams & Roles)',
    icon: 'Users',
    blurb: 'Manage team membership, roles, and workspace access.',
    items: expand([
      ['Teams', 'Group members into project teams', 'Included'],
      ['Organization Roles', 'Assign owner, admin, and developer access', 'Included'],
      ['Project Membership', 'Control access to individual projects', 'Included'],
      ['Single Sign-On', 'Centralize sign-in for your organization', '₹1,500/org-mo'],
    ], 7),
  },
  {
    id: 'disaster-recovery',
    name: 'Disaster Recovery (Snapshots/Backups)',
    icon: 'RefreshCw',
    blurb: 'Protect workloads with snapshots, backups, and recovery plans.',
    items: expand([
      ['Backup Snapshots', 'Point-in-time VM snapshots', '₹0.5/GB-mo'],
      ['Database Backups', 'Automated database backup retention', '₹2.10/GB-mo'],
      ['Cross-Region Copy', 'Replicate backup data to another region', '₹1.1/GB-mo'],
      ['Recovery Plans', 'Document and test workload restoration', 'Included'],
    ], 8),
  },
  {
    id: 'support',
    name: 'Support (Tickets/Docs/Status)',
    icon: 'LifeBuoy',
    blurb: 'Open support requests, read product docs, and check system status.',
    items: expand([
      ['Support Tickets', 'Create and track technical support requests', 'Included'],
      ['Knowledge Base', 'Browse product guides and troubleshooting docs', 'Included'],
      ['System Status', 'Review service availability and incidents', 'Included'],
      ['Service Announcements', 'See planned maintenance and releases', 'Included'],
    ], 8),
  },
  {
    id: 'developer-experience',
    name: 'Developer Experience (SDK/CLI/Keys)',
    icon: 'Code',
    blurb: 'Build with platform SDKs, command-line tools, and developer credentials.',
    items: expand([
      ['Crunch CLI', 'Manage cloud resources from your terminal', 'Included'],
      ['TypeScript SDK', 'Integrate platform APIs in TypeScript', 'Included'],
      ['Python SDK', 'Integrate platform APIs in Python', 'Included'],
      ['Developer API Keys', 'Manage credentials for developer tooling', 'Included'],
    ], 7),
  },
  {
    id: 'governance',
    name: 'Governance (Audit/Compliance)',
    icon: 'ClipboardCheck',
    blurb: 'Review audit activity, compliance controls, and organization policies.',
    items: expand([
      ['Audit Logs', 'Review account activity and change history', '₹0.3/GB-mo'],
      ['Compliance Center', 'Track compliance posture and evidence', 'Included'],
      ['Policy Center', 'Review organization-wide configuration policies', 'Included'],
      ['Access Reviews', 'Audit users and assigned privileges', 'Included'],
    ], 7),
  },
  {
    id: 'marketplace',
    name: '1-Click Marketplace Templates',
    icon: 'Store',
    blurb: 'Start from curated, repeatable templates for common cloud workloads.',
    items: expand([
      ['WordPress Starter', 'Deploy a web stack with managed database', 'From ₹6.50/hr'],
      ['Private Git Service', 'Self-hosted source control starter stack', 'From ₹6.50/hr'],
      ['Kubernetes Starter', 'Deploy a managed cluster with sample app', 'From ₹1.20/hr'],
      ['AI Chat Starter', 'Launch a chat application with model access', 'From ₹26.40/1M input tokens'],
      ['Data Warehouse Starter', 'Provision an analytics-ready data stack', 'From ₹6/hr'],
    ], 5),
  },
];

export const TOTAL_SERVICES = SERVICE_CATEGORIES.reduce((sum, category) => sum + category.items.length, 0);

export type CapabilityCoverage = 'module_available' | 'partial' | 'catalog_only';

type Capability = {
  coverage: CapabilityCoverage;
  moduleHref?: string;
  apiRoutes: readonly string[];
  note: string;
};

const catalogCapabilities: Record<string, Capability> = {
  "compute/NVIDIA L4 24GB": { coverage: 'partial', moduleHref: '/console/compute', apiRoutes: ["/api/compute","/api/resources/[id]/actions"], note: "Matching GPU options exist; provider plan, region, and lifecycle are unverified." },
  "compute/NVIDIA H100 80GB Spot": { coverage: 'partial', moduleHref: '/console/compute', apiRoutes: ["/api/compute","/api/resources/[id]/actions"], note: "Matching GPU options exist; provider plan, region, and lifecycle are unverified." },
  "compute/NVIDIA H100 80GB On-Demand": { coverage: 'partial', moduleHref: '/console/compute', apiRoutes: ["/api/compute","/api/resources/[id]/actions"], note: "Matching GPU options exist; provider plan, region, and lifecycle are unverified." },
  "compute/NVIDIA A100 80GB": { coverage: 'partial', moduleHref: '/console/compute', apiRoutes: ["/api/compute","/api/resources/[id]/actions"], note: "Matching GPU options exist; provider plan, region, and lifecycle are unverified." },
  "compute/NVIDIA L40S": { coverage: 'partial', moduleHref: '/console/compute', apiRoutes: ["/api/compute","/api/resources/[id]/actions"], note: "Matching GPU options exist; provider plan, region, and lifecycle are unverified." },
  "storage/Crunch Object Storage": { coverage: 'partial', moduleHref: '/console/storage', apiRoutes: ["/api/storage","/api/storage/objects"], note: "Bucket create/delete and opt-in R2 object CRUD are implemented for newly tenant-managed buckets; provider behavior is not live-verified." },
  "storage/Archive Tier": { coverage: 'partial', moduleHref: '/console/storage', apiRoutes: ["/api/storage"], note: "The REST path requests an archive class; the S3-compatible fallback does not set it." },
  "database/Crunch Postgres": { coverage: 'module_available', moduleHref: '/console/database', apiRoutes: ["/api/database"], note: "PostgreSQL create/delete code exists; connectivity and lifecycle are unverified." },
  "database/Crunch Redis": { coverage: 'partial', moduleHref: '/console/database', apiRoutes: ["/api/cache"], note: "Upstash adapter present; provider IDs, deletion, and billing require verification." },
  "database/Vector Search": { coverage: 'partial', moduleHref: '/console/database', apiRoutes: ["/api/database"], note: "The PostgreSQL adapter does not install or verify pgvector." },
  "networking/Crunch Global CDN": { coverage: 'module_available', moduleHref: '/console/cdn', apiRoutes: ["/api/cdn", "/api/cdn/[id]/purge"], note: "Bunny pull-zone create/delete and cache purge code exists; DNS, TLS, and delivery are unverified." },
  "security/API Keys": { coverage: 'module_available', moduleHref: '/console/settings', apiRoutes: ["/api/console/api-keys"], note: "Scoped application API keys, not provider IAM or KMS." },
  "security/IAM & Policies": { coverage: 'partial', moduleHref: '/console/platform', apiRoutes: ["/api/platform"], note: "Local role records, not provider policy enforcement." },
  "security/Secrets Manager": { coverage: 'partial', moduleHref: '/console/platform', apiRoutes: ["/api/platform"], note: "Application-managed encrypted records, not a managed vault or KMS." },
  "serverless-functions/Crunch Functions": { coverage: 'partial', moduleHref: '/console/platform', apiRoutes: ["/api/platform"], note: "Registers and invokes existing HTTP endpoints; no function deployment runtime." },
  "monitoring/Uptime Probes": { coverage: 'partial', moduleHref: '/console/platform', apiRoutes: ["/api/platform"], note: "On-demand HTTP probes; scheduled monitoring and alert delivery are unverified." },
  "ai-ml/Llama 3.3 70B": { coverage: 'module_available', moduleHref: '/console/ai', apiRoutes: ["/api/ai"], note: "Chat inference only; provider and wallet integration are unverified." },
  "ai-ml/DeepSeek V3": { coverage: 'module_available', moduleHref: '/console/ai', apiRoutes: ["/api/ai"], note: "Chat inference only; provider and wallet integration are unverified." },
  "ai-ml/Qwen 2.5 72B": { coverage: 'module_available', moduleHref: '/console/ai', apiRoutes: ["/api/ai"], note: "Chat inference only; provider and wallet integration are unverified." },
  "ai-ml/Mistral Small": { coverage: 'module_available', moduleHref: '/console/ai', apiRoutes: ["/api/ai"], note: "Chat inference only; provider and wallet integration are unverified." },
  "messaging/Transactional Email": { coverage: 'partial', moduleHref: '/console/messaging', apiRoutes: ["/api/email"], note: "Resend send path exists; provider acceptance is not proof of delivery." },
  "api-management/API Authentication": { coverage: 'partial', moduleHref: '/console/settings', apiRoutes: ["/api/console/api-keys"], note: "Scoped application APIs, not a provisioned API gateway." },
  "billing/Prepaid Wallet": { coverage: 'partial', moduleHref: '/console/billing', apiRoutes: ["/api/payment/razorpay-order","/api/payment/razorpay-verify","/api/wallet/deposit-intent"], note: "Order and verification paths exist; reconciliation is unverified." },
  "billing/Usage Metering": { coverage: 'partial', moduleHref: '/console/billing', apiRoutes: ["/api/billing/meter"], note: "Server metering exists; cadence, idempotency, and reconciliation are unverified." },
  "billing/Cost Explorer": { coverage: 'partial', moduleHref: '/console/platform', apiRoutes: ["/api/platform"], note: "Application cost views, not provider cost reconciliation." },
  "support/System Status": { coverage: 'module_available', moduleHref: '/status', apiRoutes: ["/api/health-check"], note: "Read-only checks do not establish production readiness." },
  "developer-experience/Crunch CLI": { coverage: 'partial', moduleHref: '/console/connect', apiRoutes: ["/api/compute","/api/storage","/api/console"], note: "CLI source exists for limited operations; distribution and provider behavior are unverified." },
  "developer-experience/Developer API Keys": { coverage: 'module_available', moduleHref: '/console/settings', apiRoutes: ["/api/console/api-keys"], note: "Scoped application API keys, not provider IAM or KMS." },
  "governance/Audit Logs": { coverage: 'partial', moduleHref: '/console/settings', apiRoutes: ["/api/console/audit"], note: "Account audit records; coverage and retention are unverified." },
};

export function getServiceCapability(categoryId: string, item: Pick<ServiceItem, 'name' | 'generatedVariant'>): Capability {
  const mapped = item.generatedVariant ? undefined : catalogCapabilities[`${categoryId}/${item.name}`];
  return mapped ?? {
    coverage: 'catalog_only',
    apiRoutes: [],
    note: item.generatedVariant ? 'Generated catalog variant; no dedicated adapter is mapped.' : 'No dedicated application workflow is mapped.',
  };
}

export const CAPABILITY_LABEL: Record<CapabilityCoverage, string> = {
  module_available: 'Module available · not live-verified',
  partial: 'Partial workflow · not live-verified',
  catalog_only: 'Catalog only',
};

export function getCatalogInventory() {
  return SERVICE_CATEGORIES.flatMap((category) => category.items.map((item) => ({
    categoryId: category.id,
    name: item.name,
    slug: serviceSlug(item.name),
    generatedVariant: item.generatedVariant === true,
    verification: 'not_live_verified' as const,
    ...getServiceCapability(category.id, item),
  })));
}
