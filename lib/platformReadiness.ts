import { SERVICE_CATEGORIES } from '@/lib/services';

type ProviderCheck = {
  id: string;
  name: string;
  required: string[];
  implemented: boolean;
  capabilities: string[];
};

const PROVIDERS: ProviderCheck[] = [
  { id: 'e2e-networks', name: 'E2E Networks compute', required: ['E2E_API_KEY', 'E2E_API_TOKEN', 'E2E_PROJECT_ID'], implemented: true, capabilities: ['VM and GPU node list/create/actions/delete'] },
  { id: 'cloudflare-r2', name: 'Cloudflare R2 object storage', required: ['CLOUDFLARE_ACCOUNT_ID', 'CLOUDFLARE_R2_ACCESS_KEY', 'CLOUDFLARE_R2_SECRET_KEY'], implemented: true, capabilities: ['Buckets and object upload/download/list/delete'] },
  { id: 'bunny', name: 'Bunny.net CDN', required: ['BUNNY_API_KEY'], implemented: true, capabilities: ['Pull zones, hostnames, cache and SSL operations'] },
  { id: 'neon', name: 'Neon PostgreSQL', required: ['NEON_API_KEY'], implemented: true, capabilities: ['Projects, branches and usage lookup'] },
  { id: 'upstash', name: 'Upstash Redis', required: ['UPSTASH_EMAIL', 'UPSTASH_API_KEY'], implemented: true, capabilities: ['Redis database list/create/delete/stats'] },
  { id: 'openrouter', name: 'OpenRouter AI gateway', required: ['OPENROUTER_API_KEY'], implemented: false, capabilities: [] },
  { id: 'supabase', name: 'Supabase control-plane database', required: ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'], implemented: true, capabilities: ['Application persistence and wallet/control-plane data'] },
  { id: 'clerk', name: 'Clerk authentication', required: ['NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY', 'CLERK_SECRET_KEY'], implemented: true, capabilities: ['User authentication'] },
  { id: 'razorpay', name: 'Razorpay billing', required: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'], implemented: true, capabilities: ['Payment order and verification'] },
  { id: 'resend', name: 'Resend email', required: ['RESEND_API_KEY', 'RESEND_FROM_EMAIL'], implemented: false, capabilities: [] },
];

function isSet(name: string): boolean {
  return Boolean(process.env[name]?.trim());
}

export function getPlatformReadiness() {
  const providers = PROVIDERS.map((provider) => {
    const missing = provider.required.filter((key) => !isSet(key));
    const configured = missing.length === 0;
    return {
      id: provider.id,
      name: provider.name,
      status: !provider.implemented ? 'adapter_not_implemented' : configured ? 'configured_not_verified' : 'needs_configuration',
      implemented: provider.implemented,
      configured,
      missing,
      capabilities: provider.capabilities,
    };
  });

  const services = SERVICE_CATEGORIES.flatMap((category) => category.items.map((item) => ({
    category: category.id,
    name: item.name,
    provider: item.provider,
    variant: item.isVariant,
    declaredReadiness: item.readiness,
  })));

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      categories: SERVICE_CATEGORIES.length,
      listedServices: services.length,
      baseServices: services.filter((service) => !service.variant).length,
      pricingVariants: services.filter((service) => service.variant).length,
      configuredProviders: providers.filter((provider) => provider.configured && provider.implemented).length,
      implementedProviders: providers.filter((provider) => provider.implemented).length,
      verifiedLiveProviders: 0,
    },
    policy: 'Environment-variable presence is not a provider health check. Integrations remain unverified until a safe authenticated API probe succeeds.',
    providers,
    services,
  };
}
