import { NextResponse } from 'next/server';
import { requireAuthenticatedUser } from '@/lib/apiWallet';
import { getResourceResilient } from '@/lib/consoleDb';
import { isConfirmedBunnyZone, parseCdnPurge, purgeBunnyCache } from '@/lib/cdnPurge';

const headers = { 'Cache-Control': 'private, no-store' };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers });

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireAuthenticatedUser(req, 'cdn:write');
  if ('response' in auth) return fail(auth.response.error, auth.response.status);
  const { id } = await context.params;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) return fail('A valid pull-zone record ID is required.', 400);
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return fail('Content-Type must be application/json.', 415);
  }
  const length = req.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > 512)) return fail('Purge request is too large.', 413);
  const raw = await req.text().catch(() => null);
  if (raw === null) return fail('Invalid purge request body.', 400);
  if (raw.length > 512) return fail('Purge request is too large.', 413);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return fail('Invalid purge request JSON.', 400); }
  const purge = parseCdnPurge(body);
  if (!purge) return fail('Choose an explicit full purge or provide one exact cache tag (1–128 characters).', 400);

  const zone = await getResourceResilient(auth.supabase, auth.userId, id);
  if (!zone || zone.kind !== 'cdn') return fail('Pull zone not found.', 404);
  if (!zone.external_id || !isConfirmedBunnyZone(zone)) return fail('Only confirmed Bunny pull zones support cache purging.', 409);
  if (!zone.table || zone.table === 'memory') return fail('Durable pull-zone ownership could not be verified.', 503);
  const accessKey = process.env.BUNNY_PURGE_API_KEY || process.env.BUNNY_API_KEY;
  if (!accessKey) return fail('Bunny cache purging is not configured.', 503);

  const result = await purgeBunnyCache(zone.external_id, purge, accessKey);
  if (result.ok === false) {
    return NextResponse.json({ error: result.error }, {
      status: result.status, headers: { ...headers, ...(result.retryAfter ? { 'Retry-After': result.retryAfter } : {}) },
    });
  }
  return NextResponse.json({ acknowledged: true, scope: purge.mode }, { headers });
}
