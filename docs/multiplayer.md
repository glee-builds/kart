# Playing together

Up to 4 devices join one race with a 4-letter room code. One device is the host and runs the race. The others send it their steering. A small "relay" passes the messages between them and never reads them. There are two relays, and the game uses whichever you set up.

## Mode 1: Cloudflare relay (the public game)

Use this for the version on GitHub Pages, so friends on any network can join.

1. Open a terminal in the project folder and run: `cd cloudflare && npx wrangler deploy`
2. A browser window opens. Sign in to Cloudflare and allow it.
3. When it finishes it prints an address ending in `workers.dev`.
4. Copy that address into `RELAY_URL` in `src/config.js`, but start it with `wss://` instead of `https://`. Example: `wss://safari-sprint-relay.something.workers.dev`
5. Publish the game as usual.

To check it worked, open the printed address in a browser. It should say "Safari Sprint relay".

## Mode 2: Laptop mode (same wifi, no internet needed)

Use this at home with phones and tablets on the same wifi.

1. Once only: `npm install`
2. Each time: `npm run local`
3. The terminal prints one or more addresses like `http://192.168.1.20:8080`. Open that address on every device, including the laptop. The laptop serves the game and relays the race.
4. Keep the terminal open while playing. Press Ctrl+C to stop.

Pass another port if 8080 is busy: `node server/local.mjs 9000`.

## Limits

- Laptop mode uses plain `http`. iPhones and iPads only allow tilt steering on secure (`https`) pages, so in laptop mode they get on-screen steering buttons instead.
- In laptop mode everything stays on your home wifi. Nothing goes over the internet.
- The Cloudflare free tier is far more than a family needs, but it is not unlimited.
- A room holds one host and up to 3 guests. A fifth device is turned away.

## For programmers

The message format is described at the top of `cloudflare/worker.js` and `server/relay-core.mjs`. The browser side is `src/net/relay.js`. Tests: `npm test` covers laptop mode. To test the Cloudflare version, run `npx wrangler dev` in `cloudflare/`, then `RELAY_WORKER_URL=ws://localhost:8787 node --test tests/relay-worker.test.js`.
