/* Lets the app open with no connection. Holds pages and libraries only, never account data. */
const CACHE = 'cease-shell-v1';
const PAGES = ['index.html', 'login.html', 'today.html', 'weekly.html', 'summary.html', 'settings.html', 'activity-setup.html', 'offline.js'];
const LIBRARIES = ['https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2'];
const LIBRARY_HOSTS = ['cdn.jsdelivr.net', 'cdn.sheetjs.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

// A response that was redirected cannot be handed to a page load, so rebuild it
async function clean(response) {
  if (!response.redirected) return response;
  return new Response(await response.blob(), { status: response.status, headers: response.headers });
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(PAGES.concat(LIBRARIES).map(async url => {
      try {
        const response = await fetch(url, { cache: 'no-cache' });
        if (response.ok) await cache.put(url, await clean(response));
      } catch (e) {}
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('cease-shell-') && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

// The newest copy when there is a connection, the saved one when there is not
async function ours(request) {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(request.url.split(/[?#]/)[0], await clean(response.clone()));
    return response;
  } catch (error) {
    const url = new URL(request.url);
    let path = url.origin + url.pathname;
    if (path.endsWith('/')) path += 'index.html';
    const saved = await cache.match(path) || await cache.match(path + '.html') || await cache.match(path.replace(/\.html$/, ''));
    if (saved) return saved;
    throw error;
  }
}

async function library(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request.url);
  const latest = fetch(request).then(response => {
    if (response.ok || response.type === 'opaque') cache.put(request.url, response.clone());
    return response;
  });
  if (saved) { latest.catch(() => {}); return saved; }
  return latest;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) event.respondWith(ours(request));
  else if (LIBRARY_HOSTS.includes(url.hostname)) event.respondWith(library(request));
});
