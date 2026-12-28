export type CdnPurge = { mode: 'all' } | { mode: 'tag'; tag: string };

export function parseCdnPurge(value: unknown): CdnPurge | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  const fields = Object.keys(input);
  if (input.mode === 'all' && fields.length === 1) return { mode: 'all' };
  if (input.mode === 'tag' && fields.length === 2 && typeof input.tag === 'string' &&
      /^[A-Za-z0-9._:-]{1,128}$/.test(input.tag)) return { mode: 'tag', tag: input.tag };
  return null;
}

export function isConfirmedBunnyZone(zone: { status: string; status_detail: string | null; external_id: string | null }): boolean {
  return zone.status === 'running' && zone.status_detail?.startsWith('CWS Edge origin ') === true &&
    zone.status_detail.endsWith(' · active') && typeof zone.external_id === 'string' &&
    /^[1-9]\d{0,15}$/.test(zone.external_id) && Number.isSafeInteger(Number(zone.external_id));
}

type PurgeResult = { ok: true } | { ok: false; status: number; error: string; retryAfter?: string };

export async function purgeBunnyCache(
  providerId: string, purge: CdnPurge, accessKey: string, request: typeof fetch = fetch,
): Promise<PurgeResult> {
  if (!/^[1-9]\d{0,15}$/.test(providerId) || !Number.isSafeInteger(Number(providerId))) {
    return { ok: false, status: 409, error: 'The Bunny pull-zone ID is not confirmed.' };
  }
  try {
    const response = await request(`https://api.bunny.net/pullzone/${providerId}/purgeCache`, {
      method: 'POST',
      headers: { AccessKey: accessKey, ...(purge.mode === 'tag' ? { 'Content-Type': 'application/json' } : {}) },
      ...(purge.mode === 'tag' ? { body: JSON.stringify({ CacheTag: purge.tag }) } : {}),
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000),
    });
    if (response.status === 204) return { ok: true };
    if (response.status === 404) return { ok: false, status: 409, error: 'Bunny no longer recognizes the pull zone; reconcile the record before retrying.' };
    if (response.status === 429) {
      const retryAfter = response.headers.get('Retry-After');
      return { ok: false, status: 429, error: 'Bunny rate-limited cache purging. Try again later.',
        ...((retryAfter && /^\d{1,5}$/.test(retryAfter)) ? { retryAfter } : {}),
      };
    }
    return { ok: false, status: 502, error: 'Bunny did not confirm the cache purge.' };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    return timedOut
      ? { ok: false, status: 504, error: 'The cache purge timed out; Bunny may still have applied it.' }
      : { ok: false, status: 502, error: 'Bunny did not confirm the cache purge.' };
  }
}
