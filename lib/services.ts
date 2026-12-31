export type ServiceReadiness = 'BLOCKED' | 'PARTIALLY_LIVE' | 'NOT_AVAILABLE';

export interface ServiceItem {
  name: string;
  desc: string;
  price: string;
  popular?: boolean;
  provider: string;
  readiness: ServiceReadiness;
  isVariant: boolean;
  note: string;
}

export interface ServiceCategory {
  id: string;
  name: string;
  icon: string;
  blurb: string;
  items: ServiceItem[];
}

type BaseDef = [
  name: string,
  desc: string,
  price: string,
  provider: string,
  readiness: ServiceReadiness,
  note: string
];

const VARIANT_PRICE_OVERRIDES: Record<string, string> = {
  // Compute
  'Crunch vSeries VM Spot': '₹10.48/hr (+18% GST: ₹12.36)',
  'Crunch cSeries VM Reserved': '₹9.33/hr (+18% GST: ₹11.01)',
  'Crunch mSeries VM Dedicated': '₹20.66/hr (+18% GST: ₹24.37)',
  'NVIDIA L4 24GB Edge': '₹128.07/hr (+18% GST: ₹151.12)',
  'NVIDIA H100 80GB Spot Spot': '₹257.93/hr (+18% GST: ₹304.36)',
  'NVIDIA H100 80GB On-Demand Reserved': '₹775.33/hr (+18% GST: ₹914.89)',
  'NVIDIA A100 80GB Dedicated': '₹579.89/hr (+18% GST: ₹684.27)',
  'NVIDIA L40S Edge': '₹150.00/hr (+18% GST: ₹177.00)',
  // Storage
  'Crunch Object Storage Spot': '₹3.07/GB-mo (+18% GST: ₹3.62)',
  'Archive Tier Reserved': '₹1.76/GB-mo (+18% GST: ₹2.08)',
  'Volume Blocks Dedicated': '₹11.66/GB-mo (+18% GST: ₹13.76)',
  'Shared File Storage Edge': '₹12.55/GB-mo (+18% GST: ₹14.80)',
  'Egress Traffic Spot': '₹5.71/GB (+18% GST: ₹6.74)',
  'Crunch Object Storage Reserved': '₹3.25/GB-mo (+18% GST: ₹3.84)',
  // Database
  'Crunch Postgres Spot': '₹12.00/CU-hr (+18% GST: ₹14.16)',
  'Crunch MySQL Reserved': '₹9.56/hr (+18% GST: ₹11.28)',
  'Crunch Redis Dedicated': '₹25.00/100K cmds (+18% GST: ₹29.50)',
  'Vector Search Edge': '₹12.22/hr (+18% GST: ₹14.42)',
  'Document Database Spot': '₹9.03/hr (+18% GST: ₹10.66)',
  'DB Backups PITR Reserved': '₹40.00/GB-mo (+18% GST: ₹47.20)',
  'Crunch Postgres Dedicated': '₹12.00/CU-hr (+18% GST: ₹14.16)',
  // Networking
  'Crunch Global CDN Spot': '₹5.42/GB (+18% GST: ₹6.39)',
  'Private Network Reserved': '₹3.44/hr (+18% GST: ₹4.06)',
  'DNS Management Dedicated': '₹286.88/zone-mo (+18% GST: ₹338.51)',
  'DDoS Shield Edge': '₹7.82/hr (+18% GST: ₹9.23)',
  'Wildcard TLS Spot': '₹173.40/domain-mo (+18% GST: ₹204.61)',
  // Security
  'Secrets Manager Edge': '₹34.21/secret-mo (+18% GST: ₹40.37)',
  // Serverless
  'Crunch Functions Spot': '₹0.000434/invocation (+18% GST)',
  'Serverless Containers Reserved': '₹0.000459/vCPU-s (+18% GST)',
  'Scheduled Functions Dedicated': '₹0.000688/invocation (+18% GST)',
  'Event Triggers Edge': '₹0.000586/invocation (+18% GST)',
  // Monitoring
  'Metrics & Alerts Spot': '₹2.17/hr (+18% GST: ₹2.56)',
  'Log Explorer Reserved': '₹1.22/GB (+18% GST: ₹1.44)',
  'Uptime Probes Dedicated': '₹0.92/probe (+18% GST: ₹1.08)',
  'Tracing (OTel) Edge': '₹1.56/GB (+18% GST: ₹1.85)',
  'Metrics & Alerts Reserved': '₹2.29/hr (+18% GST: ₹2.71)',
  // Load Balancing
  'L4 Load Balancer Spot': '₹3.47/hr (+18% GST: ₹4.09)',
  'L7 Load Balancer Reserved': '₹3.67/hr (+18% GST: ₹4.33)',
  'Global Load Balancer Dedicated': '₹5.51/hr (+18% GST: ₹6.50)',
  // DevOps
  'CI/CD Runners Spot': '₹8.81/hr (+18% GST: ₹10.40)',
  'Container Registry Reserved': '₹3.44/GB-mo (+18% GST: ₹4.06)',
  'Crunch Kubernetes Engine Dedicated': '₹17.21/hr (+18% GST: ₹20.31)',
  'Managed Node Pools Edge': '₹11.93/hr (+18% GST: ₹14.07)',
  'Deployment Pipelines Spot': '₹1.30/build (+18% GST: ₹1.53)',
  // AI/ML
  'Llama 3.3 70B Spot': '₹86.70/1M tok (+18% GST: ₹102.31)',
  'DeepSeek V3 Reserved': '₹72.67/1M tok (+18% GST: ₹85.76)',
  'Qwen 2.5 72B Dedicated': '₹126.22/1M tok (+18% GST: ₹148.95)',
  'Mistral Small Edge': '₹63.54/1M tok (+18% GST: ₹74.97)',
  'Embeddings API Spot': '₹13.01/1M tokens (+18% GST: ₹15.35)',
  // Analytics
  'Crunch ClickHouse Spot': '₹10.84/hr (+18% GST: ₹12.79)',
  'Event Ingest API Reserved': '₹0.54/1M evts (+18% GST: ₹0.63)',
  'Log Analytics Dedicated': '₹1.84/GB (+18% GST: ₹2.17)',
  'Scheduled Reports Edge': '₹14.66/hr (+18% GST: ₹17.30)',
  // Messaging
  'Crunch Kafka Spot': '₹10.12/hr (+18% GST: ₹11.94)',
  'Message Queue Reserved': '₹0.38/1M req (+18% GST: ₹0.45)',
  'Transactional Email Dedicated': '₹9.87/1K msgs (+18% GST: ₹11.64)',
  'Webhook Gateway Edge': '₹0.49/1M req (+18% GST: ₹0.58)',
  // API Management
  'API Gateway Spot': '₹62.13/1M req (+18% GST: ₹73.32)',
  'API Analytics Edge': '₹1.56/GB (+18% GST: ₹1.85)',
  // Disaster Recovery
  'Backup Snapshots Spot': '₹3.25/GB-mo (+18% GST: ₹3.84)',
  'Database Backups Reserved': '₹3.44/GB-mo (+18% GST: ₹4.06)',
  'Cross-Region Copy Dedicated': '₹5.16/GB-mo (+18% GST: ₹6.09)',
  // Governance
  'Audit Logs Spot': '₹3.25/GB-mo (+18% GST: ₹3.84)',
};

