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

type BaseDef = [string, string, string, string, ServiceReadiness, string];

function buildItems(defs: BaseDef[]): ServiceItem[] {
  return defs.map(([name, desc, price, provider, readiness, note]) => ({
    name, desc, price, provider, readiness, isVariant: false, note,
  }));
}

export function serviceSlug(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

export const BASE_PLATFORM_FEATURES: ServiceItem[] = [
  { name: "IAM & Policies", desc: "Fine-grained user and service roles", price: 'Included', provider: "Supabase (internal)", readiness: 'PARTIALLY_LIVE', isVariant: false, note: "Role scope records stored in Supabase/memory; multi-user org RBAC remains partial." },
  { name: "Multi-Factor Authentication", desc: "Add a second factor to account sign-in", price: 'Included', provider: "Clerk", readiness: 'BLOCKED', isVariant: false, note: "Requires Clerk MFA configuration." },
  { name: "API Keys", desc: "Manage scoped application credentials", price: 'Included', provider: "Supabase (internal)", readiness: 'PARTIALLY_LIVE', isVariant: false, note: "SHA-256 hashed scoped keys exist; persistence/configuration verification remains." },
  { name: "Prepaid Wallet", desc: "Add funds and track available balance", price: 'Included', provider: "Supabase + Razorpay", readiness: 'BLOCKED', isVariant: false, note: "Razorpay keys, webhook secret and Supabase service role required." },
  { name: "Usage Metering", desc: "Review service usage and wallet deductions", price: 'Included', provider: "Supabase RPC", readiness: 'BLOCKED', isVariant: false, note: "Hourly metering exists; production cron and full end-to-end test required." },
  { name: "Invoices", desc: "Download billing statements and receipts", price: 'Included', provider: "Supabase (internal)", readiness: 'BLOCKED', isVariant: false, note: "GST invoice API exists; live invoice reconciliation test required." },
  { name: "Budget Alerts", desc: "Notifications for wallet and usage thresholds", price: 'Included', provider: "Supabase (internal)", readiness: 'BLOCKED', isVariant: false, note: "Budget table migration and alert worker verification required." },
  { name: "Cost Explorer", desc: "Break down spend by service and time period", price: 'Included', provider: "Supabase (internal)", readiness: 'PARTIALLY_LIVE', isVariant: false, note: "Reads usage transactions; metered service catalog linkage remains." },
  { name: "Teams", desc: "Group members into project teams", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "Invites and multi-user organization RBAC not enabled." },
  { name: "Organization Roles", desc: "Assign owner, admin and developer access", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "Multi-user organization role enforcement not enabled." },
  { name: "Project Membership", desc: "Control access to individual projects", price: 'Included', provider: "Supabase (internal)", readiness: 'NOT_AVAILABLE', isVariant: false, note: "Multi-user project membership enforcement not enabled." },
  { name: "Recovery Plans", desc: "Document and test workload restoration", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "No DR orchestration implemented." },
  { name: "Support Tickets", desc: "Create and track technical support requests", price: 'Included', provider: "Supabase (internal)", readiness: 'BLOCKED', isVariant: false, note: "Ticket API exists; workflow needs end-to-end verification." },
  { name: "Knowledge Base", desc: "Browse product guides and troubleshooting docs", price: 'Included', provider: "Internal static", readiness: 'PARTIALLY_LIVE', isVariant: false, note: "Documentation UI exists; content seed needs verification." },
  { name: "System Status", desc: "Review provider connectivity checks", price: 'Included', provider: "Internal health check", readiness: 'PARTIALLY_LIVE', isVariant: false, note: "Health endpoints exist; provider coverage requires live verification." },
  { name: "Service Announcements", desc: "See planned maintenance and releases", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "No announcements backend implemented." },
  { name: "Crunch CLI", desc: "Manage cloud resources from terminal", price: 'Included', provider: "Internal (tools/cws-cli)", readiness: 'PARTIALLY_LIVE', isVariant: false, note: "CLI source exists; deployed authenticated operations need verification." },
  { name: "TypeScript SDK", desc: "Integrate platform APIs in TypeScript", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "No published TypeScript SDK package." },
  { name: "Python SDK", desc: "Integrate platform APIs in Python", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "No published Python SDK package." },
  { name: "Compliance Center", desc: "Track compliance posture and evidence", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "No compliance evidence engine implemented." },
  { name: "Policy Center", desc: "Review organization-wide configuration policies", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "No policy enforcement engine implemented." },
  { name: "Access Reviews", desc: "Audit users and assigned privileges", price: 'Included', provider: "None", readiness: 'NOT_AVAILABLE', isVariant: false, note: "No multi-user access review workflow implemented." },
  { name: "Developer API Keys", desc: "Manage credentials for developer tooling", price: 'Included', provider: "Supabase (internal)", readiness: 'PARTIALLY_LIVE', isVariant: false, note: "Uses the same scoped API key capability; presented as platform feature, not separately metered." },
];

export const BASE_PLATFORM_FEATURES: ServiceItem[] = [
  {
    "name": "IAM & Policies",
    "desc": "Fine-grained user and service roles",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "PARTIALLY_LIVE",
    "note": "Included base-platform entitlement; full multi-user organization RBAC is not yet complete."
  },
  {
    "name": "Multi-Factor Authentication",
    "desc": "Add a second factor to account sign-in",
    "price": "Included",
    "provider": "Clerk",
    "readiness": "BLOCKED",
    "note": "Included base-platform entitlement; requires Clerk MFA configuration."
  },
  {
    "name": "API Keys",
    "desc": "Manage scoped application credentials",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "PARTIALLY_LIVE",
    "note": "Included base-platform entitlement; SHA-256 hashed scoped keys implemented."
  },
  {
    "name": "Prepaid Wallet",
    "desc": "Add funds and track available balance",
    "price": "Included",
    "provider": "Supabase + Razorpay",
    "readiness": "BLOCKED",
    "note": "Included base-platform entitlement; Razorpay webhook and Supabase service-role configuration must be verified."
  },
  {
    "name": "Usage Metering",
    "desc": "Review service usage and wallet deductions",
    "price": "Included",
    "provider": "Supabase RPC",
    "readiness": "BLOCKED",
    "note": "Included base-platform entitlement; hourly/catch-up metering exists but production cron/end-to-end verification required."
  },
  {
    "name": "Invoices",
    "desc": "Download billing statements and receipts",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "BLOCKED",
    "note": "Included base-platform entitlement; GST invoice generation exists but reconciliation requires live verification."
  },
  {
    "name": "Budget Alerts",
    "desc": "Notifications for wallet and usage thresholds",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "BLOCKED",
    "note": "Included base-platform entitlement; budget table and notification worker require verification."
  },
  {
    "name": "Cost Explorer",
    "desc": "Break down spend by service and time period",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "PARTIALLY_LIVE",
    "note": "Included base-platform entitlement; reads transactions but catalog-linked pricing rollup remains to integrate."
  },
  {
    "name": "Teams",
    "desc": "Group members into project teams",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; member invites and organization RBAC are not yet implemented."
  },
  {
    "name": "Organization Roles",
    "desc": "Assign owner, admin and developer access",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; organization-wide role enforcement is not yet implemented."
  },
  {
    "name": "Project Membership",
    "desc": "Control access to individual projects",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; multi-user project membership is not yet implemented."
  },
  {
    "name": "Recovery Plans",
    "desc": "Document and test workload restoration",
    "price": "Included",
    "provider": "None",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; no DR orchestration implemented."
  },
  {
    "name": "Support Tickets",
    "desc": "Create and track technical support requests",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "BLOCKED",
    "note": "Included base-platform entitlement; ticket workflow requires live verification."
  },
  {
    "name": "Knowledge Base",
    "desc": "Browse product guides and troubleshooting docs",
    "price": "Included",
    "provider": "Internal static",
    "readiness": "PARTIALLY_LIVE",
    "note": "Included base-platform entitlement; content seed and UI require verification."
  },
  {
    "name": "System Status",
    "desc": "Review provider connectivity checks",
    "price": "Included",
    "provider": "Internal health check",
    "readiness": "PARTIALLY_LIVE",
    "note": "Included base-platform entitlement; health endpoints exist, full provider coverage needs verification."
  },
  {
    "name": "Service Announcements",
    "desc": "See planned maintenance and releases",
    "price": "Included",
    "provider": "None",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; announcements backend not implemented."
  },
  {
    "name": "Crunch CLI",
    "desc": "Manage cloud resources from terminal",
    "price": "Included",
    "provider": "Internal (tools/cws-cli)",
    "readiness": "PARTIALLY_LIVE",
    "note": "Included base-platform entitlement; deployed authenticated operations require verification."
  },
  {
    "name": "TypeScript SDK",
    "desc": "Integrate platform APIs in TypeScript",
    "price": "Included",
    "provider": "None",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; no published SDK package."
  },
  {
    "name": "Python SDK",
    "desc": "Integrate platform APIs in Python",
    "price": "Included",
    "provider": "None",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; no published SDK package."
  },
  {
    "name": "Compliance Center",
    "desc": "Track compliance posture and evidence",
    "price": "Included",
    "provider": "None",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; evidence engine not implemented."
  },
  {
    "name": "Policy Center",
    "desc": "Review organization-wide configuration policies",
    "price": "Included",
    "provider": "None",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; policy enforcement engine not implemented."
  },
  {
    "name": "Access Reviews",
    "desc": "Audit users and assigned privileges",
    "price": "Included",
    "provider": "None",
    "readiness": "NOT_AVAILABLE",
    "note": "Included base-platform entitlement; review workflow not implemented."
  },
  {
    "name": "Developer API Keys",
    "desc": "Manage credentials for developer tooling",
    "price": "Included",
    "provider": "Supabase (internal)",
    "readiness": "PARTIALLY_LIVE",
    "note": "Same underlying scoped API key capability, presented as an included platform entitlement."
  }
];

export const SERVICE_CATEGORIES: ServiceCategory[] = [
  {
    id: 'compute',
    name: 'Compute',
    icon: 'Cpu',
    blurb: 'Virtual machines and GPU instances mapped to E2E Networks API.',
    items: buildItems([
      ['Crunch vSeries VM', '4-vCPU general purpose virtual machines', '₹6.50/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E_API_KEY, E2E_API_TOKEN, E2E_PROJECT_ID and live plan mapping verification.'],
      ['Crunch cSeries VM', 'Compute-optimized for web servers and CI', '₹6.50/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E credentials and verified plan slug.'],
      ['Crunch mSeries VM', 'Memory-optimized virtual machines', '₹7.50/hr', 'E2E Networks', 'BLOCKED', 'No separate mSeries plan mapping implemented yet.'],
      ['NVIDIA L4 24GB', 'Efficient inference and graphics workloads', '₹89/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E credentials and region capacity check.'],
      ['NVIDIA H100 80GB Spot', 'SXM, NVLink, CUDA 12 — interruptible hourly capacity', '₹179/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E credentials and spot availability verification.'],
      ['NVIDIA H100 80GB On-Demand', 'SXM, NVLink, CUDA 12 — on-demand hourly capacity', '₹599/hr', 'E2E Networks', 'BLOCKED', 'Adapter built (/api/compute); requires E2E credentials and quota verification.'],
      ['NVIDIA A100 80GB', 'Training and large-batch inference', '₹349/hr', 'E2E Networks', 'BLOCKED', 'Requires E2E credentials and verified pricing/capacity.'],
      ['NVIDIA L40S', 'Inference and rendering workhorse', '₹179/hr', 'E2E Networks', 'BLOCKED', 'Requires E2E credentials and verified pricing/capacity.'],
      ['Bare Metal Dedicated', 'Single-tenant physical servers', '₹180/hr', 'None', 'NOT_AVAILABLE', 'No bare-metal provisioning adapter implemented.'],
    ]),
  },
  {
    id: 'storage',
    name: 'Storage',
    icon: 'HardDrive',
    blurb: 'S3-compatible object storage backed by Cloudflare R2.',
    items: buildItems([
      ['Crunch Object Storage', 'First 10 GB of S3-compatible storage included; then ₹2.10/GB-mo; ₹0 S3 egress', 'Free Tier: 10 GB, then ₹2.10/GB-mo', 'Cloudflare R2', 'BLOCKED', 'Bucket & object adapter built (/api/storage, /api/storage/objects); requires CLOUDFLARE_ACCOUNT_ID and R2 credentials.'],
      ['Archive Tier', 'Infrequently accessed S3-compatible storage', '₹2.10/GB-mo', 'Cloudflare R2 (InfrequentAccess)', 'BLOCKED', 'Requires CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN with R2 Write permission.'],
      ['Volume Blocks', 'NVMe block volumes for compute instances', '₹9.90/GB-mo', 'None', 'NOT_AVAILABLE', 'No block volume API adapter implemented.'],
      ['Shared File Storage', 'Managed shared file systems for workloads', '₹2.2/GB-mo', 'None', 'NOT_AVAILABLE', 'No NFS/shared filesystem provider integrated.'],
      ['Egress Traffic', 'Outbound data transfer from S3-compatible storage', 'Free Tier', 'Cloudflare R2', 'BLOCKED', 'Depends on Cloudflare R2 account configuration; no metering sync yet.'],
    ]),
  },
  {
    id: 'database',
    name: 'Database',
    icon: 'Database',
    blurb: 'Managed PostgreSQL (Neon) and Redis (Upstash).',
    items: buildItems([
      ['Crunch Postgres', 'Managed PostgreSQL with automated provisioning', '₹4.90/hr', 'Neon', 'BLOCKED', 'Adapter built (/api/database); requires NEON_API_KEY and live test.'],
      ['Crunch MySQL', 'Managed MySQL 8 with read replicas', '₹4.90/hr', 'None', 'NOT_AVAILABLE', 'Neon supports PostgreSQL only. Rejected by /api/database with 400.'],
      ['Crunch Redis', 'TLS Redis cache backed by Upstash', '₹4.90/hr', 'Upstash Redis', 'BLOCKED', 'Adapter built (/api/cache); requires UPSTASH_EMAIL and UPSTASH_API_KEY.'],
      ['Vector Search', 'pgvector-powered similarity search on Neon PostgreSQL', '₹4.90/hr', 'Neon (pgvector)', 'BLOCKED', 'Creates Neon PostgreSQL project; user must run CREATE EXTENSION vector;.'],
      ['Document Database', 'Managed document storage and queries', '₹4.90/hr', 'None', 'NOT_AVAILABLE', 'No MongoDB/document DB provider integrated.'],
      ['DB Backups PITR', 'Point-in-time recovery for managed databases', '₹20.00/GB-mo', 'Neon (branching only)', 'NOT_AVAILABLE', 'Neon database branching API & console UI added (/api/database/branches, /console/database); automated PITR timestamp restore is not implemented yet.'],
    ]),
  },
  {
    id: 'networking',
    name: 'Networking',
    icon: 'Globe',
    blurb: 'Global CDN pull zones via Bunny.net.',
    items: buildItems([
      ['Crunch Global CDN', 'Anycast content delivery across global PoPs', '₹3.90/GB', 'Bunny.net', 'BLOCKED', 'Create/list/inspect/purge/hostname/SSL/config/delete built (/api/cdn); requires BUNNY_API_KEY and live test.'],
      ['Private Network', 'Private network peering across regions', '₹5.50/hr', 'None', 'NOT_AVAILABLE', 'No VPC/peering provider adapter implemented.'],
      ['DNS Management', 'Managed DNS with fast propagation', '₹150/zone-mo', 'Cloudflare DNS', 'BLOCKED', 'Zones & A/AAAA/CNAME/TXT/MX/NS CRUD API (/api/networking/dns) and UI panel (/console/cdn) built; requires CLOUDFLARE_API_TOKEN (Zone DNS Edit) and live test.'],
      ['DDoS Shield', 'Network-layer attack mitigation', '₹2.50/hr', 'None', 'NOT_AVAILABLE', 'No DDoS configuration API implemented.'],
      ['Wildcard TLS', 'Managed certificates with automatic renewal', '₹99/domain-mo', 'Bunny.net (per-hostname SSL only)', 'NOT_AVAILABLE', 'Per-hostname free SSL added via /api/cdn (enable_ssl); wildcard DNS-01 cert issuance not implemented.'],
    ]),
  },
  {
    id: 'security',
    name: 'Security (IAM/MFA/API Keys)',
    icon: 'ShieldCheck',
    blurb: 'Account API keys, scoped IAM records, and encrypted secrets vault.',
    items: buildItems([
      ['Secrets Manager', 'AES-256-GCM encrypted environment secrets', '₹2.00/secret-mo', 'Internal AES-256-GCM vault', 'BLOCKED', 'Implemented (/api/platform); fails closed unless 64-hex CWS_SECRETS_ENCRYPTION_KEY is configured.'],
      ['Web Application Firewall', 'Managed OWASP rulesets', '₹1/hr', 'None', 'NOT_AVAILABLE', 'No WAF provider API integrated.'],
      ['Key Management Service', 'Managed encryption keys for cloud data', '₹1.50/key-hr', 'None', 'NOT_AVAILABLE', 'No KMS provider API integrated.'],
    ]),
  },
  {
    id: 'serverless-functions',
    name: 'Serverless Functions',
    icon: 'Zap',
    blurb: 'Webhook/HTTP function invocation proxy with SSRF protection.',
    items: buildItems([
      ['Crunch Functions', 'Register & invoke existing public HTTPS function endpoints', '₹0.00018/invocation', 'Internal HTTPS proxy', 'PARTIALLY_LIVE', 'Only proxies caller-supplied HTTPS endpoints; does NOT deploy/host serverless code.'],
      ['Serverless Containers', 'Scale-to-zero container runtime', '₹0.00015/vCPU-s', 'None', 'NOT_AVAILABLE', 'No container runtime provider integrated.'],
      ['Scheduled Functions', 'Run functions on a managed schedule', '₹0.00018/invocation', 'None', 'NOT_AVAILABLE', 'No cron scheduler for customer functions.'],
      ['Event Triggers', 'Invoke functions from platform events', '₹45/M events', 'None', 'NOT_AVAILABLE', 'No event trigger/delivery worker implemented.'],
    ]),
  },
  {
    id: 'monitoring',
    name: 'Monitoring (Logs/Metrics/Alerts)',
    icon: 'Activity',
    blurb: 'Public HTTP uptime probes and provider connectivity checks.',
    items: buildItems([
      ['Metrics & Alerts', 'Prometheus-compatible metrics and alert rules', '₹0.8/hr', 'None', 'NOT_AVAILABLE', 'No metrics ingestion or alerting engine implemented.'],
      ['Log Explorer', 'Search and retain structured application logs', '₹0.4/GB', 'None', 'NOT_AVAILABLE', 'Real persisted audit events are available via Activity Logs; live VM/container stdout streaming is not exposed by provider APIs.'],
      ['Uptime Probes', 'HTTP/TCP checks from control plane', '₹0.2/probe', 'Internal HTTP probe', 'PARTIALLY_LIVE', 'Single-region SSRF-safe HTTP GET probe implemented (/api/platform); no scheduled background checks.'],
      ['Tracing (OTel)', 'OpenTelemetry distributed traces', '₹0.5/GB', 'None', 'NOT_AVAILABLE', 'No OTel collector integrated.'],
      ['Incident Alerts', 'Route critical alerts to your team', 'Included', 'None', 'NOT_AVAILABLE', 'No alert routing worker implemented.'],
    ]),
  },
  {
    id: 'load-balancing',
    name: 'Load Balancing',
    icon: 'Network',
    blurb: 'Traffic distribution services (not yet backed by a provider).',
    items: buildItems([
      ['L4 Load Balancer', 'TCP and UDP traffic distribution', '₹1.2/hr', 'None', 'NOT_AVAILABLE', 'No L4 load balancer provider integrated.'],
      ['L7 Load Balancer', 'HTTP routing with host and path rules', '₹1.5/hr', 'None', 'NOT_AVAILABLE', 'No L7 load balancer provider integrated.'],
      ['Global Load Balancer', 'Route requests across regions', '₹2.5/hr', 'None', 'NOT_AVAILABLE', 'No global load balancer provider integrated.'],
      ['Health Checks', 'Active endpoint health monitoring', '₹0.10/probe-mo', 'Internal HTTP probe', 'PARTIALLY_LIVE', 'Manual probe checks only via /api/platform.'],
    ]),
  },
  {
    id: 'devops',
    name: 'DevOps (CI/CD & Registry)',
    icon: 'Workflow',
    blurb: 'CI/CD, OCI registry, and managed Kubernetes (not yet integrated).',
    items: buildItems([
      ['CI/CD Runners', 'Ephemeral build and test runners', '₹1.20/hr', 'None', 'NOT_AVAILABLE', 'No build runner orchestration implemented.'],
      ['Container Registry', 'Private OCI image registry with scanning', '₹2.50/GB-mo', 'None', 'NOT_AVAILABLE', 'No OCI registry provider integrated.'],
      ['Crunch Kubernetes Engine', 'Managed Kubernetes control plane', '₹7.50/hr', 'None', 'NOT_AVAILABLE', 'No Kubernetes cluster API adapter implemented yet.'],
      ['Managed Node Pools', 'Autoscaling Kubernetes worker nodes', '₹1.20/hr', 'None', 'NOT_AVAILABLE', 'Requires Kubernetes engine adapter.'],
      ['Deployment Pipelines', 'Build, test, and deploy automation', '₹0.5/build', 'None', 'NOT_AVAILABLE', 'No pipeline engine implemented.'],
      ['K8s Autopilot', 'Automated pod scaling with HPA and KEDA', '₹2/hr', 'None', 'NOT_AVAILABLE', 'Requires Kubernetes engine adapter.'],
    ]),
  },
  {
    id: 'ai-ml',
    name: 'AI/ML',
    icon: 'Sparkles',
    blurb: 'Token-metered LLM chat inference and live model catalog (/api/ai/models) via OpenRouter.',
    items: buildItems([
      ['Llama 3.3 70B', 'Open model for chat and reasoning', '₹79.20/1M input · ₹105.60/1M output tokens', 'OpenRouter', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires OPENROUTER_API_KEY.'],
      ['DeepSeek V3', 'Efficient coding and reasoning model', '₹30.80/1M input · ₹79.20/1M output tokens', 'OpenRouter', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires OPENROUTER_API_KEY.'],
      ['Qwen 2.5 72B', 'Multilingual reasoning model', '₹61.60/1M input · ₹79.20/1M output tokens', 'OpenRouter', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires OPENROUTER_API_KEY.'],
      ['Mistral Small', 'Fast general-purpose language model', '₹26.40/1M input · ₹44.00/1M output tokens', 'OpenRouter', 'BLOCKED', 'Real API & token-cost billing implemented (/api/ai); requires OPENROUTER_API_KEY.'],
      ['Embeddings API', 'Text embeddings for retrieval pipelines', '₹8.80/1M tokens', 'None', 'NOT_AVAILABLE', 'No /api/embeddings route implemented.'],
      ['Fine-Tuning Jobs', 'LoRA fine-tuning jobs on your data', '₹235/hr', 'None', 'NOT_AVAILABLE', 'No fine-tuning job scheduler implemented.'],
      ['Model Endpoints', 'Managed, autoscaling model inference', '₹1.2/hr', 'None', 'NOT_AVAILABLE', 'No custom model hosting adapter implemented.'],
    ]),
  },
  {
    id: 'analytics',
    name: 'Analytics',
    icon: 'BarChart3',
    blurb: 'Warehousing, OLAP, and event analytics (not yet integrated).',
    items: buildItems([
      ['Crunch ClickHouse', 'Real-time OLAP warehouse', '₹6/hr', 'None', 'NOT_AVAILABLE', 'No ClickHouse provider integrated.'],
      ['Event Ingest API', 'Collect and process application events', '₹0.2/M evts', 'None', 'NOT_AVAILABLE', 'No event ingestion pipeline implemented.'],
      ['Log Analytics', 'Query structured logs with SQL', '₹0.4/GB', 'None', 'NOT_AVAILABLE', 'No log analytics engine integrated.'],
      ['Scheduled Reports', 'Automated recurring data rollups', '₹1.2/hr', 'None', 'NOT_AVAILABLE', 'No scheduled report runner implemented.'],
      ['Business Dashboards', 'Share analytics dashboards with your team', '₹99/workspace-mo', 'None', 'NOT_AVAILABLE', 'No BI dashboard builder implemented.'],
    ]),
  },
  {
    id: 'messaging',
    name: 'Messaging (Queue/Email)',
    icon: 'Mail',
    blurb: 'Transactional email via Resend; queues and Kafka not yet integrated.',
    items: buildItems([
      ['Crunch Kafka', 'Managed Kafka event streaming', '₹5/hr', 'None', 'NOT_AVAILABLE', 'No Kafka provider integrated.'],
      ['Message Queue', 'SQS-compatible managed queues', '₹45/M req', 'None', 'NOT_AVAILABLE', 'No queue provider integrated.'],
      ['Transactional Email', 'API-based transactional email delivery', '₹2.50/1K', 'Resend', 'BLOCKED', 'Adapter built (/api/email); requires RESEND_API_KEY and RESEND_FROM_EMAIL.'],
      ['Webhook Gateway', 'Retrying signed webhook delivery', '₹45/M req', 'None', 'NOT_AVAILABLE', 'Webhook registration stored only; delivery_enabled is false (no worker).'],
    ]),
  },
  {
    id: 'api-management',
    name: 'API Management (Gateway/Rate Limits)',
    icon: 'Route',
    blurb: 'API gateway and traffic management (not yet integrated).',
    items: buildItems([
      ['API Gateway', 'Managed request routing and API stages', '₹35/M req', 'None', 'NOT_AVAILABLE', 'No customer API gateway runtime implemented.'],
      ['Rate Limits', 'Per-key and per-route request policies', 'Included', 'Internal in-memory', 'NOT_AVAILABLE', 'Sliding-window rate limiter active on AI and payment routes (lib/rateLimit.ts); distributed Redis rate limiter not configured yet.'],
      ['API Authentication', 'JWT and API key validation policies', 'Included', 'Supabase (internal)', 'PARTIALLY_LIVE', 'Internal API key bearer auth implemented for CWS API routes.'],
      ['API Analytics', 'Latency, traffic, and error dashboards', '₹0.4/GB', 'None', 'NOT_AVAILABLE', 'No API analytics backend implemented.'],
    ]),
  },
  {
    id: 'billing',
    name: 'Billing (Wallet/Usage/Invoices)',
    icon: 'Wallet',
    blurb: 'Prepaid wallet, Razorpay checkout, and hourly metering RPCs.',
    items: buildItems([]),
  },
  {
    id: 'user-management',
    name: 'User Management (Teams & Roles)',
    icon: 'Users',
    blurb: 'Authentication via Clerk; multi-user org invites not yet enabled.',
    items: buildItems([
      ['Single Sign-On', 'Centralize sign-in for your organization', '₹1,500/org-mo', 'Clerk', 'BLOCKED', 'Requires Clerk enterprise SSO configuration.'],
    ]),
  },
  {
    id: 'disaster-recovery',
    name: 'Disaster Recovery (Snapshots/Backups)',
    icon: 'RefreshCw',
    blurb: 'Snapshots, automated backups, and cross-region DR (not yet integrated).',
    items: buildItems([
      ['Backup Snapshots', 'Point-in-time VM snapshots', '₹6.00/GB-mo', 'None', 'NOT_AVAILABLE', 'No E2E snapshot API adapter implemented.'],
      ['Database Backups', 'Automated database backup retention', '₹2.10/GB-mo', 'None', 'NOT_AVAILABLE', 'No automated backup management API.'],
      ['Cross-Region Copy', 'Replicate backup data to another region', '₹1.1/GB-mo', 'None', 'NOT_AVAILABLE', 'No replication pipeline implemented.'],
    ]),
  },
  {
    id: 'support',
    name: 'Support (Tickets/Docs/Status)',
    icon: 'LifeBuoy',
    blurb: 'Live provider status checks and contact workflow.',
    items: buildItems([]),
  },
  {
    id: 'developer-experience',
    name: 'Developer Experience (SDK/CLI/Keys)',
    icon: 'Code',
    blurb: 'Native CLI, API key management, and SSH public key registry.',
    items: buildItems([]),
  },
  {
    id: 'governance',
    name: 'Governance (Audit/Compliance)',
    icon: 'ClipboardCheck',
    blurb: 'Account activity audit logs.',
    items: buildItems([
      ['Audit Logs', 'Review account activity and change history', '₹2.00/GB-mo', 'Supabase (internal)', 'PARTIALLY_LIVE', 'Audit log read/write implemented (/api/console/audit); persistence requires Supabase.'],
    ]),
  },
  {
    id: 'marketplace',
    name: '1-Click Marketplace Templates',
    icon: 'Store',
    blurb: 'Repeatable multi-service deployment templates (not yet implemented).',
    items: buildItems([
      ['WordPress Starter', 'Deploy a web stack with managed database', 'From ₹6.50/hr', 'None', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Private Git Service', 'Self-hosted source control starter stack', 'From ₹6.50/hr', 'None', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Kubernetes Starter', 'Deploy a managed cluster with sample app', 'From ₹1.20/hr', 'None', 'NOT_AVAILABLE', 'No Kubernetes provider integrated.'],
      ['AI Chat Starter', 'Launch a chat application with model access', 'From ₹26.40/1M input tokens', 'None', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
      ['Data Warehouse Starter', 'Provision an analytics-ready data stack', 'From ₹6/hr', 'None', 'NOT_AVAILABLE', 'No template orchestrator implemented.'],
    ]),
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

