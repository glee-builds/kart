# Offline play and updates

Once the game has been opened online, it loads and plays a solo race with no network. Racing together still needs a network.

## Pieces

- `sw.js` is the service worker. Its `VERSION` and `FILES` block is written by `tools/stamp.mjs`.
- `src/install.js` registers `./sw.js`. It does nothing on `?net=local` or `?nosw`, on plain http (the laptop mode), or where service workers do not exist. It checks for a new version at load and whenever the app returns to the front.
- All URLs are relative, so it works under `https://<owner>.github.io/kart/`.

## What the worker does

- **Install:** saves every file in `FILES` (plus `./`) into a cache named `safari-sprint-<VERSION>`, bypassing the browser's own cache. If any file fails, the install fails and the old version keeps running.
- **Activate:** deletes older `safari-sprint-*` caches, then takes over open pages (`skipWaiting` and `clients.claim`), so no second reload is needed.
- **Fetch:** same-origin GET requests are network-first. The worker asks the server to revalidate and waits up to 3 seconds. A good answer is returned and saved to the cache. On failure or timeout it returns the saved copy (ignoring the query string); a page load with nothing saved falls back to the saved `index.html`. If nothing is saved at all, it keeps waiting for the network.
- WebSockets, non-GET requests and cross-origin requests (the relay) are never touched.

## Why updates cannot get stuck

Online devices always get the files from the network, never from the cache. The browser re-checks `sw.js` itself (registered with `updateViaCache: 'none'`), so a changed `VERSION` installs a new complete cache by itself.

## If the network drops while loading

Each file is taken from the network if it answers in time, otherwise from the saved set. During an update, a drop can mean some modules come from the new network and others from the saved older set. The saved set is always one complete version (installed in one go), so the mix is at most "new files plus a complete older set". Where the files fit together, the game runs. Where an old file no longer fits a new one (for example a renamed export), the page fails to start. A reload with network, or the new worker finishing its install, fixes it with nothing to clear. This is rare (an update, and a drop at that moment), so we accept it rather than add a loader that swaps versions.

## The rich look is online only

`rich/` (the `?look=rich` test) is deliberately left out of `FILES`, so players who never use the flag never download it. It therefore needs a network the first time it is used. The worker's usual handling of same-origin requests applies, so it may keep a copy of rich files it has fetched, but nothing promises that. `tests/offline.test.js` lets a dynamic `import()` point into `rich/` and fails for anything else that is not listed.

## Developer rule

After changing, adding or removing any game file (`index.html`, `styles.css`, `manifest.webmanifest`, `assets/`, `vendor/`, `src/`), run:

    npm run stamp

`tests/offline.test.js` fails with "run npm run stamp" if you forget. Without a new `VERSION`, phones may keep the older saved files until their next online visit refreshes each file, and the new files will be missing offline.

## Not covered

iOS home-screen apps cannot be tested here. Known: iOS keeps its own cache for home-screen apps and may clear saved data for sites not opened for a while, so open the game online now and then.
