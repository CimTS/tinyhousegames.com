/* global self, caches */
const RELEASE_MANIFEST_SHA256 = 'ff3ed6dfc638ada8352b2ccc567159a0fbb8de438e736990f059918520792ea3'; // Updated by tools/precache.mjs.
const scope = new URL(self.registration.scope);
const cachePrefix = `pools-release:${scope.href}:`;
const cacheName = cachePrefix + RELEASE_MANIFEST_SHA256;

async function verifiedResponse(path, expectedHash) {
  const url = new URL(path, scope);
  const response = await fetch(url, {
    cache: 'reload',
    credentials: 'same-origin',
    redirect: 'error',
  });
  if (!response.ok) {
    throw new Error(`Unable to download ${path} (${response.status}).`);
  }
  const bytes = await response.clone().arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const actualHash = Array.from(new Uint8Array(digest), byte => (
    byte.toString(16).padStart(2, '0')
  )).join('');
  if (actualHash !== expectedHash) {
    throw new Error(`Integrity check failed for ${path}.`);
  }
  return response;
}

async function prepareRelease() {
  const manifest = await verifiedResponse('precache.json', RELEASE_MANIFEST_SHA256);
  const { files } = await manifest.json();
  // Download and check the entire release before writing any of it.
  const assets = await Promise.all(Object.entries(files).map(async ([path, hash]) => [
    new URL(path, scope).href,
    await verifiedResponse(path, hash),
  ]));
  const cache = await caches.open(cacheName);
  try {
    for (const [url, response] of assets) {
      await cache.put(url, response);
    }
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}

async function withByteRange(response, request) {
  const range = request.headers.get('Range');
  if (!range || !/^bytes=/i.test(range) || range.includes(',')) return response;

  const validator = request.headers.get('If-Range');
  if (validator) {
    const header = validator.startsWith('"') ? 'ETag' : 'Last-Modified';
    if (response.headers.get(header) !== validator) return response;
  }

  const bytes = await response.arrayBuffer();
  const size = bytes.byteLength;
  const [, first = '', last = ''] = /^bytes=(\d*)-(\d*)$/i.exec(range) ?? [];
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = first && last ? Math.min(Number(last), size - 1) : size - 1;
  const headers = new Headers(response.headers);
  headers.set('Accept-Ranges', 'bytes');
  // Cache bodies have already been decoded by the browser.
  headers.delete('Content-Encoding');
  headers.delete('Transfer-Encoding');

  if (start > end) {
    headers.set('Content-Range', `bytes */${size}`);
    headers.set('Content-Length', '0');
    return new Response(null, { status: 416, headers });
  }

  headers.set('Content-Range', `bytes ${start}-${end}/${size}`);
  headers.set('Content-Length', String(end - start + 1));
  return new Response(bytes.slice(start, end + 1), { status: 206, headers });
}

self.addEventListener('install', event => {
  // Waiting lets every open tab finish using its current set of game files.
  event.waitUntil(prepareRelease());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const releaseCaches = (await caches.keys()).filter(name => name.startsWith(cachePrefix));
    await Promise.all(releaseCaches.filter(name => name !== cacheName).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== scope.origin ||
      !url.pathname.startsWith(scope.pathname)) return;

  url.search = '';
  url.hash = '';
  if (url.pathname === scope.pathname) {
    url.pathname += 'index.html';
  }
  // Every game request stays in this release, even when the server is newer.
  event.respondWith(caches.match(url.href, { cacheName }).then(response => (
    response ? withByteRange(response, event.request) :
      new Response('This file is unavailable in the installed release.', { status: 404 })
  )));
});
