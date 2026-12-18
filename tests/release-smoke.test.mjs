import assert from 'node:assert/strict';
import test from 'node:test';
import { checkRelease } from '../scripts/check-release.mjs';

const origin = 'https://www.sewsiness.com';
const html = () => new Response('<!doctype html><title>Sewsiness</title>', {
  headers: { 'content-type': 'Text/HTML; charset=utf-8' },
});
const health = () => Response.json({ ok: true, service: 'madam-studio' });

test('checks only the three public entry points without following redirects', async () => {
  const seen = [];
  const results = await checkRelease(origin, { request: async (url, options) => {
    seen.push(url.href);
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal instanceof AbortSignal);
    return url.pathname === '/api/health' ? health() : html();
  } });
  assert.deepEqual(seen, [origin + '/api/health', origin + '/', origin + '/academy']);
  assert.ok(results.every(({ ok }) => ok));
});

test('flags wrong app identity, redirects and server errors separately', async () => {
  const results = await checkRelease(origin, { request: async ({ pathname }) => {
    if (pathname === '/api/health') return Response.json({ ok: true, service: 'other' });
    if (pathname === '/') return new Response(null, { status: 302, headers: { location: '/login' } });
    return new Response('unavailable', { status: 503 });
  } });
  assert.deepEqual(results.map(({ reason }) => reason), [
    'unexpected Sewsiness health response', 'HTTP 302', 'HTTP 503',
  ]);
});

test('rejects credentials, subpaths, cleartext remote origins, and query strings', async () => {
  for (const url of ['https://u:p@example.com', 'https://example.com/academy', 'http://example.com', 'https://example.com/?x=1']) {
    await assert.rejects(checkRelease(url), /bare HTTPS origin/);
  }
});

test('rejects non-HTML pages and reports request failures', async () => {
  const results = await checkRelease(origin, { request: async ({ pathname }) => {
    if (pathname === '/api/health') return health();
    if (pathname === '/') return Response.json({ ok: true });
    throw new Error('network unavailable');
  } });
  assert.deepEqual(results.map(({ reason }) => reason), [undefined, 'unexpected content type', 'network unavailable']);
});
