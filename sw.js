const C = 'animevault-v20';
const SHELL = ['./','index.html','css/app.css','js/app.js','js/data.js','js/config.js','js/icons.js','js/cat.js','manifest.json','icons/banner.jpg','icons/icon-192.png','icons/icon-512.png','icons/favicon-32.png','icons/apple-touch-icon.png','icons/maskable-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(C).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
const KEEP = [C, 'av-media', 'av-flags'];
// Portadas, fuentes y Firebase no cambian: se descargan una sola vez
const FIXED = ['s4.anilist.co', 'fonts.googleapis.com', 'fonts.gstatic.com', 'www.gstatic.com'];
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => !KEEP.includes(n)).map(n => caches.delete(n)))).then(() => self.clients.claim())));
const get = (req, name, opts) => fetch(req, opts).then(r => {
  if (r.ok || (r.type === 'opaque' && new URL(req.url).hostname === 'fonts.googleapis.com')) { const copy = r.clone(); caches.open(name).then(c => c.put(req, copy)); }
  return r;
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (FIXED.includes(u.hostname)) return e.respondWith(caches.match(e.request).then(hit => hit || get(e.request, 'av-media')));
  if (u.origin !== location.origin) return;
  const stored = () => caches.match(e.request, {ignoreSearch: true});
  const network = () => get(e.request, C, {cache: 'no-cache'}).catch(stored);
  // En modo sin datos se usa lo guardado; si no, la versión más nueva
  e.respondWith(caches.open('av-flags').then(c => c.match('saver-flag')).then(on => on ? stored().then(hit => hit || network()) : network()));
});
