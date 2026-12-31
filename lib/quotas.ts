import type { SupabaseClient } from '@supabase/supabase-js';
import type { ResourceKind } from '@/lib/types';

export const DEFAULT_RESOURCE_QUOTAS: Partial<Record<ResourceKind, number>> = {
  compute: 10,
  gpu: 4,
  database: 5,
  cache: 5,
  storage: 10,
  cdn: 10,
};

export type QuotaCheckResult =
  | { allowed: true }
  | { allowed: false; status: number; error: string };

/**
 * Enforces per-user resource count quotas (service_quotas table with safe defaults)
 * and enabled monthly spending limits (budget_alerts table).
 * Fails gracefully when optional enterprise tables are not yet migrated.
 */
export async function checkResourceQuotaAndBudget(
  supabase: SupabaseClient | null,
  userId: string,
  kind: ResourceKind,
  projectedExtraInr = 0
): Promise<QuotaCheckResult> {
  if (!supabase) return { allowed: true };

  // 1. Check resource count quota
  try {
    const [quotaRes, countRes] = await Promise.all([
      supabase
        .from('service_quotas')
        .select('max_count')
        .eq('user_id', userId)
        .eq('resource_kind', kind)
        .maybeSingle(),
      supabase
        .from('resources')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('kind', kind)
        .neq('status', 'terminated'),
    ]);

    const configuredMax =
      !quotaRes.error && typeof quotaRes.data?.max_count === 'number'
        ? quotaRes.data.max_count
        : DEFAULT_RESOURCE_QUOTAS[kind];

    const currentCount = !countRes.error && typeof countRes.count === 'number' ? countRes.count : 0;
    if (typeof configuredMax === 'number' && currentCount >= configuredMax) {
      return {
        allowed: false,
        status: 429,
        error: `Quota reached: your account currently allows up to ${configuredMax} active ${kind} resources. Delete an unused resource or request a quota increase.`,
      };
    }
  } catch {
    // Non-fatal if optional quota table is unavailable
  }

  // 2. Check monthly spending limit from enabled budget alerts
  if (projectedExtraInr > 0) {
    try {
      const now = new Date();
      const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0)).toISOString();

      const [budgetsRes, usageRes] = await Promise.all([
        supabase
          .from('budget_alerts')
          .select('name, monthly_limit_inr, enabled')
          .eq('user_id', userId)
          .eq('enabled', true),
        supabase
          .from('transactions')
          .select('amount')
          .eq('user_id', userId)
          .eq('type', 'usage')
          .gte('created_at', monthStart),
      ]);

      if (!budgetsRes.error && Array.isArray(budgetsRes.data) && budgetsRes.data.length > 0) {
        const spent = (!usageRes.error && Array.isArray(usageRes.data) ? usageRes.data : [])
          .reduce((sum, row) => sum + Number(row.amount || 0), 0);

        for (const alert of budgetsRes.data) {
          const limit = Number(alert.monthly_limit_inr || 0);
          if (limit > 0 && spent + projectedExtraInr > limit) {
            return {
              allowed: false,
              status: 402,
              error: `Monthly spending limit "${alert.name}" (₹${limit.toFixed(2)}) would be exceeded (current month spend: ₹${spent.toFixed(2)}). Update your limit in Operations → Budgets to continue.`,
            };
          }
        }
      }
    } catch {
      // Non-fatal if optional budget_alerts table is not migrated
    }
  }

  return { allowed: true };
}
