// Safari Sprint service worker: lets the game load and run a solo race with no network.
// The VERSION and FILES block below is written by `npm run stamp`. Do not edit it by hand.
// Strategy: network-first (about 3 s), fall back to the saved copy. See docs/offline.md.

// STAMP:BEGIN
const VERSION = 'd01f875854';
const FILES = [
  './assets/apple-touch-icon.png',
  './assets/favicon-32.png',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/icon.svg',
  './index.html',
  './manifest.webmanifest',
  './src/config.js',
  './src/input/controls.js',
  './src/input/tilt.js',
  './src/install.js',
  './src/main.js',
  './src/net/cup.js',
  './src/net/protocol.js',
  './src/net/relay.js',
  './src/net/session.js',
  './src/net/smooth.js',
  './src/net/transport.js',
  './src/render/animals.js',
  './src/render/camera.js',
  './src/render/canvasSize.js',
  './src/render/effects.js',
  './src/render/fruit.js',
  './src/render/fxBox.js',
  './src/render/fxEdge.js',
  './src/render/fxMath.js',
  './src/render/fxParticles.js',
  './src/render/kartColor.js',
  './src/render/models.js',
  './src/render/preview.js',
  './src/render/rain.js',
  './src/render/renderer.js',
  './src/render/rich.js',
  './src/render/rideMath.js',
  './src/render/rides.js',
  './src/render/scenery.js',
  './src/render/spin.js',
  './src/render/springs.js',
  './src/render/streams.js',
  './src/render/sunShadows.js',
  './src/render/textures.js',
  './src/render/trackMesh.js',
  './src/render/tunnels.js',
  './src/render/worldlife.js',
  './src/render/worldscape.js',
  './src/sim/assist.js',
  './src/sim/bot.js',
  './src/sim/crossing.js',
  './src/sim/fruit.js',
  './src/sim/items.js',
  './src/sim/kart.js',
  './src/sim/race.js',
  './src/sim/track.js',
  './src/tracks/coral-coast.js',
  './src/tracks/frosty-peaks.js',
  './src/tracks/index.js',
  './src/tracks/jungle-falls.js',
  './src/tracks/moonlit-dunes.js',
  './src/tracks/savanna-loop.js',
  './src/tracks/sunset-canyon.js',
  './src/ui/hud.js',
  './src/ui/menus.js',
  './src/ui/playtime.js',
  './src/ui/records.js',
  './src/ui/sundown.js',
  './styles.css',
  './vendor/three.core.js',
  './vendor/three.module.js',
];
// STAMP:END

const CACHE = 'safari-sprint-' + VERSION;
const NETWORK_WAIT_MS = 3000;

self.addEventListener('install', (event) => {
  // Save every file from one moment. If any file fails, install fails and the old worker stays.
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      Promise.all(['./', ...FILES].map(async (url) => {
        const res = await fetch(new Request(url, { cache: 'reload' }));
        if (!res.ok) throw new Error(url + ' ' + res.status);
        await cache.put(url, res);
      }))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('safari-sprint-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // the relay and anything else cross-origin
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  event.respondWith(respond(req, url));
});

async function respond(req, url) {
  const cache = await caches.open(CACHE);
  // Ask the network to revalidate (the browser's own cache may be minutes old).
  // A navigation is saved under the page URL without its query string.
  const key = req.mode === 'navigate' ? url.origin + url.pathname : req;
  const net = fetch(url.href, { cache: 'no-cache' }).then((res) => {
    // Query-string variants of a file are not saved, so they cannot pile up.
    if (res.ok && res.type === 'basic' && (req.mode === 'navigate' || !url.search)) cache.put(key, res.clone());
    return res;
  });
  net.catch(() => {}); // a late failure after the timeout is not an error
  let res = null;
  try {
    res = await Promise.race([net, new Promise((done) => setTimeout(done, NETWORK_WAIT_MS))]);
  } catch (err) { /* offline: use the saved copy */ }
  if (res && res.ok) return res;
  const saved = (await cache.match(req, { ignoreSearch: true }))
    || (req.mode === 'navigate' ? await cache.match('./index.html') : null);
  // A brief hosting error (404, 5xx) must not replace a good saved copy.
  if (saved) return saved;
  if (res) return res;
  return net; // nothing saved: keep waiting for the network
}
