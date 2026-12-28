import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isConfirmedBunnyZone, parseCdnPurge, purgeBunnyCache } from '../lib/cdnPurge.ts';

test('a full purge must be explicit and tagged requests cannot fall back to a full purge', () => {
  assert.deepEqual(parseCdnPurge({ mode: 'all' }), { mode: 'all' });
  assert.deepEqual(parseCdnPurge({ mode: 'tag', tag: 'build:v2' }), { mode: 'tag', tag: 'build:v2' });
  for (const invalid of [null, {}, { mode: 'tag' }, { mode: 'tag', tag: '*' }, { mode: 'tag', tag: '' }, { mode: 'all', tag: null }, { mode: 'all', id: 7 }]) {
    assert.equal(parseCdnPurge(invalid), null);
  }
});

test('a provider zone must be active and have a confirmed numeric ID', () => {
  const live = { status: 'running', status_detail: 'CWS Edge origin example.test · active', external_id: '12345' };
  assert.ok(isConfirmedBunnyZone(live));
  assert.equal(isConfirmedBunnyZone({ ...live, external_id: 'cws-cdn-sandbox' }), false);
  assert.equal(isConfirmedBunnyZone({ ...live, status_detail: 'CWS Edge origin example.test · sandbox' }), false);
  assert.equal(isConfirmedBunnyZone({ ...live, status: 'paused' }), false);
});

test('Bunny 204 is required; the exact tag is sent and no redirects are followed', async () => {
  const yes = await purgeBunnyCache('12345', { mode: 'tag', tag: 'build:v2' }, 'mock', async (url, init) => {
    assert.equal(url, 'https://api.bunny.net/pullzone/12345/purgeCache');
    assert.equal(init.redirect, 'error');
    assert.deepEqual(JSON.parse(init.body), { CacheTag: 'build:v2' });
    return new Response(null, { status: 204 });
  });
  assert.deepEqual(yes, { ok: true });
  const no = await purgeBunnyCache('12345', { mode: 'all' }, 'mock', async (_url, init) => {
    assert.equal(init.body, undefined);
    return new Response(null, { status: 202 });
  });
  assert.equal(no.status, 502);
});

test('Bunny rate limits and ambiguous timeouts are not success', async () => {
  const limited = await purgeBunnyCache('12345', { mode: 'all' }, 'mock', async () => new Response(null, { status: 429, headers: { 'Retry-After': '60' } }));
  assert.deepEqual([limited.ok, limited.status, limited.retryAfter], [false, 429, '60']);
  const timeout = await purgeBunnyCache('12345', { mode: 'all' }, 'mock', async () => { throw new DOMException('Timeout', 'TimeoutError'); });
  assert.deepEqual([timeout.ok, timeout.status], [false, 504]);
});
