/* Rainbow Cube Remote - service worker.
 *
 * Two jobs:
 *   1. Offline. The cube is controlled over Bluetooth, not the network, so there is no
 *      reason for this page to need the internet once it has loaded. Cached, it opens
 *      and works with Wi-Fi off, mobile data off, or the host machine switched off.
 *   2. Installability. Chrome wants a service worker with a fetch handler before it
 *      will treat the page as an installable app rather than a bookmark.
 *
 * Caching strategy, deliberately:
 *   - Navigations are NETWORK FIRST. Edit index.html, reload, and you see the new
 *     version immediately when online; the cache is only the fallback. A cache-first
 *     shell would strand you on a stale page until the cache version was bumped.
 *   - Everything else (icons, fonts) is CACHE FIRST and refreshed in the background.
 *     Those change almost never and are the slow part of a cold load.
 *
 * BUMP `CACHE` WHENEVER THE PRECACHE LIST CHANGES. Old caches are deleted on activate,
 * so a bump is how superseded files actually leave the device.
 */

// v3, 5 Dec 2026: the manifest is now NETWORK FIRST — see the note on the fetch handler.
// (v2 renamed the app to "PV Cube" and bumping the version was not enough, which is what
// prompted v3.)
const CACHE = 'cube-remote-v3';

// Same-origin files worth having before they are first asked for.
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

// Google Fonts. Both of these origins send permissive CORS headers, so the responses
// are real (not opaque) and can be cached and reused. Without them the page still
// renders - the CSS lists system-ui fallbacks for every family - it just looks plainer.
const FONT_ORIGINS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // addAll() is all-or-nothing: one 404 and nothing is cached at all. Each file is
      // added on its own so a missing icon cannot cost us the offline page.
      .then((cache) => Promise.all(
        SHELL.map((url) => cache.add(url).catch(() => {
          console.warn('[sw] precache skipped:', url);
        }))
      ))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function cacheFirst(request) {
  return caches.open(CACHE).then((cache) =>
    cache.match(request).then((hit) => {
      const net = fetch(request).then((res) => {
        if (res && res.ok) cache.put(request, res.clone());
        return res;
      }).catch(() => hit);           // offline: the hit is the answer, or undefined
      return hit || net;
    })
  );
}

// fallbackToShell: only a navigation should be answered with index.html when the network
// and the cache both miss. Handing index.html back in place of a manifest would serve HTML
// under a JSON content type, which is worse than a clean failure.
function networkFirst(request, fallbackToShell) {
  return caches.open(CACHE).then((cache) =>
    fetch(request)
      .then((res) => {
        if (res && res.ok) cache.put(request, res.clone());
        return res;
      })
      .catch(() =>
        cache.match(request).then((hit) => {
          if (hit) return hit;
          return fallbackToShell ? cache.match('./index.html') : Response.error();
        })
      )
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try { url = new URL(req.url); } catch (e) { return; }

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, true));
    return;
  }

  // THE MANIFEST IS NETWORK FIRST, and it is worth knowing why.
  //
  // Chrome reads it once, at install time, and Google's build service bakes the name and
  // icon into a signed Android package. A stale manifest therefore does not merely look
  // wrong for a moment — it names the app wrongly until the next uninstall and reinstall.
  //
  // It cost exactly that on 5 December 2026. The app was renamed to "PV Cube" and the
  // cache version was bumped, but on the install load the PREVIOUS service worker was
  // still the controller and answered the manifest request from its own cache. Chrome read
  // the old name and minted a package called "Cube". Bumping the version does nothing when
  // the old worker is the one doing the serving; not caching it first does.
  if (url.origin === self.location.origin && url.pathname.endsWith('.webmanifest')) {
    event.respondWith(networkFirst(req, false));
    return;
  }

  if (url.origin === self.location.origin || FONT_ORIGINS.indexOf(url.origin) !== -1) {
    event.respondWith(cacheFirst(req));
  }
  // anything else falls through to the network untouched
});
