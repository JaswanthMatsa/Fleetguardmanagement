// Lets the app open when the signal drops. Live data, sign-in and the camera always go to the network.
const CACHE = 'fleetguard-2';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.add('/')).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || /^\/(api|socket\.io)\//.test(url.pathname)) return;
  const keep = (key) => (r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(key, copy)); } return r; };
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).then(keep('/')).catch(() => caches.match('/')));
  else if (url.pathname.startsWith('/assets/')) e.respondWith(caches.match(e.request).then((hit) => hit ?? fetch(e.request).then(keep(e.request)))); // file names change with their content
});
