// Offline support: registers the service worker. No UI.
// Skipped for ?net=local and ?nosw (tests, development) and where service workers are unavailable
// (plain http on a LAN address, as the laptop mode uses).
const q = new URLSearchParams(location.search);
const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

if ('serviceWorker' in navigator && secure && q.get('net') !== 'local' && !q.has('nosw')) {
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    // Look for a new version now and whenever the app comes back to the front
    // (a home-screen app can stay open for days).
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
}
