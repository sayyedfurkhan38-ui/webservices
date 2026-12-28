import { timingSafeEqual } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  appendAuditLogResilient,
  deleteResourceResilient,
  listAuditLogsResilient,
  normalizeResource,
  updateResourceResilient,
} from '@/lib/consoleDb';
import { deletePullZone, purgePullZone } from '@/lib/providers/bunny';
import { deleteR2Bucket } from '@/lib/providers/cloudflare';
import { deleteE2ENode, getE2ENode, runE2ENodeAction } from '@/lib/providers/e2e';
import { isProviderError, ProviderError } from '@/lib/providers/http';
import { deleteNeonProject } from '@/lib/providers/neon';
import { deleteUpstashDatabase } from '@/lib/providers/upstash';
import type { CloudResource } from '@/lib/types';

export type ControlPlaneAction =
  | 'start'
  | 'stop'
  | 'reboot'
  | 'copy_endpoint'
  | 'view_logs'
  | 'terminate'
  | 'purge_cache';

export const CONTROL_PLANE_ACTIONS = new Set<ControlPlaneAction>([
  'start',
  'stop',
  'reboot',
  'copy_endpoint',
  'view_logs',
  'terminate',
  'purge_cache',
]);

export function isControlPlaneAction(value: unknown): value is ControlPlaneAction {
  return typeof value === 'string' && CONTROL_PLANE_ACTIONS.has(value as ControlPlaneAction);
}

export function isControlPlaneTokenConfigured(): boolean {
  return Boolean(process.env.CWS_CONTROL_PLANE_TOKEN?.trim());
}

export function verifyControlPlaneToken(request: Request): { ok: true } | { ok: false; status: 401 | 503; error: string } {
  const configured = process.env.CWS_CONTROL_PLANE_TOKEN?.trim();
  if (!configured) {
    return { ok: false, status: 503, error: 'CWS_CONTROL_PLANE_TOKEN is not configured.' };
  }
  const authHeader = request.headers.get('authorization') || '';
  const supplied = Buffer.from(authHeader);
  const expected = Buffer.from(`Bearer ${configured}`);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    return { ok: false, status: 401, error: 'Unauthorized control-plane request.' };
  }
  return { ok: true };
}

export async function findResourceForControlPlane(
  supabase: SupabaseClient,
  idOrExternalId: string
): Promise<(CloudResource & { user_id: string }) | null> {
  for (const field of ['id', 'external_id'] as const) {
    const { data, error } = await supabase
      .from('resources')
      .select('*')
      .eq(field, idOrExternalId)
      .neq('status', 'terminated')
      .maybeSingle();
    if (!error && data && typeof data.user_id === 'string') {
      return { ...normalizeResource(data as Record<string, unknown>), user_id: data.user_id };
    }
  }
  return null;
}

export interface ControlPlaneActionResult {
  status: number;
  body: Record<string, unknown>;
}

