/* Kashalo service worker: opens instantly from cache, refreshes in the background.
   Never caches /api (accounts and data), or anything from another site. */
const CACHE = 'kashalo-shell-v2'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './favicon.svg', './manifest.webmanifest'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

// The page sends the files it already loaded before this worker took over, so the very first
// visit is enough to open offline next time.
self.addEventListener('message', (e) => {
  const urls = e.data && e.data.type === 'cache-urls' ? e.data.urls : null
  if (!Array.isArray(urls)) return
  const same = urls.filter((u) => { try { const x = new URL(u); return x.origin === self.location.origin && !x.pathname.includes('/api/') } catch { return false } })
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(same.map((u) => c.match(u, { ignoreVary: true }).then((hit) => hit || c.add(u).catch(() => {}))))))
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return

  // Pages: network first so a new version shows up, the cached shell when offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return res })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./'))),
    )
    return
  }

  // Built files carry a hash in their name, so a cached copy is always right: cache first.
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok && res.type === 'basic') { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
      return res
    })),
  )
})
