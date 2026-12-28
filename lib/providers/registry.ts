export interface ProviderCapability {
  id: string;
  name: string;
  category: string;
  base_url: string;
  auth_method: string;
  operations: string[];
  required_env: string[];
  optional_env?: string[];
  health_endpoint: string;
  metering_unit: string;
  notes: string;
}

export interface ProviderStatusSnapshot extends ProviderCapability {
  configured: boolean;
  missing_env: string[];
}

export const PROVIDER_REGISTRY: ProviderCapability[] = [
  {
    id: 'e2e_networks',
    name: 'E2E Networks',
    category: 'Compute & GPU',
    base_url: 'https://api.e2enetworks.com/myaccount/api/v1',
    auth_method: 'Bearer token + apikey query param + project_id',
    operations: ['create', 'list', 'get', 'start', 'stop', 'reboot', 'delete'],
    required_env: ['E2E_API_KEY', 'E2E_API_TOKEN', 'E2E_PROJECT_ID'],
    optional_env: ['E2E_LOCATION', 'E2E_BASE_URL'],
    health_endpoint: '/api/health-check',
    metering_unit: 'resource_hour',
    notes: 'Supports virtual machines and GPU nodes; live plan slugs must match your E2E account quota.',
  },
  {
    id: 'cloudflare_r2',
    name: 'Cloudflare R2',
    category: 'Object Storage',
    base_url: 'https://<account_id>.r2.cloudflarestorage.com',
    auth_method: 'AWS SigV4 S3 credentials or Cloudflare API v4 Bearer token',
    operations: ['bucket_create', 'bucket_delete', 'object_list', 'object_put', 'object_get', 'object_delete'],
    required_env: ['CLOUDFLARE_ACCOUNT_ID'],
    optional_env: ['CLOUDFLARE_API_TOKEN', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'],
    health_endpoint: '/api/health-check',
    metering_unit: 'gb_month',
    notes: 'Requires either R2 S3 keys or CLOUDFLARE_API_TOKEN with R2 Write scope.',
  },
  {
    id: 'cloudflare_dns',
    name: 'Cloudflare DNS',
    category: 'DNS & Domains',
    base_url: 'https://api.cloudflare.com/client/v4',
    auth_method: 'Bearer API token (Zone DNS Edit)',
    operations: ['zone_list', 'record_list', 'record_create', 'record_update', 'record_delete'],
    required_env: ['CLOUDFLARE_API_TOKEN'],
    health_endpoint: '/api/networking/dns',
    metering_unit: 'zone_month',
    notes: 'Manages A, AAAA, CNAME, TXT, MX, and NS records in authorized Cloudflare zones.',
  },
  {
    id: 'bunny_cdn',
    name: 'Bunny.net CDN',
    category: 'CDN & Edge',
    base_url: 'https://api.bunny.net',
    auth_method: 'AccessKey header',
    operations: ['zone_create', 'zone_list', 'zone_inspect', 'zone_update_config', 'purge', 'add_hostname', 'remove_hostname', 'enable_free_ssl', 'zone_delete'],
    required_env: ['BUNNY_API_KEY'],
    health_endpoint: '/api/health-check',
    metering_unit: 'bandwidth_gb',
    notes: 'Per-hostname free SSL is supported; wildcard DNS-01 certificates are not automated.',
  },
  {
    id: 'neon_postgres',
    name: 'Neon PostgreSQL',
    category: 'Databases',
    base_url: 'https://console.neon.tech/api/v2',
    auth_method: 'Bearer API key',
    operations: ['project_create', 'project_list', 'project_delete', 'branch_list', 'branch_create', 'branch_delete'],
    required_env: ['NEON_API_KEY'],
    health_endpoint: '/api/health-check',
    metering_unit: 'resource_hour',
    notes: 'PostgreSQL only (supports pgvector extension). Does not provide MySQL or MongoDB.',
  },
  {
    id: 'upstash_redis',
    name: 'Upstash Redis',
    category: 'Cache / Key-Value',
    base_url: 'https://api.upstash.com/v2/redis',
    auth_method: 'HTTP Basic (email:api_key)',
    operations: ['database_create', 'database_list', 'database_delete'],
    required_env: ['UPSTASH_EMAIL', 'UPSTASH_API_KEY'],
    health_endpoint: '/api/health-check',
    metering_unit: 'resource_hour',
    notes: 'Provisions TLS Redis databases; connection URI returned at creation.',
  },
  {
    id: 'openrouter_ai',
    name: 'OpenRouter',
    category: 'AI Inference',
    base_url: 'https://openrouter.ai/api/v1',
    auth_method: 'Bearer API key',
    operations: ['model_list', 'chat_completions', 'usage_cost_reporting'],
    required_env: ['OPENROUTER_API_KEY'],
    health_endpoint: '/api/health-check',
    metering_unit: 'token',
    notes: 'Billed strictly from provider-reported usage.cost converted to INR.',
  },
  {
    id: 'resend_email',
    name: 'Resend',
    category: 'Messaging & Email',
    base_url: 'https://api.resend.com',
    auth_method: 'Bearer API key',
    operations: ['email_send', 'domain_list'],
    required_env: ['RESEND_API_KEY', 'RESEND_FROM_EMAIL'],
    health_endpoint: '/api/health-check',
    metering_unit: 'email_sent',
    notes: 'Sender domain must be verified in Resend before delivery succeeds.',
  },
  {
    id: 'razorpay',
    name: 'Razorpay',
    category: 'Billing & Payments',
    base_url: 'https://api.razorpay.com/v1',
    auth_method: 'HTTP Basic (key_id:key_secret) + HMAC-SHA256 webhook signature',
    operations: ['order_create', 'payment_verify', 'webhook_verify', 'wallet_credit'],
    required_env: ['RAZORPAY_KEY_SECRET', 'RAZORPAY_WEBHOOK_SECRET'],
    optional_env: ['NEXT_PUBLIC_RAZORPAY_KEY_ID', 'RAZORPAY_KEY_ID'],
    health_endpoint: '/api/health-check',
    metering_unit: 'inr_transaction',
    notes: 'Requires either NEXT_PUBLIC_RAZORPAY_KEY_ID or RAZORPAY_KEY_ID alongside secret & webhook secret.',
  },
  {
    id: 'supabase_control_plane',
    name: 'Supabase PostgreSQL',
    category: 'Control Plane & Ledger',
    base_url: 'NEXT_PUBLIC_SUPABASE_URL',
    auth_method: 'Server-side service_role key with strict RLS',
    operations: ['resources', 'wallet', 'transactions', 'usage_records', 'invoices', 'audit_logs', 'jobs', 'webhooks', 'projects', 'budgets', 'tickets', 'notifications'],
    required_env: ['NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'],
    health_endpoint: '/api/health-check',
    metering_unit: 'platform',
    notes: 'All server routes strictly require SUPABASE_SERVICE_ROLE_KEY; anon fallback disabled.',
  },
  {
    id: 'clerk_auth',
    name: 'Clerk',
    category: 'Authentication & Identity',
    base_url: 'https://api.clerk.com/v1',
    auth_method: 'Publishable key + server secret key',
    operations: ['sign_up', 'sign_in', 'session_verify', 'mfa'],
    required_env: ['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_SECRET_KEY'],
    health_endpoint: '/api/control-plane/health',
    metering_unit: 'platform',
    notes: 'Primary customer authentication provider; required for signed-in console routes.',
  },
];

export function evaluateProviderRegistry(env: NodeJS.ProcessEnv = process.env): ProviderStatusSnapshot[] {
  return PROVIDER_REGISTRY.map((entry) => {
    const missing = entry.required_env.filter((name) => !env[name]?.trim());
    if (entry.id === 'razorpay' && !env.NEXT_PUBLIC_RAZORPAY_KEY_ID?.trim() && !env.RAZORPAY_KEY_ID?.trim()) {
      missing.push('NEXT_PUBLIC_RAZORPAY_KEY_ID or RAZORPAY_KEY_ID');
    }
    if (entry.id === 'cloudflare_r2' && !env.CLOUDFLARE_API_TOKEN?.trim() && !(env.R2_ACCESS_KEY_ID?.trim() && env.R2_SECRET_ACCESS_KEY?.trim())) {
      missing.push('CLOUDFLARE_API_TOKEN or (R2_ACCESS_KEY_ID + R2_SECRET_ACCESS_KEY)');
    }
    return {
      ...entry,
      configured: missing.length === 0,
      missing_env: missing,
    };
  });
}