export async function executeResourceAction(
  supabase: SupabaseClient | null,
  userId: string,
  resource: CloudResource,
  action: ControlPlaneAction,
  options?: { actor?: 'user' | 'control_plane'; reason?: string }
): Promise<ControlPlaneActionResult> {
  const providerId = resource.external_id || '';
  const actorTag = options?.actor === 'control_plane' ? 'Control Plane' : 'User';

  const mapError = (error: unknown, fallback: string): ControlPlaneActionResult => {
    if (isProviderError(error)) {
      return {
        status: error.status,
        body: { error: error.message, provider: error.provider, missing: error.missingEnv },
      };
    }
    return { status: 502, body: { error: fallback } };
  };

  if (action === 'copy_endpoint') {
    if (resource.kind === 'compute' || resource.kind === 'gpu') {
      if (!providerId || providerId.startsWith('cws-')) {
        return { status: 409, body: { error: 'No verified provider node ID is linked to this instance.' } };
      }
      try {
        const node = await getE2ENode(providerId);
        const endpoint = node.public_ip || node.private_ip;
        if (!endpoint) {
          return { status: 404, body: { error: 'E2E Networks has not assigned an IP address yet.' } };
        }
        return { status: 200, body: { endpoint } };
      } catch (error) {
        return mapError(error, 'Could not fetch endpoint from E2E Networks.');
      }
    }
    if (resource.kind === 'storage') {
      const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
      if (!accountId) return { status: 503, body: { error: 'CLOUDFLARE_ACCOUNT_ID is not configured.' } };
      return {
        status: 200,
        body: {
          endpoint: `https://${accountId}.r2.cloudflarestorage.com/${encodeURIComponent(providerId || resource.name)}`,
        },
      };
    }
    if (resource.kind === 'cdn') {
      return { status: 200, body: { endpoint: `https://${resource.name}.b-cdn.net` } };
    }
    return {
      status: 501,
      body: { error: `Endpoint lookup is not supported for ${resource.kind} resources via the control plane.` },
    };
  }

  if (action === 'view_logs') {
    const events = await listAuditLogsResilient(supabase, userId, 200);
    const resourceEvents = events.filter((event) => event.target_id === resource.id).slice(0, 50);
    const lines = resourceEvents.length > 0
      ? resourceEvents.map((event) => `${event.created_at} [${event.event_type}] ${event.summary}`).join('\n')
      : 'No persisted activity events recorded for this resource yet.';
    return {
      status: 200,
      body: {
        source: 'console_audit_logs',
        provider_log_streaming: false,
        logs: lines,
        events: resourceEvents,
        note: 'Showing real persisted audit events for this resource. Live VM/container stdout streaming is not exposed by the configured provider APIs.',
      },
    };
  }

  if (action === 'purge_cache') {
    if (resource.kind !== 'cdn') {
      return { status: 400, body: { error: 'Cache purge is only available for CDN pull zones.' } };
    }
    if (!/^\d+$/.test(providerId)) {
      return { status: 409, body: { error: 'No verified Bunny.net pull zone ID linked.' } };
    }
    try {
      await purgePullZone(providerId);
      await appendAuditLogResilient(supabase, userId, 'purge_cache', 'cdn', resource.id, `${actorTag}: purged cache on ${resource.name}`);
      return { status: 200, body: { ok: true, purged: true } };
    } catch (error) {
      return mapError(error, 'Could not purge CDN cache.');
    }
  }

  if (action === 'terminate') {
    try {
      if (resource.kind === 'compute' || resource.kind === 'gpu') {
        if (!providerId || providerId.startsWith('cws-')) {
          throw new ProviderError('E2E Networks', 'No verified E2E Networks node ID linked to this instance.', { status: 409 });
        }
        await deleteE2ENode(providerId);
      } else if (resource.kind === 'storage') {
        await deleteR2Bucket(providerId || resource.name);
      } else if (resource.kind === 'cdn') {
        if (!/^\d+$/.test(providerId)) {
          throw new ProviderError('Bunny.net CDN', 'No verified Bunny.net pull zone ID linked to this zone.', { status: 409 });
        }
        await deletePullZone(providerId);
      } else if (resource.kind === 'database') {
        if (!providerId || providerId.startsWith('cws-sql-')) {
          throw new ProviderError('Neon PostgreSQL', 'No verified Neon project ID linked to this database.', { status: 409 });
        }
        await deleteNeonProject(providerId);
      } else if (resource.kind === 'cache') {
        if (!providerId) {
          throw new ProviderError('Upstash Redis', 'No verified Upstash database_id linked to this cache.', { status: 409 });
        }
        await deleteUpstashDatabase(providerId);
      }
    } catch (error) {
      return mapError(error, `Could not terminate ${resource.kind} resource at upstream provider.`);
    }

    await deleteResourceResilient(supabase, userId, resource.id);
    await appendAuditLogResilient(
      supabase,
      userId,
      'terminate',
      resource.kind,
      resource.id,
      `${actorTag}: terminated ${resource.name}${options?.reason ? ` (${options.reason})` : ''}`
    );
    return { status: 200, body: { ok: true, status: 'terminated' } };
  }

  // start / stop / reboot are supported via E2E Networks for compute/gpu only
  if (resource.kind !== 'compute' && resource.kind !== 'gpu') {
    return {
      status: 501,
      body: {
        error: `Action "${action}" is NOT AVAILABLE for ${resource.kind} resources through the configured provider API.`,
      },
    };
  }

  if (!providerId || providerId.startsWith('cws-')) {
    return { status: 409, body: { error: 'No verified E2E Networks node ID linked to this instance.' } };
  }

  const e2eAction = action === 'start' ? 'power_on' : action === 'stop' ? 'power_off' : 'reboot';
  try {
    const result = await runE2ENodeAction(providerId, e2eAction);
    if (action === 'stop' && (!result.confirmed || result.status !== 'paused')) {
      await appendAuditLogResilient(
        supabase,
        userId,
        'stop_unconfirmed',
        resource.kind,
        resource.id,
        `${actorTag}: STOP requested on E2E node ${providerId}, provider status still "${result.provider_status}"`
      );
      return {
        status: 502,
        body: {
          ok: false,
          confirmed: false,
          status: result.status,
          provider_status: result.provider_status,
          error: `E2E Networks did not confirm stop yet (provider status: ${result.provider_status}).`,
        },
      };
    }

    const nextStatus = result.status === 'paused' ? 'paused' : 'running';
    const statusDetail = [
      `E2E Networks · ${resource.size} · ${action} ${result.confirmed ? 'confirmed' : 'requested'} (${result.provider_status})`,
      options?.reason || null,
    ].filter(Boolean).join(' · ');
    await updateResourceResilient(supabase, userId, resource.id, {
      status: nextStatus,
      status_detail: statusDetail,
    });
    await appendAuditLogResilient(
      supabase,
      userId,
      action,
      resource.kind,
      resource.id,
      `${actorTag}: ${action.toUpperCase()} ${result.confirmed ? 'confirmed' : 'requested'} on E2E node ${providerId} (${result.provider_status})${options?.reason ? ` (${options.reason})` : ''}`
    );
    return {
      status: 200,
      body: {
        ok: true,
        confirmed: result.confirmed,
        status: nextStatus,
        provider_status: result.provider_status,
        status_detail: statusDetail,
      },
    };
  } catch (error) {
    return mapError(error, `E2E Networks ${action} action failed.`);
  }
}
