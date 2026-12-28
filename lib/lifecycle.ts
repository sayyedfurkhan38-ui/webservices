import type { SupabaseClient } from '@supabase/supabase-js';
import type { ResourceStatus } from '@/lib/types';

export type LifecycleState =
  | 'requested'
  | 'validated'
  | 'queued'
  | 'provisioning'
  | 'active'
  | 'updating'
  | 'suspended'
  | 'failed'
  | 'deleting'
  | 'deleted';

const ALLOWED_TRANSITIONS: Record<LifecycleState, LifecycleState[]> = {
  requested: ['validated', 'failed'],
  validated: ['queued', 'provisioning', 'failed'],
  queued: ['provisioning', 'failed', 'deleted'],
  provisioning: ['active', 'failed'],
  active: ['updating', 'suspended', 'deleting', 'failed'],
  updating: ['active', 'suspended', 'failed'],
  suspended: ['active', 'updating', 'deleting', 'failed'],
  failed: ['queued', 'provisioning', 'deleting', 'deleted'],
  deleting: ['deleted', 'failed'],
  deleted: [],
};

export function canTransitionLifecycle(from: LifecycleState, to: LifecycleState): boolean {
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function lifecycleToResourceStatus(state: LifecycleState): ResourceStatus {
  if (state === 'active' || state === 'updating' || state === 'provisioning' || state === 'queued' || state === 'validated' || state === 'requested') {
    return 'running';
  }
  if (state === 'deleted' || state === 'deleting') {
    return 'terminated';
  }
  return 'paused';
}

export function assertValidTransition(from: LifecycleState, to: LifecycleState): void {
  if (!canTransitionLifecycle(from, to)) {
    throw new Error(`Invalid resource lifecycle transition: ${from} -> ${to}`);
  }
}

export async function recordLifecycleEvent(
  supabase: SupabaseClient | null,
  input: {
    userId: string;
    resourceId: string;
    provider: string;
    fromState?: LifecycleState | null;
    toState: LifecycleState;
    reason?: string;
    metadata?: Record<string, unknown>;
  }
): Promise<boolean> {
  if (!supabase) return false;
  if (input.fromState && !canTransitionLifecycle(input.fromState, input.toState)) {
    return false;
  }
  try {
    const { error } = await supabase.from('resource_state_events').insert({
      user_id: input.userId,
      resource_id: input.resourceId,
      provider: input.provider,
      from_state: input.fromState ?? null,
      to_state: input.toState,
      reason: input.reason ?? null,
      metadata: input.metadata ?? {},
    });
    return !error;
  } catch {
    return false;
  }
}
