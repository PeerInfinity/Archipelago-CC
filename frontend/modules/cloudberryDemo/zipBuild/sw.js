// sw.js — serves the Cloudberry build you gave the Cloudberry panel (a dropped ZIP, a picked folder, or
// a build imported from another site). The panel stores each file in Cache Storage
// `apcc-cloudberry-build` under <this folder>/play/<path>; this worker answers ONLY GET requests under
// <this folder>/play/ from there (the query string is ignored, so play/index.html?embed=1 works).
// Every other request — bridge.js, packs/, the app itself — is left alone (no respondWith), and the
// app page is outside this worker's scope (this folder), so it is never controlled.
// Nothing is fetched from the network for play/: a file not in your build is a 404 in words.
//
// Adapted from PeerInfinity/cloudberry-kingdom-fna-revival, branch `browser`, commit 9bbf8ba
// (loader/sw.js, authored in that fork, 7ce5ea6). Changes: AP-CC's own cache name; the version line.
//
// ⚠ A classic script with NO imports: it is fetched by URL (never bundled), in the ES-module boot,
// the bundled boot and on Pages alike. Keep CACHE in step with buildStore.js (a unit test pins it).
//
// UPDATES: install → skipWaiting and activate → clients.claim, so a changed sw.js takes over the
// next time the panel registers it (registered with updateViaCache 'none', so the browser always
// re-checks the script). The stored build is in Cache Storage, which belongs to the origin, not to
// a worker version: it survives every update.
const SW_VERSION = 1;
const CACHE = 'apcc-cloudberry-build';
const PLAY = new URL('./play/', self.registration.scope).href;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

// The panel (and the tests) ask which version is live.
self.addEventListener('message', (e) => {
  if (e.data === 'cloudberry-sw-version') e.source?.postMessage?.({ cloudberrySwVersion: SW_VERSION, script: self.location.href });
});

self.addEventListener('fetch', (e) => {
  const url = e.request.url.split('#')[0];
  if (!url.startsWith(PLAY) || e.request.method !== 'GET') return;
  e.respondWith((async () => {
    const path = new URL(url).pathname;
    const key = path.endsWith('/') ? path + 'index.html' : path;
    const cache = await caches.open(CACHE);
    const hit = await cache.match(new URL(key, self.location.origin).href, { ignoreSearch: true });
    return hit || new Response(`Not in your Cloudberry build: ${path}\n`, { status: 404, headers: { 'Content-Type': 'text/plain' } });
  })());
});
