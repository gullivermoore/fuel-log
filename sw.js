// Fuel Log: open the app from the phone's own copy, then check for a newer one in the background.
// Your data never passes through here: requests to Google Apps Script are left alone.
const CACHE = 'fuel-v4.2';   // v4.2 (23 Dec 2026): new name clears old copies; must match the name in index.html's update check
const PAGE = './index.html';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all([
      fetch(PAGE + '?fresh=' + Date.now(), { cache: 'no-store' }).then((res) => { if (!res.ok) throw new Error('page'); return c.put(PAGE, res); }),
      c.addAll(['./icon.png', './manifest.webmanifest'])
    ]))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function refreshPage(cached, clientId) {
  const res = await fetch(PAGE + '?fresh=' + Date.now(), { cache: 'no-store' });   // the query skips GitHub's 10 minute server cache
  if (!res.ok) return res;
  const copy = res.clone();
  const changed = cached && (await cached.clone().text()) !== (await res.clone().text());
  await (await caches.open(CACHE)).put(PAGE, copy);
  if (changed) {
    await new Promise((r) => setTimeout(r, 1500));   // give the page time to start listening
    (await self.clients.matchAll({ type: 'window' })).forEach((c) => c.postMessage('updated'));
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  const font = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== location.origin && !font) return;
  if (url.search && !font && req.mode !== 'navigate') return;   // update checks (?fresh=) always go to the network and are never saved

  if (req.mode === 'navigate') {
    const cached = caches.match(PAGE);
    const fresh = cached.then((c) => refreshPage(c, e.resultingClientId));
    e.respondWith(cached.then((c) => c || fresh));
    e.waitUntil(fresh.catch(() => {}));
    return;
  }
  // icon, manifest and fonts: use the saved copy, fetch once if there is none
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
    return res;
  })));
});
