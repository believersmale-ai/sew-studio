#!/usr/bin/env node
import { pathToFileURL } from 'node:url';

const probes = [
  { path: '/api/health', type: 'application/json' },
  { path: '/', type: 'text/html' },
  { path: '/academy', type: 'text/html' },
];

export async function checkRelease(base, { request = fetch, timeout = 10_000 } = {}) {
  const origin = new URL(base);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if ((origin.protocol !== 'https:' && !(loopback && origin.protocol === 'http:')) ||
      origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Use a bare HTTPS origin, such as https://www.sewsiness.com.');
  }
  return Promise.all(probes.map(async (probe) => {
    try {
      const response = await request(new URL(probe.path, origin), {
        headers: { accept: probe.type },
        redirect: 'manual',
        signal: AbortSignal.timeout(timeout),
      });
      try {
        if (response.status !== 200) throw new Error('HTTP ' + response.status);
        const mediaType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        if (mediaType !== probe.type) throw new Error('unexpected content type');
        if (probe.path === '/api/health') {
          const health = await response.json();
          if (health?.ok !== true || health?.service !== 'madam-studio') {
            throw new Error('unexpected Sewsiness health response');
          }
        }
        return { path: probe.path, ok: true };
      } finally {
        if (response.body && !response.bodyUsed) await response.body.cancel().catch(() => {});
      }
    } catch (error) {
      return { path: probe.path, ok: false, reason: error.message };
    }
  }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node scripts/check-release.mjs https://www.sewsiness.com');
    const results = await checkRelease(process.argv[2]);
    for (const result of results) {
      console.log(result.ok ? 'PASS ' + result.path : 'FAIL ' + result.path + ': ' + result.reason);
    }
    if (!results.every((result) => result.ok)) process.exitCode = 1;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
