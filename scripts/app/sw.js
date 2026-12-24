// Keeps the app's own files on the phone, so it opens without a connection.
// It never touches /api/, never stores training data, and only answers for files in this build's list.
const FILES = new Map(__FILES__), CACHE = 'aiac-files', ROOT = new URL('./', self.location.href).href;
const key = path => `${ROOT}${path}?h=${FILES.get(path)}`;
const digest = async body => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', body)), b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);

async function keep(cache, path) {
  if (await cache.match(key(path))) return;
  const response = await fetch(ROOT + path, {cache:'no-cache'}); if (!response.ok) throw Error(path);
  // A half-finished deployment can mix two versions: then keep the old app and try again later.
  const body = await response.arrayBuffer(); if (await digest(body) !== FILES.get(path)) throw Error(`${path} is from another version`);
  await cache.put(key(path), new Response(body, {headers:response.headers}));
}
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE), left = [...FILES.keys()];
  await Promise.all(Array.from({length:6}, async () => { while (left.length) await keep(cache, left.pop()); }));
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE), wanted = new Set([...FILES.keys()].map(key));
  for (const request of await cache.keys()) if (!wanted.has(request.url)) await cache.delete(request);
})()));
self.addEventListener('message', event => { if (event.data === 'use-new-version') self.skipWaiting(); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url); if (event.request.method !== 'GET' || !url.href.startsWith(ROOT)) return;
  const path = url.pathname.slice(new URL(ROOT).pathname.length); if (!FILES.has(path)) return;
  event.respondWith(caches.open(CACHE).then(cache => cache.match(key(path))).then(saved => saved ?? fetch(event.request)));
});
