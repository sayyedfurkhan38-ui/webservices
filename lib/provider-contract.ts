/**
 * Shared AWS-style provider contract for every catalog resource family.
 * Adapters implement upstream calls; the control plane owns tenancy, policy,
 * persistence, idempotency, audit, metering and truthful status.
 *
 * This is a typed contract, not a claim that all 187 catalog entries already
 * have production adapters. Mark a service live only after adapter E2E gates pass.
 */
export type ProviderOperation = 'create' | 'list' | 'get' | 'refresh' | 'start' | 'stop' | 'restart' | 'delete' | 'logs' | 'metrics';
export type ProvisioningState = 'requested' | 'provisioning' | 'running' | 'stopping' | 'stopped' | 'restarting' | 'deleting' | 'deleted' | 'failed' | 'unknown';
export type ServiceReleaseState = 'catalog-only' | 'adapter-present-unverified' | 'live-verified' | 'degraded';

export interface TenantContext {
  userId: string;
  organizationId: string;
  projectId: string;
  roles: string[];
  requestId: string;
}

export interface ProviderResourceSpec {
  catalogServiceId: string;
  provider: string;
  providerProduct: string;
  providerSku: string;
  region: string;
  displayName: string;
  configuration: Record<string, unknown>;
  tags: Record<string, string>;
}

export interface ProviderResource {
  id: string;
  tenant: Pick<TenantContext, 'organizationId' | 'projectId'>;
  catalogServiceId: string;
  provider: string;
  providerResourceId: string;
  providerSku: string;
  region: string;
  state: ProvisioningState;
  stateReason?: string;
  endpoint?: string;
  createdAt: string;
  updatedAt: string;
  lastProviderSyncAt?: string;
}

export interface ProviderError {
  provider: string;
  operation: ProviderOperation;
  code: string;
  message: string;
  retryable: boolean;
  requestId?: string;
  httpStatus?: number;
}

export interface ProviderOperationResult<T> {
  ok: boolean;
  data?: T;
  error?: ProviderError;
  providerRequestId?: string;
}

export interface ProviderAdapter {
  readonly providerId: string;
  readonly supportedServiceIds: readonly string[];
  listPlans(region: string): Promise<ProviderOperationResult<Array<{ sku: string; label: string; cpu?: number; memoryGiB?: number; price?: number; currency?: string }>>>;
  create(context: TenantContext, spec: ProviderResourceSpec, idempotencyKey: string): Promise<ProviderOperationResult<ProviderResource>>;
  list(context: TenantContext, projectId: string): Promise<ProviderOperationResult<ProviderResource[]>>;
  get(context: TenantContext, providerResourceId: string): Promise<ProviderOperationResult<ProviderResource>>;
  action(context: TenantContext, providerResourceId: string, action: 'start' | 'stop' | 'restart'): Promise<ProviderOperationResult<ProviderResource>>;
  delete(context: TenantContext, providerResourceId: string, idempotencyKey: string): Promise<ProviderOperationResult<{ deleted: boolean }>>;
  logs?(context: TenantContext, providerResourceId: string, cursor?: string): Promise<ProviderOperationResult<{ entries: unknown[]; nextCursor?: string }>>;
  metrics?(context: TenantContext, providerResourceId: string, from: string, to: string): Promise<ProviderOperationResult<Record<string, number[]>>>;
}

export interface UsageRecord {
  id: string;
  organizationId: string;
  projectId: string;
  resourceId: string;
  provider: string;
  meter: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  currency: string;
  windowStart: string;
  windowEnd: string;
  providerUsageId: string;
  idempotencyKey: string;
}

export interface WalletChargeRequest {
  organizationId: string;
  projectId: string;
  usageRecordId: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  description: string;
}
export interface WalletChargeResult { charged: boolean; balanceMinor: number; transactionId: string; }

export interface AuditEvent {
  organizationId: string;
  actorUserId: string;
  projectId?: string;
  resourceId?: string;
  action: string;
  outcome: 'success' | 'failure' | 'denied';
  requestId: string;
  occurredAt: string;
  metadata: Record<string, unknown>;
}

export interface SecretReference {
  id: string;
  organizationId: string;
  provider: string;
  encryptedValue: string;
  encryptionKeyVersion: string;
  createdAt: string;
  rotatedAt?: string;
}

export interface ServiceActivationEvidence {
  catalogServiceId: string;
  releaseState: ServiceReleaseState;
  provider: string;
  providerSku: string;
  supportedRegions: string[];
  verifiedAt?: string;
  testRunId?: string;
  evidence: {
    create: boolean;
    readStatus: boolean;
    dataPlane: boolean;
    lifecycle: boolean;
    billingReconciled: boolean;
    cleanup: boolean;
    tenantIsolation: boolean;
    failureRecovery: boolean;
  };
}

export function isLiveVerified(evidence: ServiceActivationEvidence): boolean {
  return evidence.releaseState === 'live-verified'
    && Boolean(evidence.provider && evidence.providerSku && evidence.supportedRegions.length)
    && Object.values(evidence.evidence).every(Boolean)
    && Boolean(evidence.verifiedAt && evidence.testRunId);
}

/** Tenant scope must come from verified auth/session, never client-supplied org ID alone. */
export function assertTenantContext(context: TenantContext): void {
  if (!context.userId || !context.organizationId || !context.projectId || !context.requestId) {
    throw new Error('Authenticated user, organization, project and request ID are required');
  }
}

/** No provisioning/billing is allowed on a display-only catalog entry. */
export function assertProvisionable(evidence: ServiceActivationEvidence): void {
  if (evidence.releaseState !== 'live-verified' && evidence.releaseState !== 'adapter-present-unverified') {
    throw new Error(`Service ${evidence.catalogServiceId} is catalog-only and cannot provision resources`);
  }
  if (!evidence.provider || !evidence.providerSku || !evidence.supportedRegions.length) {
    throw new Error('Provider, exact SKU and provider-supported region are required before provisioning');
  }
}
