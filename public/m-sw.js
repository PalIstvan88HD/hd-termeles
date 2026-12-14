// A telefonos felület (/m) offline gyorsítótára. Csak megbízható https-en működik (a telefonra telepített
// HD-Termelés tanúsítvánnyal); http-n vagy el nem fogadott tanúsítványnál a böngésző nem engedi regisztrálni.
// Szabály: az oldal és a statikus fájlok hálózatról jönnek, ha van kapcsolat (és frissítik a tárolt példányt);
// kapcsolat nélkül a tárolt példány. Az /api és /_hd kéréseket nem tároljuk (azokat az alkalmazás sorba állítja).
const CACHE = 'hd-terepi-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e =>
  e.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  ),
);
self.addEventListener('fetch', e => {
  const req = e.request,
    url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/_hd/')) return;
  e.respondWith(
    fetch(req)
      .then(res => {
        // csak a sikeres, nem átirányított válaszokat tároljuk (a belépőoldalt nem)
        if (res.ok && !res.redirected && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then(c => c.put(req.mode === 'navigate' ? '/m' : req, copy));
        }
        return res;
      })
      .catch(() =>
        caches
          .match(req.mode === 'navigate' ? '/m' : req)
          .then(
            r => r || new Response('Nincs kapcsolat, és ez az oldal még nincs a telefonon tárolva.', { status: 503 }),
          ),
      ),
  );
});
