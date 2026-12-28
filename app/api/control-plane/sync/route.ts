import { NextResponse } from 'next/server';
import { getResilientSupabaseClient } from '@/lib/consoleDb';
import { verifyControlPlaneToken } from '@/lib/controlPlane';
import { recordProviderHealth } from '@/lib/controlPlaneJobs';
import { listPullZones } from '@/lib/providers/bunny';
import { getE2EConfig, listE2ENodes } from '@/lib/providers/e2e';
import { listNeonProjects } from '@/lib/providers/neon';
import { listUpstashDatabases } from '@/lib/providers/upstash';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface DriftedItem {
  resource_id: string;
  name: string;
  kind: string;
  external_id: string;
  local_status: string;
  provider_status: string;
}

interface MissingItem {
  resource_id: string;
  name: string;
  kind: string;
  external_id: string;
  provider: string;
}

function normalizeE2EStatus(raw: string): 'running' | 'paused' {
  const lower = raw.toLowerCase();
  if (lower.includes('off') || lower.includes('stop') || lower.includes('halt') || lower.includes('pause')) {
    return 'paused';
  }
  return 'running';
}

export async function POST(request: Request) {
  const headers = { 'Cache-Control': 'no-store' };
  const authCheck = verifyControlPlaneToken(request);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status, headers });
  }

  const supabase = getResilientSupabaseClient();
  if (!supabase) {
    return NextResponse.json({ error: 'Supabase service-role persistence is not configured.' }, { status: 503, headers });
  }

  const { data: rows, error } = await supabase
    .from('resources')
    .select('id, user_id, name, kind, external_id, status, status_detail')
    .neq('status', 'terminated')
    .limit(2000);

  if (error) {
    return NextResponse.json({ error: 'Could not read resources from Supabase.' }, { status: 503, headers });
  }

  const resources = rows || [];
  const drifted: DriftedItem[] = [];
  const missingAtProvider: MissingItem[] = [];
  const skippedUnconfigured: string[] = [];
  const providerErrors: Record<string, string> = {};
  let synced = 0;

  // 1. E2E Networks (compute & gpu)
  if (getE2EConfig()) {
    const start = Date.now();
    try {
      const nodes = await listE2ENodes();
      const byId = new Map(nodes.map((n) => [String(n.id), n]));
      await recordProviderHealth(supabase, {
        provider: 'e2e_networks',
        status: 'operational',
        latencyMs: Date.now() - start,
        detail: `Listed ${nodes.length} nodes`,
      });
      for (const r of resources) {
        if (r.kind !== 'compute' && r.kind !== 'gpu') continue;
        const ext = typeof r.external_id === 'string' ? r.external_id : '';
        if (!ext || ext.startsWith('cws-')) continue;
        const remote = byId.get(ext);
        if (!remote) {
          missingAtProvider.push({ resource_id: r.id, name: r.name, kind: r.kind, external_id: ext, provider: 'e2e_networks' });
          continue;
        }
        const remoteStatus = normalizeE2EStatus(remote.status || '');
        if (remoteStatus !== r.status) {
          drifted.push({
            resource_id: r.id,
            name: r.name,
            kind: r.kind,
            external_id: ext,
            local_status: r.status,
            provider_status: remote.status,
          });
          await supabase
            .from('resources')
            .update({
              status: remoteStatus,
              status_detail: `E2E Networks · synced (${remote.status})${remote.public_ip ? ` · ${remote.public_ip}` : ''}`,
            })
            .eq('id', r.id);
        }
        synced += 1;
      }
    } catch (err) {
      providerErrors.e2e_networks = err instanceof Error ? err.message : 'Sync failed';
      await recordProviderHealth(supabase, {
        provider: 'e2e_networks',
        status: 'unavailable',
        latencyMs: Date.now() - start,
        detail: providerErrors.e2e_networks,
      });
    }
  } else {
    skippedUnconfigured.push('e2e_networks');
  }

  // 2. Bunny.net CDN
  if (process.env.BUNNY_API_KEY?.trim()) {
    const start = Date.now();
    try {
      const zones = await listPullZones();
      const byId = new Map(zones.map((z) => [String(z.id), z]));
      await recordProviderHealth(supabase, {
        provider: 'bunny_cdn',
        status: 'operational',
        latencyMs: Date.now() - start,
        detail: `Listed ${zones.length} pull zones`,
      });
      for (const r of resources) {
        if (r.kind !== 'cdn') continue;
        const ext = typeof r.external_id === 'string' ? r.external_id : '';
        if (!/^\d+$/.test(ext)) continue;
        const remote = byId.get(ext);
        if (!remote) {
          missingAtProvider.push({ resource_id: r.id, name: r.name, kind: r.kind, external_id: ext, provider: 'bunny_cdn' });
          continue;
        }
        const remoteStatus = remote.enabled ? 'running' : 'paused';
        if (remoteStatus !== r.status) {
          drifted.push({
            resource_id: r.id,
            name: r.name,
            kind: r.kind,
            external_id: ext,
            local_status: r.status,
            provider_status: remote.enabled ? 'enabled' : 'disabled',
          });
          await supabase
            .from('resources')
            .update({ status: remoteStatus })
            .eq('id', r.id);
        }
        synced += 1;
      }
    } catch (err) {
      providerErrors.bunny_cdn = err instanceof Error ? err.message : 'Sync failed';
      await recordProviderHealth(supabase, {
        provider: 'bunny_cdn',
        status: 'unavailable',
        latencyMs: Date.now() - start,
        detail: providerErrors.bunny_cdn,
      });
    }
  } else {
    skippedUnconfigured.push('bunny_cdn');
  }

  // 3. Neon PostgreSQL
  if (process.env.NEON_API_KEY?.trim()) {
    const start = Date.now();
    try {
      const projects = await listNeonProjects();
      const byId = new Map(projects.map((p) => [p.id, p]));
      await recordProviderHealth(supabase, {
        provider: 'neon_postgres',
        status: 'operational',
        latencyMs: Date.now() - start,
        detail: `Listed ${projects.length} projects`,
      });
      for (const r of resources) {
        if (r.kind !== 'database') continue;
        const ext = typeof r.external_id === 'string' ? r.external_id : '';
        if (!ext || ext.startsWith('cws-sql-')) continue;
        if (!byId.has(ext)) {
          missingAtProvider.push({ resource_id: r.id, name: r.name, kind: r.kind, external_id: ext, provider: 'neon_postgres' });
          continue;
        }
        synced += 1;
      }
    } catch (err) {
      providerErrors.neon_postgres = err instanceof Error ? err.message : 'Sync failed';
      await recordProviderHealth(supabase, {
        provider: 'neon_postgres',
        status: 'unavailable',
        latencyMs: Date.now() - start,
        detail: providerErrors.neon_postgres,
      });
    }
  } else {
    skippedUnconfigured.push('neon_postgres');
  }

  // 4. Upstash Redis
  if (process.env.UPSTASH_API_KEY?.trim() && process.env.UPSTASH_EMAIL?.trim()) {
    const start = Date.now();
    try {
      const dbs = await listUpstashDatabases();
      const byId = new Map(dbs.map((d) => [d.database_id, d]));
      await recordProviderHealth(supabase, {
        provider: 'upstash_redis',
        status: 'operational',
        latencyMs: Date.now() - start,
        detail: `Listed ${dbs.length} databases`,
      });
      for (const r of resources) {
        if (r.kind !== 'cache') continue;
        const ext = typeof r.external_id === 'string' ? r.external_id : '';
        if (!ext) continue;
        if (!byId.has(ext)) {
          missingAtProvider.push({ resource_id: r.id, name: r.name, kind: r.kind, external_id: ext, provider: 'upstash_redis' });
          continue;
        }
        synced += 1;
      }
    } catch (err) {
      providerErrors.upstash_redis = err instanceof Error ? err.message : 'Sync failed';
      await recordProviderHealth(supabase, {
        provider: 'upstash_redis',
        status: 'unavailable',
        latencyMs: Date.now() - start,
        detail: providerErrors.upstash_redis,
      });
    }
  } else {
    skippedUnconfigured.push('upstash_redis');
  }

  // Never silently delete customer resources during reconciliation; report missing items explicitly.
  return NextResponse.json({
    ok: true,
    checked_at: new Date().toISOString(),
    synced,
    drifted,
    missing_at_provider: missingAtProvider,
    skipped_unconfigured: skippedUnconfigured,
    provider_errors: providerErrors,
  }, { headers });
}
