import type { SupabaseClient } from '@supabase/supabase-js';

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'failed';
export type WebhookEventStatus = 'received' | 'processed' | 'ignored' | 'failed';
export type ProviderHealthStatus = 'operational' | 'degraded' | 'unavailable' | 'not_configured';

export interface ProvisioningJobInput {
  userId: string;
  resourceId?: string | null;
  provider: string;
  operation: string;
  status?: JobStatus;
  idempotencyKey?: string | null;
  payload?: Record<string, unknown>;
}

export async function recordProvisioningJob(
  supabase: SupabaseClient | null,
  input: ProvisioningJobInput
): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('provisioning_jobs')
      .insert({
        user_id: input.userId,
        resource_id: input.resourceId ?? null,
        provider: input.provider,
        operation: input.operation,
        status: input.status ?? 'running',
        idempotency_key: input.idempotencyKey ?? null,
        payload: input.payload ?? {},
      })
      .select('id')
      .single();
    if (error || !data || typeof data.id !== 'string') return null;
    return data.id;
  } catch {
    return null;
  }
}

export async function updateProvisioningJob(
  supabase: SupabaseClient | null,
  jobId: string | null,
  patch: { status: JobStatus; lastError?: string | null; resourceId?: string | null }
): Promise<boolean> {
  if (!supabase || !jobId) return false;
  try {
    const { error } = await supabase
      .from('provisioning_jobs')
      .update({
        status: patch.status,
        last_error: patch.lastError ?? null,
        ...(patch.resourceId !== undefined ? { resource_id: patch.resourceId } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq('id', jobId);
    return !error;
  } catch {
    return false;
  }
}

export async function recordWebhookEvent(
  supabase: SupabaseClient | null,
  input: {
    provider: string;
    eventId: string;
    eventType: string;
    status: WebhookEventStatus;
    payloadSummary?: Record<string, unknown>;
  }
): Promise<{ recorded: boolean; duplicate: boolean }> {
  if (!supabase) return { recorded: false, duplicate: false };
  try {
    const { error } = await supabase.from('webhook_events').insert({
      provider: input.provider,
      event_id: input.eventId,
      event_type: input.eventType,
      status: input.status,
      processed_at: input.status === 'received' ? null : new Date().toISOString(),
      payload_summary: input.payloadSummary ?? {},
    });
    if (!error) return { recorded: true, duplicate: false };
    if (error.code === '23505') return { recorded: true, duplicate: true };
    return { recorded: false, duplicate: false };
  } catch {
    return { recorded: false, duplicate: false };
  }
}

export async function updateWebhookEventStatus(
  supabase: SupabaseClient | null,
  provider: string,
  eventId: string,
  status: WebhookEventStatus
): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from('webhook_events')
      .update({ status, processed_at: new Date().toISOString() })
      .eq('provider', provider)
      .eq('event_id', eventId);
    return !error;
  } catch {
    return false;
  }
}

export async function recordProviderHealth(
  supabase: SupabaseClient | null,
  input: {
    provider: string;
    status: ProviderHealthStatus;
    latencyMs?: number | null;
    detail?: string | null;
  }
): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('provider_health_records').insert({
      provider: input.provider,
      status: input.status,
      latency_ms: input.latencyMs ?? null,
      detail: input.detail ?? null,
    });
    return !error;
  } catch {
    return false;
  }
}
