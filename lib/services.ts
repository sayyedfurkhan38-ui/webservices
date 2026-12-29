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
    items.push({
      name: `${base[0]} ${variant}`,
      desc: `${variant} pricing/deployment variant for ${base[0].toLowerCase()} — ${base[1].toLowerCase()}`,
      price: base[2],
      provider: base[3],
      readiness: base[4] === 'PARTIALLY_LIVE' ? 'NOT_AVAILABLE' : base[4],
      isVariant: true,
      note: `Synthetic catalog variant (${variant}); not a separate provider product.`,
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
    blurb: 'Virtual machines and GPU instances mapped to E2E Networks API.',
    items: expand([
      ['Crunch vSeries VM', '4-vCPU general purpose virtual machines', '₹6.50/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E_API_KEY, E2E_API_TOKEN, E2E_PROJECT_ID and live plan mapping verification.'],
      ['Crunch cSeries VM', 'Compute-optimized for web servers and CI', '₹1.20/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E credentials and verified plan slug.'],
      ['Crunch mSeries VM', 'Memory-optimized virtual machines', '₹2.40/hr', 'E2E Networks', 'BLOCKED', 'No separate mSeries plan mapping implemented yet.'],
      ['NVIDIA L4 24GB', 'Efficient inference and graphics workloads', '₹85/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E credentials and region capacity check.'],
      ['NVIDIA H100 80GB Spot', 'SXM, NVLink, CUDA 12 — interruptible hourly capacity', '₹149/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E credentials and spot availability verification.'],
      ['NVIDIA H100 80GB On-Demand', 'SXM, NVLink, CUDA 12 — on-demand hourly capacity', '₹499/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E credentials and quota verification.'],
      ['NVIDIA A100 80GB', 'Training and large-batch inference', '₹28/hr', 'E2E Networks', 'BLOCKED', 'Requires E2E credentials and verified pricing/capacity.'],
      ['NVIDIA L40S', 'Inference and rendering workhorse', '₹12/hr', 'E2E Networks', 'BLOCKED', 'Requires E2E credentials and verified pricing/capacity.'],
      ['Bare Metal Dedicated', 'Single-tenant physical servers', '₹180/hr', 'None', 'NOT_AVAILABLE', 'No bare-metal provisioning adapter implemented.'],
    ], 17),
  },
  {
    id: 'storage',
    name: 'Storage',
    icon: 'HardDrive',
    blurb: 'S3-compatible object storage backed by Cloudflare R2.',
    items: expand([
      ['Crunch Object Storage', 'First 10 GB of S3-compatible storage included; then ₹2.10/GB-mo; ₹0 S3 egress', 'Free Tier: 10 GB, then ₹2.10/GB-mo', 'Cloudflare R2', 'BLOCKED', 'Bucket & object adapter built (/api/storage, /api/storage/objects); requires CLOUDFLARE_ACCOUNT_ID and R2 credentials.'],
      ['Archive Tier', 'Infrequently accessed S3-compatible storage', '₹2.10/GB-mo', 'Cloudflare R2 (InfrequentAccess)', 'BLOCKED', 'Requires CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN with R2 Write permission.'],
      ['Volume Blocks', 'NVMe block volumes for compute instances', '₹1.1/GB-mo', 'None', 'NOT_AVAILABLE', 'No block volume API adapter implemented.'],
      ['Shared File Storage', 'Managed shared file systems for workloads', '₹2.2/GB-mo', 'None', 'NOT_AVAILABLE', 'No NFS/shared filesystem provider integrated.'],
      ['Egress Traffic', 'Outbound data transfer from S3-compatible storage', 'Free Tier', 'Cloudflare R2', 'BLOCKED', 'Depends on Cloudflare R2 account configuration; no metering sync yet.'],
    ], 11),
  },
  {
    id: 'database',
    name: 'Database',
    icon: 'Database',
    blurb: 'Managed PostgreSQL (Neon) and Redis (Upstash).',
    items: expand([
      ['Crunch Postgres', 'Managed PostgreSQL with automated provisioning', '₹4.90/hr', 'Neon', 'BLOCKED', 'Adapter built (/api/database); requires NEON_API_KEY and live test.'],
      ['Crunch MySQL', 'Managed MySQL 8 with read replicas', '₹4.90/hr', 'None', 'NOT_AVAILABLE', 'Neon supports PostgreSQL only. Rejected by /api/database with 400.'],
      ['Crunch Redis', 'TLS Redis cache backed by Upstash', '₹4.90/hr', 'Upstash Redis', 'BLOCKED', 'Adapter built (/api/cache); requires UPSTASH_EMAIL and UPSTASH_API_KEY.'],
      ['Vector Search', 'pgvector-powered similarity search on Neon PostgreSQL', '₹4.90/hr', 'Neon (pgvector)', 'BLOCKED', 'Creates Neon PostgreSQL project; user must run CREATE EXTENSION vector;.'],
      ['Document Database', 'Managed document storage and queries', '₹4.90/hr', 'None', 'NOT_AVAILABLE', 'No MongoDB/document DB provider integrated.'],
      ['DB Backups PITR', 'Point-in-time recovery for managed databases', '₹1.55/GB-mo', 'Neon (branching only)', 'NOT_AVAILABLE', 'Neon database branching API & console UI added (/api/database/branches, /console/database); automated PITR timestamp restore is not implemented yet.'],
    ], 13),
  },
  {
    id: 'networking',
    name: 'Networking',
    icon: 'Globe',
    blurb: 'Global CDN pull zones via Bunny.net.',
    items: expand([
      ['Crunch Global CDN', 'Anycast content delivery across global PoPs', '₹3.90/GB', 'Bunny.net', 'BLOCKED', 'Create/list/inspect/purge/hostname/SSL/config/delete built (/api/cdn); requires BUNNY_API_KEY and live test.'],
      ['Private Network', 'Private network peering across regions', '₹1.20/hr', 'None', 'NOT_AVAILABLE', 'No VPC/peering provider adapter implemented.'],
      ['DNS Management', 'Managed DNS with fast propagation', '₹150/zone-mo', 'Cloudflare DNS', 'BLOCKED', 'Zones & A/AAAA/CNAME/TXT/MX/NS CRUD API (/api/networking/dns) and UI panel (/console/cdn) built; requires CLOUDFLARE_API_TOKEN (Zone DNS Edit) and live test.'],
      ['DDoS Shield', 'Network-layer attack mitigation', '₹2.50/hr', 'None', 'NOT_AVAILABLE', 'No DDoS configuration API implemented.'],
      ['Wildcard TLS', 'Managed certificates with automatic renewal', '₹99/domain-mo', 'Bunny.net (per-hostname SSL only)', 'NOT_AVAILABLE', 'Per-hostname free SSL added via /api/cdn (enable_ssl); wildcard DNS-01 cert issuance not implemented.'],
    ], 10),
  },
  {
    id: 'security',
    name: 'Security (IAM/MFA/API Keys)',
    icon: 'ShieldCheck',
    blurb: 'Account API keys, scoped IAM records, and encrypted secrets vault.',
    items: expand([
      ['IAM & Policies', 'Fine-grained user and service roles', 'Included', 'Supabase (internal)', 'PARTIALLY_LIVE', 'Role scope records stored in Supabase/memory; not enforced as multi-user org RBAC yet.'],
      ['Multi-Factor Authentication', 'Add a second factor to account sign-in', 'Included', 'Clerk', 'BLOCKED', 'Delegated to Clerk; requires CLERK_SECRET_KEY and NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY.'],
      ['API Keys', 'Manage scoped application credentials', 'Included', 'Supabase (internal)', 'PARTIALLY_LIVE', 'SHA-256 hashed scoped keys implemented (/api/console/api-keys); persistence requires Supabase keys.'],
      ['Secrets Manager', 'AES-256-GCM encrypted environment secrets', '₹2.00/secret-mo', 'Internal AES-256-GCM vault', 'BLOCKED', 'Implemented (/api/platform); fails closed unless 64-hex CWS_SECRETS_ENCRYPTION_KEY is configured.'],
      ['Web Application Firewall', 'Managed OWASP rulesets', '₹1/hr', 'None', 'NOT_AVAILABLE', 'No WAF provider API integrated.'],
      ['Key Management Service', 'Managed encryption keys for cloud data', '₹1.50/key-hr', 'None', 'NOT_AVAILABLE', 'No KMS provider API integrated.'],
    ], 10),
  },
  {
    id: 'serverless-functions',
    name: 'Serverless Functions',
    icon: 'Zap',
    blurb: 'Webhook/HTTP function invocation proxy with SSRF protection.',
    items: expand([
      ['Crunch Functions', 'Register & invoke existing public HTTPS function endpoints', '₹0.00018/invocation', 'Internal HTTPS proxy', 'PARTIALLY_LIVE', 'Only proxies caller-supplied HTTPS endpoints; does NOT deploy/host serverless code.'],
      ['Serverless Containers', 'Scale-to-zero container runtime', '₹0.00015/vCPU-s', 'None', 'NOT_AVAILABLE', 'No container runtime provider integrated.'],
      ['Scheduled Functions', 'Run functions on a managed schedule', '₹0.00018/invocation', 'None', 'NOT_AVAILABLE', 'No cron scheduler for customer functions.'],
      ['Event Triggers', 'Invoke functions from platform events', '₹0.1/M events', 'None', 'NOT_AVAILABLE', 'No event trigger/delivery worker implemented.'],
    ], 8),
  },
  {
    id: 'monitoring',
    name: 'Monitoring (Logs/Metrics/Alerts)',
    icon: 'Activity',
    blurb: 'Public HTTP uptime probes and provider connectivity checks.',
    items: expand([
      ['Metrics & Alerts', 'Prometheus-compatible metrics and alert rules', '₹0.8/hr', 'None', 'NOT_AVAILABLE', 'No metrics ingestion or alerting engine implemented.'],
      ['Log Explorer', 'Search and retain structured application logs', '₹0.4/GB', 'None', 'NOT_AVAILABLE', 'Real persisted audit events are available via Activity Logs; live VM/container stdout streaming is not exposed by provider APIs.'],
      ['Uptime Probes', 'HTTP/TCP checks from control plane', '₹0.2/probe', 'Internal HTTP probe', 'PARTIALLY_LIVE', 'Single-region SSRF-safe HTTP GET probe implemented (/api/platform); no scheduled background checks.'],
      ['Tracing (OTel)', 'OpenTelemetry distributed traces', '₹0.5/GB', 'None', 'NOT_AVAILABLE', 'No OTel collector integrated.'],
      ['Incident Alerts', 'Route critical alerts to your team', 'Included', 'None', 'NOT_AVAILABLE', 'No alert routing worker implemented.'],
    ], 11),
  },
  {
    id: 'load-balancing',
    name: 'Load Balancing',
    icon: 'Network',
    blurb: 'Traffic distribution services (not yet backed by a provider).',
    items: expand([
      ['L4 Load Balancer', 'TCP and UDP traffic distribution', '₹1.2/hr', 'None', 'NOT_AVAILABLE', 'No L4 load balancer provider integrated.'],
      ['L7 Load Balancer', 'HTTP routing with host and path rules', '₹1.5/hr', 'None', 'NOT_AVAILABLE', 'No L7 load balancer provider integrated.'],
      ['Global Load Balancer', 'Route requests across regions', '₹2.5/hr', 'None', 'NOT_AVAILABLE', 'No global load balancer provider integrated.'],
      ['Health Checks', 'Active endpoint health monitoring', '₹0.10/probe-mo', 'Internal HTTP probe', 'PARTIALLY_LIVE', 'Manual probe checks only via /api/platform.'],
    ], 7),
  },
  {
    id: 'devops',
    name: 'DevOps (CI/CD & Registry)',
    icon: 'Workflow',
    blurb: 'CI/CD, OCI registry, and managed Kubernetes (not yet integrated).',
    items: expand([
      ['CI/CD Runners', 'Ephemeral build and test runners', '₹1.20/hr', 'None', 'NOT_AVAILABLE', 'No build runner orchestration implemented.'],
      ['Container Registry', 'Private OCI image registry with scanning', '₹0.8/GB-mo', 'None', 'NOT_AVAILABLE', 'No OCI registry provider integrated.'],
      ['Crunch Kubernetes Engine', 'Managed Kubernetes control plane', '₹7.50/hr', 'None', 'NOT_AVAILABLE', 'No Kubernetes cluster API adapter implemented yet.'],
      ['Managed Node Pools', 'Autoscaling Kubernetes worker nodes', '₹1.20/hr', 'None', 'NOT_AVAILABLE', 'Requires Kubernetes engine adapter.'],
      ['Deployment Pipelines', 'Build, test, and deploy automation', '₹0.5/build', 'None', 'NOT_AVAILABLE', 'No pipeline engine implemented.'],
      ['K8s Autopilot', 'Automated pod scaling with HPA and KEDA', '₹2/hr', 'None', 'NOT_AVAILABLE', 'Requires Kubernetes engine adapter.'],
    ], 11),
  },
  {
    id: 'ai-ml',
    name: 'AI/ML',
    icon: 'Sparkles',
    blurb: 'Token-metered LLM chat inference and live model catalog (/api/ai/models) via OpenRouter.',
    items: expand([
      ['Llama 3.3 70B', 'Open model for chat and reasoning', '₹79.20/1M input · ₹105.60/1M output tokens', 'OpenRouter', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires OPENROUTER_API_KEY.'],
      ['DeepSeek V3', 'Efficient coding and reasoning model', '₹30.80/1M input · ₹79.20/1M output tokens', 'OpenRouter', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires OPENROUTER_API_KEY.'],
      ['Qwen 2.5 72B', 'Multilingual reasoning model', '₹61.60/1M input · ₹79.20/1M output tokens', 'OpenRouter', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires OPENROUTER_API_KEY.'],
      ['Mistral Small', 'Fast general-purpose language model', '₹26.40/1M input · ₹44.00/1M output tokens', 'OpenRouter', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires OPENROUTER_API_KEY.'],
      ['Embeddings API', 'Text embeddings for retrieval pipelines', '₹8.80/1M tokens', 'None', 'NOT_AVAILABLE', 'No /api/embeddings route implemented.'],
      ['Fine-Tuning Jobs', 'LoRA fine-tuning jobs on your data', '₹235/hr', 'None', 'NOT_AVAILABLE', 'No fine-tuning job scheduler implemented.'],
      ['Model Endpoints', 'Managed, autoscaling model inference', '₹1.2/hr', 'None', 'NOT_AVAILABLE', 'No custom model hosting adapter implemented.'],
    ], 12),
  },
  {
    id: 'analytics',
    name: 'Analytics',
    icon: 'BarChart3',
    blurb: 'Warehousing, OLAP, and event analytics (not yet integrated).',
    items: expand([
      ['Crunch ClickHouse', 'Real-time OLAP warehouse', '₹6/hr', 'None', 'NOT_AVAILABLE', 'No ClickHouse provider integrated.'],
      ['Event Ingest API', 'Collect and process application events', '₹0.2/M evts', 'None', 'NOT_AVAILABLE', 'No event ingestion pipeline implemented.'],
      ['Log Analytics', 'Query structured logs with SQL', '₹0.4/GB', 'None', 'NOT_AVAILABLE', 'No log analytics engine integrated.'],
      ['Scheduled Reports', 'Automated recurring data rollups', '₹1.2/hr', 'None', 'NOT_AVAILABLE', 'No scheduled report runner implemented.'],
      ['Business Dashboards', 'Share analytics dashboards with your team', '₹99/workspace-mo', 'None', 'NOT_AVAILABLE', 'No BI dashboard builder implemented.'],
    ], 9),
  },
  {
    id: 'messaging',
    name: 'Messaging (Queue/Email)',
    icon: 'Mail',
    blurb: 'Transactional email via Resend; queues and Kafka not yet integrated.',
    items: expand([
      ['Crunch Kafka', 'Managed Kafka event streaming', '₹5/hr', 'None', 'NOT_AVAILABLE', 'No Kafka provider integrated.'],
      ['Message Queue', 'SQS-compatible managed queues', '₹0.1/M req', 'None', 'NOT_AVAILABLE', 'No queue provider integrated.'],
      ['Transactional Email', 'API-based transactional email delivery', '₹0.8/1K', 'Resend', 'BLOCKED', 'Adapter built (/api/email); requires RESEND_API_KEY and RESEND_FROM_EMAIL.'],
      ['Webhook Gateway', 'Retrying signed webhook delivery', '₹0.1/M req', 'None', 'NOT_AVAILABLE', 'Webhook registration stored only; delivery_enabled is false (no worker).'],
    ], 8),
  },
  {
    id: 'api-management',
    name: 'API Management (Gateway/Rate Limits)',
    icon: 'Route',
    blurb: 'API gateway and traffic management (not yet integrated).',
    items: expand([
      ['API Gateway', 'Managed request routing and API stages', '₹0.2/M req', 'None', 'NOT_AVAILABLE', 'No customer API gateway runtime implemented.'],
      ['Rate Limits', 'Per-key and per-route request policies', 'Included', 'Internal in-memory', 'NOT_AVAILABLE', 'Sliding-window rate limiter active on AI and payment routes (lib/rateLimit.ts); distributed Redis rate limiter not configured yet.'],
      ['API Authentication', 'JWT and API key validation policies', 'Included', 'Supabase (internal)', 'PARTIALLY_LIVE', 'Internal API key bearer auth implemented for CWS API routes.'],
      ['API Analytics', 'Latency, traffic, and error dashboards', '₹0.4/GB', 'None', 'NOT_AVAILABLE', 'No API analytics backend implemented.'],
    ], 8),
  },
  {
    id: 'billing',
    name: 'Billing (Wallet/Usage/Invoices)',
    icon: 'Wallet',
    blurb: 'Prepaid wallet, Razorpay checkout, and hourly metering RPCs.',
    items: expand([
      ['Prepaid Wallet', 'Add funds and track your available balance', 'Included', 'Supabase + Razorpay', 'BLOCKED', 'Razorpay order, verify, and webhook (/api/payment/razorpay-webhook) built; requires Razorpay keys, RAZORPAY_WEBHOOK_SECRET, and Supabase service role.'],
      ['Usage Metering', 'Review service usage and wallet deductions', 'Included', 'Supabase RPC', 'BLOCKED', 'Idempotent hourly metering (/api/billing/meter) built; requires CRON_SECRET and Supabase migrations applied in prod.'],
      ['Invoices', 'Download billing statements and receipts', 'Included', 'Supabase (internal)', 'BLOCKED', 'Monthly GST invoice API (/api/billing/invoices), ledger reconciliation, and PDF export (jsPDF) built in console; requires 20261228100000 migration and live test.'],
      ['Budget Alerts', 'Notifications for wallet and usage thresholds', 'Included', 'Supabase (internal)', 'BLOCKED', 'Threshold tracking API (/api/console/budgets) and UI (/console/operations) built; requires 20261228140000 migration and email alert worker.'],
      ['Cost Explorer', 'Break down spend by service and time period', 'Included', 'Supabase (internal)', 'PARTIALLY_LIVE', 'Reads usage transactions from /api/platform?view=costs and reconciliation from /api/billing/invoices.'],
    ], 10),
  },
  {
    id: 'user-management',
    name: 'User Management (Teams & Roles)',
    icon: 'Users',
    blurb: 'Authentication via Clerk; multi-user org invites not yet enabled.',
    items: expand([
      ['Teams', 'Group members into project teams', 'Included', 'None', 'NOT_AVAILABLE', 'Team invites and org RBAC are not enabled.'],
      ['Organization Roles', 'Assign owner, admin, and developer access', 'Included', 'None', 'NOT_AVAILABLE', 'Single-account scoping only.'],
      ['Project Membership', 'Control access to individual projects', 'Included', 'Supabase (internal)', 'NOT_AVAILABLE', 'Single-account multi-project CRUD built (/api/console/projects, /console/operations); multi-user org member invites/RBAC not enabled yet.'],
      ['Single Sign-On', 'Centralize sign-in for your organization', '₹1,500/org-mo', 'Clerk', 'BLOCKED', 'Requires Clerk enterprise SSO configuration.'],
    ], 7),
  },
  {
    id: 'disaster-recovery',
    name: 'Disaster Recovery (Snapshots/Backups)',
    icon: 'RefreshCw',
    blurb: 'Snapshots, automated backups, and cross-region DR (not yet integrated).',
    items: expand([
      ['Backup Snapshots', 'Point-in-time VM snapshots', '₹0.5/GB-mo', 'None', 'NOT_AVAILABLE', 'No E2E snapshot API adapter implemented.'],
      ['Database Backups', 'Automated database backup retention', '₹2.10/GB-mo', 'None', 'NOT_AVAILABLE', 'No automated backup management API.'],
      ['Cross-Region Copy', 'Replicate backup data to another region', '₹1.1/GB-mo', 'None', 'NOT_AVAILABLE', 'No replication pipeline implemented.'],
      ['Recovery Plans', 'Document and test workload restoration', 'Included', 'None', 'NOT_AVAILABLE', 'No DR orchestration implemented.'],
    ], 8),
  },
  {
    id: 'support',
    name: 'Support (Tickets/Docs/Status)',
    icon: 'LifeBuoy',
    blurb: 'Live provider status checks and contact workflow.',
    items: expand([
      ['Support Tickets', 'Create and track technical support requests', 'Included', 'Supabase (internal)', 'BLOCKED', 'Ticket API (/api/console/tickets) and UI (/console/operations) built; requires 20261228140000 migration and agent triage workflow.'],
      ['Knowledge Base', 'Browse product guides and troubleshooting docs', 'Included', 'Internal static', 'PARTIALLY_LIVE', 'Free Academy courses available when Supabase courses table is seeded.'],
      ['System Status', 'Review live provider connectivity checks', 'Included', 'Internal health check', 'PARTIALLY_LIVE', 'Live probes at /api/health-check and /status.'],
      ['Service Announcements', 'See planned maintenance and releases', 'Included', 'None', 'NOT_AVAILABLE', 'No announcements backend implemented.'],
    ], 8),
  },
  {
    id: 'developer-experience',
    name: 'Developer Experience (SDK/CLI/Keys)',
    icon: 'Code',
    blurb: 'Native CLI, API key management, and SSH public key registry.',
    items: expand([
      ['Crunch CLI', 'Manage cloud resources from your terminal', 'Included', 'Internal (tools/cws-cli)', 'PARTIALLY_LIVE', 'CLI exists in tools/cws-cli; requires live API deployment to execute real operations.'],
      ['TypeScript SDK', 'Integrate platform APIs in TypeScript', 'Included', 'None', 'NOT_AVAILABLE', 'No published TypeScript SDK package.'],
      ['Python SDK', 'Integrate platform APIs in Python', 'Included', 'None', 'NOT_AVAILABLE', 'No published Python SDK package.'],
      ['Developer API Keys', 'Manage credentials for developer tooling', 'Included', 'Supabase (internal)', 'PARTIALLY_LIVE', 'SHA-256 hashed scoped API keys implemented (/api/console/api-keys).'],
    ], 7),
  },
  {
    id: 'governance',
    name: 'Governance (Audit/Compliance)',
    icon: 'ClipboardCheck',
    blurb: 'Account activity audit logs.',
    items: expand([
      ['Audit Logs', 'Review account activity and change history', '₹0.3/GB-mo', 'Supabase (internal)', 'PARTIALLY_LIVE', 'Audit log read/write implemented (/api/console/audit); persistence requires Supabase.'],
      ['Compliance Center', 'Track compliance posture and evidence', 'Included', 'None', 'NOT_AVAILABLE', 'No compliance evidence engine implemented.'],
      ['Policy Center', 'Review organization-wide configuration policies', 'Included', 'None', 'NOT_AVAILABLE', 'No policy enforcement engine implemented.'],
      ['Access Reviews', 'Audit users and assigned privileges', 'Included', 'None', 'NOT_AVAILABLE', 'No multi-user access review workflow implemented.'],
    ], 7),
  },
  {
    id: 'marketplace',
    name: '1-Click Marketplace Templates',
    icon: 'Store',
    blurb: 'Repeatable multi-service deployment templates (not yet implemented).',
    items: expand([
      ['WordPress Starter', 'Deploy a web stack with managed database', 'From ₹6.50/hr', 'None', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Private Git Service', 'Self-hosted source control starter stack', 'From ₹6.50/hr', 'None', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Kubernetes Starter', 'Deploy a managed cluster with sample app', 'From ₹1.20/hr', 'None', 'NOT_AVAILABLE', 'No Kubernetes provider integrated.'],
      ['AI Chat Starter', 'Launch a chat application with model access', 'From ₹26.40/1M input tokens', 'None', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Data Warehouse Starter', 'Provision an analytics-ready data stack', 'From ₹6/hr', 'None', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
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

