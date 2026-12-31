// Offline support: registers the service worker. No UI. A new version reloads the page from the title screen.
// Skipped for ?net=local and ?nosw (tests, development) and where service workers are unavailable
// (plain http on a LAN address, as the laptop mode uses).
const q = new URLSearchParams(location.search);
const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

if ('serviceWorker' in navigator && secure && q.get('net') !== 'local' && !q.has('nosw')) {
  // When a new version takes over while the game is open, load it at once, so nobody has to close the app to
  // get an update. Only from a menu, never mid-race or in a lobby with others; then it waits for the title page.
  // The very first install (no worker was in charge yet) is not an update.
  const hadWorker = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadWorker || reloading) return;
    const tryReload = () => {
      if (reloading || !document.querySelector('.screen.title, .screen.timeup')) return false;
      reloading = true;
      location.reload();
      return true;
    };
    if (!tryReload()) { const wait = setInterval(() => { if (tryReload()) clearInterval(wait); }, 3000); }
  });
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    // Look for a new version now and whenever the app comes back to the front
    // (a home-screen app can stay open for days).
    reg.update().catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update().catch(() => {});
    });
  }).catch(() => {});
}