function expand(defs: BaseDef[], count: number): ServiceItem[] {
  const items: ServiceItem[] = defs.map(([name, desc, price, provider, readiness, note]) => ({
    name,
    desc,
    price,
    provider,
    readiness,
    isVariant: false,
    note,
  }));
  const variants = ['Spot', 'Reserved', 'Dedicated', 'Edge'];
  let index = 0;
  while (items.length < count) {
    const variant = variants[index % variants.length];
    const base = defs[index % defs.length];
    const fullName = `${base[0]} ${variant}`;
    items.push({
      name: fullName,
      desc: `${variant} pricing/deployment tier for ${base[0].toLowerCase()} — ${base[1].toLowerCase()}`,
      price: VARIANT_PRICE_OVERRIDES[fullName] || base[2],
      provider: base[3],
      readiness: base[4] === 'PARTIALLY_LIVE' ? 'NOT_AVAILABLE' : base[4],
      isVariant: true,
      note: `Pricing/deployment tier (${variant}) mapped to ${base[0]}.`,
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
    blurb: 'Virtual machines and accelerated GPU instances on CWS Compute Fabric.',
    items: expand([
      ['Crunch vSeries VM', '4-vCPU general purpose virtual machines', '₹12.32/hr (+18% GST: ₹14.54)', 'CWS Compute Fabric', 'BLOCKED', 'Adapter built (/api/compute); requires compute provider credentials and live plan mapping verification.'],
      ['Crunch cSeries VM', 'Compute-optimized for web servers and CI', '₹10.37/hr (+18% GST: ₹12.24)', 'CWS Compute Fabric', 'BLOCKED', 'Adapter built (/api/compute); requires compute provider credentials and verified plan slug.'],
      ['Crunch mSeries VM', 'Memory-optimized virtual machines', '₹15.30/hr (+18% GST: ₹18.05)', 'CWS Compute Fabric', 'BLOCKED', 'No separate mSeries plan mapping implemented yet.'],
      ['NVIDIA L4 24GB', 'Efficient inference and graphics workloads', '₹111.36/hr (+18% GST: ₹131.41)', 'CWS GPU Fabric', 'BLOCKED', 'Adapter built (/api/compute); requires compute provider credentials and region capacity check.'],
      ['NVIDIA H100 80GB Spot', 'SXM, NVLink, CUDA 12 — interruptible hourly capacity', '₹303.45/hr (+18% GST: ₹358.07)', 'CWS GPU Fabric', 'BLOCKED', 'Adapter built (/api/compute); requires compute provider credentials and spot availability verification.'],
      ['NVIDIA H100 80GB On-Demand', 'SXM, NVLink, CUDA 12 — on-demand hourly capacity', '₹861.48/hr (+18% GST: ₹1,016.54)', 'CWS GPU Fabric', 'BLOCKED', 'Adapter built (/api/compute); requires compute provider credentials and quota verification.'],
      ['NVIDIA A100 80GB', 'Training and large-batch inference', '₹429.55/hr (+18% GST: ₹506.86)', 'CWS GPU Fabric', 'BLOCKED', 'Requires compute provider credentials and verified pricing/capacity.'],
      ['NVIDIA L40S', 'Inference and rendering workhorse', '₹150.00/hr (+18% GST: ₹177.00)', 'CWS GPU Fabric', 'BLOCKED', 'Requires compute provider credentials and verified pricing/capacity.'],
      ['Bare Metal Dedicated', 'Single-tenant physical servers', '₹481.95/hr (+18% GST: ₹568.70)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No bare-metal provisioning adapter implemented.'],
    ], 17),
  },
  {
    id: 'storage',
    name: 'Storage',
    icon: 'HardDrive',
    blurb: 'S3-compatible durable object storage on CWS Storage Core.',
    items: expand([
      ['Crunch Object Storage', 'Durable S3-compatible object storage with ₹0 S3 egress', '₹3.61/GB-mo (+18% GST: ₹4.26)', 'CWS Object Storage', 'BLOCKED', 'Bucket & object adapter built (/api/storage, /api/storage/objects); requires object storage credentials.'],
      ['Archive Tier', 'Infrequently accessed S3-compatible storage', '₹1.95/GB-mo (+18% GST: ₹2.31)', 'CWS Object Storage', 'BLOCKED', 'Requires object storage API credentials with Write permission.'],
      ['Volume Blocks', 'NVMe block volumes for compute instances', '₹8.64/GB-mo (+18% GST: ₹10.19)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No block volume API adapter implemented.'],
      ['Shared File Storage', 'Managed shared file systems for workloads', '₹10.91/GB-mo (+18% GST: ₹12.87)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No NFS/shared filesystem provider integrated.'],
      ['Egress Traffic', 'Outbound data transfer from object storage', '₹6.71/GB (+18% GST: ₹7.92)', 'CWS Object Storage', 'BLOCKED', 'Depends on object storage configuration; no metering sync yet.'],
    ], 11),
  },
  {
    id: 'database',
    name: 'Database',
    icon: 'Database',
    blurb: 'Managed PostgreSQL, branching, and TLS Redis cache on CWS Data Fabric.',
    items: expand([
      ['Crunch Postgres', 'Managed PostgreSQL with automated provisioning', '₹12.00/CU-hr (+18% GST: ₹14.16)', 'CWS Managed PostgreSQL', 'BLOCKED', 'Adapter built (/api/database, /api/database/usage); requires database provider API key and live test.'],
      ['Crunch MySQL', 'Managed MySQL 8 with read replicas', '₹10.62/hr (+18% GST: ₹12.54)', 'CrunchWebServices', 'NOT_AVAILABLE', 'MySQL engine is not integrated yet. Rejected by /api/database with 400.'],
      ['Crunch Redis', 'TLS Redis cache for low-latency apps', '₹25.00/100K cmds (+18% GST: ₹29.50)', 'CWS Managed Redis', 'BLOCKED', 'Adapter built (/api/cache, /api/cache/usage); requires Redis provider credentials.'],
      ['Vector Search', 'pgvector-powered similarity search on PostgreSQL', '₹10.62/hr (+18% GST: ₹12.54)', 'CWS Managed PostgreSQL', 'BLOCKED', 'Creates PostgreSQL project; enable extension with CREATE EXTENSION vector;.'],
      ['Document Database', 'Managed document storage and queries', '₹10.62/hr (+18% GST: ₹12.54)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No document DB provider integrated.'],
      ['DB Backups PITR', 'Managed PostgreSQL storage and point-in-time recovery', '₹40.00/GB-mo (+18% GST: ₹47.20)', 'CWS Managed PostgreSQL', 'NOT_AVAILABLE', 'Database branching API & console UI added (/api/database/branches); automated PITR timestamp restore not implemented yet.'],
    ], 13),
  },
  {
    id: 'networking',
    name: 'Networking',
    icon: 'Globe',
    blurb: 'Global edge CDN pull zones, SSL, and authoritative DNS on CWS Edge.',
    items: expand([
      ['Crunch Global CDN', 'Anycast content delivery across global PoPs', '₹6.38/GB (+18% GST: ₹7.52)', 'CWS Global Edge CDN', 'BLOCKED', 'Create/list/inspect/purge/hostname/SSL/config/delete built (/api/cdn); requires CDN API key and live test.'],
      ['Private Network', 'Private network peering across regions', '₹3.82/hr (+18% GST: ₹4.51)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No VPC/peering provider adapter implemented.'],
      ['DNS Management', 'Managed authoritative DNS with fast propagation', '₹212.50/zone-mo (+18% GST: ₹250.75)', 'CWS Authoritative DNS', 'BLOCKED', 'Zones & A/AAAA/CNAME/TXT/MX/NS CRUD API (/api/networking/dns) and UI panel built; requires DNS API token and live test.'],
      ['DDoS Shield', 'Network-layer attack mitigation', '₹6.80/hr (+18% GST: ₹8.02)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No DDoS configuration API implemented.'],
      ['Wildcard TLS', 'Managed certificates with automatic renewal', '₹204.00/domain-mo (+18% GST: ₹240.72)', 'CWS Global Edge CDN', 'NOT_AVAILABLE', 'Per-hostname free SSL added via /api/cdn (enable_ssl); wildcard DNS-01 cert issuance not implemented.'],
    ], 10),
  },
  {
    id: 'security',
    name: 'Security (IAM/MFA/API Keys)',
    icon: 'ShieldCheck',
    blurb: 'Account API keys, scoped IAM records, and encrypted secrets vault.',
    items: expand([
      ['IAM & Policies', 'Fine-grained user and service roles', 'Included', 'CrunchWebServices', 'PARTIALLY_LIVE', 'Role scope records stored internally; not enforced as multi-user org RBAC yet.'],
      ['Multi-Factor Authentication', 'Add a second factor to account sign-in', 'Included', 'CWS Identity', 'BLOCKED', 'Delegated to auth provider configuration (Supabase Auth / Clerk).'],
      ['API Keys', 'Manage scoped application credentials', 'Included', 'CrunchWebServices', 'PARTIALLY_LIVE', 'SHA-256 hashed scoped keys implemented (/api/console/api-keys); persistence requires database keys.'],
      ['Secrets Manager', 'AES-256-GCM encrypted environment secrets', '₹29.75/secret-mo (+18% GST: ₹35.10)', 'CWS Secrets Vault', 'BLOCKED', 'Implemented (/api/platform); fails closed unless 64-hex CWS_SECRETS_ENCRYPTION_KEY is configured.'],
      ['Web Application Firewall', 'Managed OWASP rulesets', '₹2.72/hr (+18% GST: ₹3.21)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No WAF provider API integrated.'],
      ['Key Management Service', 'Managed encryption keys for cloud data', '₹2.72/hr (+18% GST: ₹3.21)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No KMS provider API integrated.'],
    ], 10),
  },
  {
    id: 'serverless-functions',
    name: 'Serverless Functions',
    icon: 'Zap',
    blurb: 'Webhook/HTTP function invocation proxy with SSRF protection.',
    items: expand([
      ['Crunch Functions', 'Register & invoke existing public HTTPS function endpoints', '₹0.000510/invocation (+18% GST)', 'CWS Runtime Proxy', 'PARTIALLY_LIVE', 'Proxies caller-supplied HTTPS endpoints; does not deploy/host serverless code yet.'],
      ['Serverless Containers', 'Scale-to-zero container runtime', '₹0.000510/vCPU-s (+18% GST)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No container runtime provider integrated.'],
      ['Scheduled Functions', 'Run functions on a managed schedule', '₹0.000510/invocation (+18% GST)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No cron scheduler for customer functions.'],
      ['Event Triggers', 'Invoke functions from platform events', '₹0.000510/invocation (+18% GST)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No event trigger/delivery worker implemented.'],
    ], 8),
  },
  {
    id: 'monitoring',
    name: 'Monitoring (Logs/Metrics/Alerts)',
    icon: 'Activity',
    blurb: 'Public HTTP uptime probes and provider connectivity checks.',
    items: expand([
      ['Metrics & Alerts', 'Prometheus-compatible metrics and alert rules', '₹2.55/hr (+18% GST: ₹3.01)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No metrics ingestion or alerting engine implemented.'],
      ['Log Explorer', 'Search and retain structured application logs', '₹1.36/GB (+18% GST: ₹1.60)', 'CrunchWebServices', 'NOT_AVAILABLE', 'Persisted audit events are available via Activity Logs; live VM stdout streaming is not exposed by provider APIs.'],
      ['Uptime Probes', 'HTTP/TCP checks from control plane', '₹0.68/probe (+18% GST: ₹0.80)', 'CWS Monitoring', 'PARTIALLY_LIVE', 'Single-region SSRF-safe HTTP GET probe implemented (/api/platform); no scheduled background checks.'],
      ['Tracing (OTel)', 'OpenTelemetry distributed traces', '₹1.36/GB (+18% GST: ₹1.60)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No OTel collector integrated.'],
      ['Incident Alerts', 'Route critical alerts to your team', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'No alert routing worker implemented.'],
    ], 11),
  },
  {
    id: 'load-balancing',
    name: 'Load Balancing',
    icon: 'Network',
    blurb: 'Traffic distribution services on CWS Edge.',
    items: expand([
      ['L4 Load Balancer', 'TCP and UDP traffic distribution', '₹4.08/hr (+18% GST: ₹4.81)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No L4 load balancer provider integrated.'],
      ['L7 Load Balancer', 'HTTP routing with host and path rules', '₹4.08/hr (+18% GST: ₹4.81)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No L7 load balancer provider integrated.'],
      ['Global Load Balancer', 'Route requests across regions', '₹4.08/hr (+18% GST: ₹4.81)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No global load balancer provider integrated.'],
      ['Health Checks', 'Active endpoint health monitoring', '₹0.42/probe-mo (+18% GST: ₹0.50)', 'CWS Monitoring', 'PARTIALLY_LIVE', 'Manual probe checks only via /api/platform.'],
    ], 7),
  },
  {
    id: 'devops',
    name: 'DevOps (CI/CD & Registry)',
    icon: 'Workflow',
    blurb: 'CI/CD, OCI registry, and managed Kubernetes.',
    items: expand([
      ['CI/CD Runners', 'Ephemeral build and test runners', '₹10.37/hr (+18% GST: ₹12.24)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No build runner orchestration implemented.'],
      ['Container Registry', 'Private OCI image registry with scanning', '₹3.82/GB-mo (+18% GST: ₹4.51)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No OCI registry provider integrated.'],
      ['Crunch Kubernetes Engine', 'Managed Kubernetes control plane', '₹12.75/hr (+18% GST: ₹15.04)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No Kubernetes cluster API adapter implemented yet.'],
      ['Managed Node Pools', 'Autoscaling Kubernetes worker nodes', '₹10.37/hr (+18% GST: ₹12.24)', 'CrunchWebServices', 'NOT_AVAILABLE', 'Requires Kubernetes engine adapter.'],
      ['Deployment Pipelines', 'Build, test, and deploy automation', '₹1.53/build (+18% GST: ₹1.81)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No pipeline engine implemented.'],
      ['K8s Autopilot', 'Automated pod scaling with HPA and KEDA', '₹10.37/hr (+18% GST: ₹12.24)', 'CrunchWebServices', 'NOT_AVAILABLE', 'Requires Kubernetes engine adapter.'],
    ], 11),
  },
  {
    id: 'ai-ml',
    name: 'AI/ML',
    icon: 'Sparkles',
    blurb: 'Token-metered LLM chat inference and live model catalog on CWS AI Inference.',
    items: expand([
      ['Llama 3.3 70B', 'Open model for chat and reasoning', '₹102.00/1M tok (+18% GST: ₹120.36)', 'CWS AI Inference', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires AI inference API key.'],
      ['DeepSeek V3', 'Efficient coding and reasoning model', '₹80.75/1M tok (+18% GST: ₹95.28)', 'CWS AI Inference', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires AI inference API key.'],
      ['Qwen 2.5 72B', 'Multilingual reasoning model', '₹93.50/1M tok (+18% GST: ₹110.33)', 'CWS AI Inference', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires AI inference API key.'],
      ['Mistral Small', 'Fast general-purpose language model', '₹55.25/1M tok (+18% GST: ₹65.19)', 'CWS AI Inference', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires AI inference API key.'],
      ['Embeddings API', 'Text embeddings for retrieval pipelines', '₹15.30/1M tokens (+18% GST: ₹18.05)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No /api/embeddings route implemented.'],
      ['Fine-Tuning Jobs', 'LoRA fine-tuning jobs on your data', '₹429.55/hr (+18% GST: ₹506.86)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No fine-tuning job scheduler implemented.'],
      ['Model Endpoints', 'Managed, autoscaling model inference', '₹111.36/hr (+18% GST: ₹131.41)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No custom model hosting adapter implemented.'],
    ], 12),
  },
  {
    id: 'analytics',
    name: 'Analytics',
    icon: 'BarChart3',
    blurb: 'Warehousing, OLAP, and event analytics.',
    items: expand([
      ['Crunch ClickHouse', 'Real-time OLAP warehouse', '₹12.75/hr (+18% GST: ₹15.04)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No ClickHouse provider integrated.'],
      ['Event Ingest API', 'Collect and process application events', '₹0.59/1M evts (+18% GST: ₹0.70)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No event ingestion pipeline implemented.'],
      ['Log Analytics', 'Query structured logs with SQL', '₹1.36/GB (+18% GST: ₹1.60)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No log analytics engine integrated.'],
      ['Scheduled Reports', 'Automated recurring data rollups', '₹12.75/hr (+18% GST: ₹15.04)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No scheduled report runner implemented.'],
      ['Business Dashboards', 'Share analytics dashboards with your team', '₹272.00/workspace-mo (+18% GST: ₹320.96)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No BI dashboard builder implemented.'],
    ], 9),
  },
  {
    id: 'messaging',
    name: 'Messaging (Queue/Email)',
    icon: 'Mail',
    blurb: 'Transactional email delivery on CWS Messaging.',
    items: expand([
      ['Crunch Kafka', 'Managed Kafka event streaming', '₹11.90/hr (+18% GST: ₹14.04)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No Kafka provider integrated.'],
      ['Message Queue', 'SQS-compatible managed queues', '₹0.42/1M req (+18% GST: ₹0.50)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No queue provider integrated.'],
      ['Transactional Email', 'API-based transactional email delivery', '₹7.31/1K msgs (+18% GST: ₹8.63)', 'CWS Transactional Email', 'BLOCKED', 'Adapter built (/api/email); requires email API key and verified sender domain.'],
      ['Webhook Gateway', 'Retrying signed webhook delivery', '₹0.42/1M req (+18% GST: ₹0.50)', 'CrunchWebServices', 'NOT_AVAILABLE', 'Webhook registration stored only; delivery_enabled is false (no worker).'],
    ], 8),
  },
  {
    id: 'api-management',
    name: 'API Management (Gateway/Rate Limits)',
    icon: 'Route',
    blurb: 'API gateway and traffic management.',
    items: expand([
      ['API Gateway', 'Managed request routing and API stages', '₹73.10/1M req (+18% GST: ₹86.26)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No customer API gateway runtime implemented.'],
      ['Rate Limits', 'Per-key and per-route request policies', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'Sliding-window rate limiter active on AI and payment routes; distributed Redis rate limiter not configured yet.'],
      ['API Authentication', 'JWT and API key validation policies', 'Included', 'CrunchWebServices', 'PARTIALLY_LIVE', 'Internal API key bearer auth implemented for CWS API routes.'],
      ['API Analytics', 'Latency, traffic, and error dashboards', '₹1.36/GB (+18% GST: ₹1.60)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No API analytics backend implemented.'],
    ], 8),
  },
  {
    id: 'billing',
    name: 'Billing (Wallet/Usage/Invoices)',
    icon: 'Wallet',
    blurb: 'Prepaid wallet, Razorpay checkout, GST invoices, and usage metering.',
    items: expand([
      ['Prepaid Wallet', 'Add funds and track your available balance', 'Included', 'CWS Billing', 'BLOCKED', 'Razorpay order, verify, and webhook (/api/payment/razorpay-webhook) built; requires live payment gateway keys and database service role.'],
      ['Usage Metering', 'Review verified resource usage and wallet deductions', 'Included', 'CWS Billing', 'BLOCKED', 'Idempotent hourly and catch-up metering (/api/billing/meter) built strictly for provisioned provider resources; requires CRON_SECRET and SQL migrations.'],
      ['Invoices', 'Download 18% GST tax invoices and statements', 'Included', 'CWS Billing', 'BLOCKED', 'Monthly 18% GST invoice API (/api/billing/invoices), ledger reconciliation, and PDF export (jsPDF) built in console.'],
      ['Budget Alerts', 'Notifications for wallet and usage thresholds', 'Included', 'CWS Billing', 'BLOCKED', 'Threshold tracking API (/api/console/budgets) and UI (/console/operations) built; requires SQL migration and alert worker.'],
      ['Cost Explorer', 'Break down spend by service and time period', 'Included', 'CWS Billing', 'PARTIALLY_LIVE', 'Reads usage transactions from /api/platform?view=costs and reconciliation from /api/billing/invoices.'],
    ], 10),
  },
  {
    id: 'user-management',
    name: 'User Management (Teams & Roles)',
    icon: 'Users',
    blurb: 'Authentication via Supabase Auth (Google, GitHub, LinkedIn, Email); org invites upcoming.',
    items: expand([
      ['Teams', 'Group members into project teams', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'Team invites and org RBAC are not enabled.'],
      ['Organization Roles', 'Assign owner, admin, and developer access', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'Single-account scoping only.'],
      ['Project Membership', 'Control access to individual projects', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'Single-account multi-project CRUD built (/api/console/projects, /console/operations); multi-user org RBAC not enabled yet.'],
      ['Single Sign-On', 'Centralize sign-in for your organization', '₹2,720.00/org-mo (+18% GST: ₹3,209.60)', 'CWS Identity', 'BLOCKED', 'Requires enterprise SSO provider configuration.'],
    ], 7),
  },
  {
    id: 'disaster-recovery',
    name: 'Disaster Recovery (Snapshots/Backups)',
    icon: 'RefreshCw',
    blurb: 'Snapshots, automated backups, and cross-region DR.',
    items: expand([
      ['Backup Snapshots', 'Point-in-time VM snapshots', '₹3.82/GB-mo (+18% GST: ₹4.51)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No snapshot API adapter implemented.'],
      ['Database Backups', 'Automated database backup retention', '₹3.82/GB-mo (+18% GST: ₹4.51)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No automated backup management API.'],
      ['Cross-Region Copy', 'Replicate backup data to another region', '₹3.82/GB-mo (+18% GST: ₹4.51)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No replication pipeline implemented.'],
      ['Recovery Plans', 'Document and test workload restoration', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'No DR orchestration implemented.'],
    ], 8),
  },
  {
    id: 'support',
    name: 'Support (Tickets/Docs/Status)',
    icon: 'LifeBuoy',
    blurb: 'Live provider status checks and support ticket workflow.',
    items: expand([
      ['Support Tickets', 'Create and track technical support requests', 'Included', 'CWS Support', 'BLOCKED', 'Ticket API (/api/console/tickets) and UI (/console/operations) built; requires SQL migration and triage workflow.'],
      ['Knowledge Base', 'Browse product guides and troubleshooting docs', 'Included', 'CrunchWebServices', 'PARTIALLY_LIVE', 'Free Academy courses available when courses table is seeded.'],
      ['System Status', 'Review live service connectivity checks', 'Included', 'CrunchWebServices', 'PARTIALLY_LIVE', 'Live probes at /api/health-check and /status.'],
      ['Service Announcements', 'See planned maintenance and releases', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'No announcements backend implemented.'],
    ], 8),
  },
  {
    id: 'developer-experience',
    name: 'Developer Experience (SDK/CLI/Keys)',
    icon: 'Code',
    blurb: 'Native CLI, API key management, and SSH public key registry.',
    items: expand([
      ['Crunch CLI', 'Manage cloud resources from your terminal', 'Included', 'CrunchWebServices', 'PARTIALLY_LIVE', 'CLI exists in tools/cws-cli; requires live API deployment to execute real operations.'],
      ['TypeScript SDK', 'Integrate platform APIs in TypeScript', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'No published TypeScript SDK package.'],
      ['Python SDK', 'Integrate platform APIs in Python', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'No published Python SDK package.'],
      ['Developer API Keys', 'Manage credentials for developer tooling', 'Included', 'CrunchWebServices', 'PARTIALLY_LIVE', 'SHA-256 hashed scoped API keys implemented (/api/console/api-keys).'],
    ], 7),
  },
  {
    id: 'governance',
    name: 'Governance (Audit/Compliance)',
    icon: 'ClipboardCheck',
    blurb: 'Account activity audit logs and governance policies.',
    items: expand([
      ['Audit Logs', 'Review account activity and change history', '₹3.82/GB-mo (+18% GST: ₹4.51)', 'CrunchWebServices', 'PARTIALLY_LIVE', 'Audit log read/write implemented (/api/console/audit); persistence requires database keys.'],
      ['Compliance Center', 'Track compliance posture and evidence', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'No compliance evidence engine implemented.'],
      ['Policy Center', 'Review organization-wide configuration policies', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'No policy enforcement engine implemented.'],
      ['Access Reviews', 'Audit users and assigned privileges', 'Included', 'CrunchWebServices', 'NOT_AVAILABLE', 'No multi-user access review workflow implemented.'],
    ], 7),
  },
  {
    id: 'marketplace',
    name: '1-Click Marketplace Templates',
    icon: 'Store',
    blurb: 'Repeatable multi-service deployment templates.',
    items: expand([
      ['WordPress Starter', 'Deploy a web stack with managed database', '₹12.32/hr (+18% GST: ₹14.54)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Private Git Service', 'Self-hosted source control starter stack', '₹12.32/hr (+18% GST: ₹14.54)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Kubernetes Starter', 'Deploy a managed cluster with sample app', '₹12.32/hr (+18% GST: ₹14.54)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No Kubernetes provider integrated.'],
      ['AI Chat Starter', 'Launch a chat application with model access', '₹12.32/hr (+18% GST: ₹14.54)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Data Warehouse Starter', 'Provision an analytics-ready data stack', '₹12.32/hr (+18% GST: ₹14.54)', 'CrunchWebServices', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
    ], 5),
  },
];

export const TOTAL_SERVICES = SERVICE_CATEGORIES.reduce((sum, category) => sum + category.items.length, 0);

const CATEGORY_ROUTE_MAP: Record<string, string> = {
  compute: '/console/compute',
  storage: '/console/storage',
  database: '/console/database',
  networking: '/console/cdn',
  'load-balancing': '/console/cdn',
  'ai-ml': '/console/ai',
  messaging: '/console/messaging',
  'serverless-functions': '/console/platform',
  'api-management': '/console/platform',
  monitoring: '/console/platform',
  billing: '/console/billing',
  security: '/console/settings',
  'user-management': '/console/settings',
  governance: '/console/settings',
  support: '/console/operations',
  'developer-experience': '/console/connect',
};

export function getCategoryConsoleHref(categoryId: string): string {
  return CATEGORY_ROUTE_MAP[categoryId] || `/console/modules/${encodeURIComponent(categoryId)}`;
}

export function getServiceConsoleHref(categoryId: string, serviceName: string): string {
  const base = getCategoryConsoleHref(categoryId);
  const slug = serviceSlug(serviceName);
  return `${base}?service=${encodeURIComponent(slug)}&category=${encodeURIComponent(categoryId)}`;
}
