import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { appendAuditLogResilient } from '@/lib/consoleDb';
import {
  createDnsRecord,
  deleteDnsRecord,
  listDnsRecords,
  listDnsZones,
  updateDnsRecord,
} from '@/lib/providers/cloudflare';
import { isProviderError } from '@/lib/providers/http';
import { checkRateLimit, clientRateLimitKey } from '@/lib/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_TYPES = new Set(['A', 'AAAA', 'CNAME', 'TXT', 'MX', 'NS'] as const);
type DnsType = 'A' | 'AAAA' | 'CNAME' | 'TXT' | 'MX' | 'NS';

function mapDnsError(error: unknown, fallback: string) {
  if (isProviderError(error)) {
    return NextResponse.json(
      { error: error.message, provider: error.provider, missing: error.missingEnv },
      { status: error.status }
    );
  }
  return NextResponse.json({ error: fallback }, { status: 502 });
}

export async function GET(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const zoneId = new URL(req.url).searchParams.get('zone_id')?.trim();
  try {
    if (zoneId) {
      if (!/^[a-f0-9]{32}$/i.test(zoneId)) {
        return NextResponse.json({ error: 'Invalid Cloudflare zone_id.' }, { status: 400 });
      }
      const records = await listDnsRecords(zoneId);
      return NextResponse.json({ records }, { headers: { 'Cache-Control': 'private, no-store' } });
    }
    const zones = await listDnsZones();
    return NextResponse.json({ zones }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return mapDnsError(error, 'Cloudflare DNS lookup failed.');
  }
}

export async function POST(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const rate = checkRateLimit(clientRateLimitKey(req, 'dns_write', authGate.userId), 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Try again shortly.' }, { status: 429 });
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const zoneId = typeof body.zone_id === 'string' ? body.zone_id.trim() : '';
  const type = typeof body.type === 'string' ? body.type.toUpperCase() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const ttl = body.ttl === undefined ? 1 : Number(body.ttl);
  const proxied = Boolean(body.proxied);

  if (!/^[a-f0-9]{32}$/i.test(zoneId)) {
    return NextResponse.json({ error: 'A valid Cloudflare zone_id is required.' }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(type as DnsType) || !name || name.length > 255 || !content || content.length > 2048) {
    return NextResponse.json({ error: 'Provide a valid DNS record type (A, AAAA, CNAME, TXT, MX, NS), name, and content.' }, { status: 400 });
  }
  if (!Number.isInteger(ttl) || (ttl !== 1 && (ttl < 60 || ttl > 86400))) {
    return NextResponse.json({ error: 'TTL must be 1 (auto) or between 60 and 86400 seconds.' }, { status: 400 });
  }

  try {
    const record = await createDnsRecord(zoneId, {
      type: type as DnsType,
      name,
      content,
      ttl,
      proxied,
      priority: typeof body.priority === 'number' && Number.isInteger(body.priority) ? body.priority : undefined,
    });
    await appendAuditLogResilient(authGate.supabase, authGate.userId, 'create', 'dns_record', record.id, `Created ${record.type} ${record.name}`);
    return NextResponse.json({ record }, { status: 201 });
  } catch (error) {
    return mapDnsError(error, 'Cloudflare DNS record creation failed.');
  }
}

export async function PATCH(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const rate = checkRateLimit(clientRateLimitKey(req, 'dns_write', authGate.userId), 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded. Try again shortly.' }, { status: 429 });
  }

  const body = await req.json().catch(() => ({})) as Record<string, unknown>;
  const zoneId = typeof body.zone_id === 'string' ? body.zone_id.trim() : '';
  const recordId = typeof body.record_id === 'string' ? body.record_id.trim() : '';
  const type = typeof body.type === 'string' ? body.type.toUpperCase() : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const content = typeof body.content === 'string' ? body.content.trim() : '';
  const ttl = body.ttl === undefined ? 1 : Number(body.ttl);
  const proxied = Boolean(body.proxied);

  if (!/^[a-f0-9]{32}$/i.test(zoneId) || !/^[a-f0-9]{32}$/i.test(recordId)) {
    return NextResponse.json({ error: 'Valid Cloudflare zone_id and record_id are required.' }, { status: 400 });
  }
  if (!ALLOWED_TYPES.has(type as DnsType) || !name || name.length > 255 || !content || content.length > 2048) {
    return NextResponse.json({ error: 'Provide a valid DNS record type (A, AAAA, CNAME, TXT, MX, NS), name, and content.' }, { status: 400 });
  }
  if (!Number.isInteger(ttl) || (ttl !== 1 && (ttl < 60 || ttl > 86400))) {
    return NextResponse.json({ error: 'TTL must be 1 (auto) or between 60 and 86400 seconds.' }, { status: 400 });
  }

  try {
    const record = await updateDnsRecord(zoneId, recordId, {
      type: type as DnsType,
      name,
      content,
      ttl,
      proxied,
      priority: typeof body.priority === 'number' && Number.isInteger(body.priority) ? body.priority : undefined,
    });
    await appendAuditLogResilient(authGate.supabase, authGate.userId, 'update', 'dns_record', record.id, `Updated ${record.type} ${record.name}`);
    return NextResponse.json({ record });
  } catch (error) {
    return mapDnsError(error, 'Cloudflare DNS record update failed.');
  }
}

export async function DELETE(req: Request) {
  const authGate = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in authGate) {
    return NextResponse.json({ error: authGate.response.error }, { status: authGate.response.status });
  }
  const { searchParams } = new URL(req.url);
  const zoneId = searchParams.get('zone_id')?.trim() || '';
  const recordId = searchParams.get('record_id')?.trim() || '';
  if (!/^[a-f0-9]{32}$/i.test(zoneId) || !/^[a-f0-9]{32}$/i.test(recordId)) {
    return NextResponse.json({ error: 'Valid zone_id and record_id are required.' }, { status: 400 });
  }
  try {
    await deleteDnsRecord(zoneId, recordId);
    await appendAuditLogResilient(authGate.supabase, authGate.userId, 'delete', 'dns_record', recordId, `Deleted DNS record ${recordId} from zone ${zoneId}`);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return mapDnsError(error, 'Cloudflare DNS record deletion failed.');
  }
}
