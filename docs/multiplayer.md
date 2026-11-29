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
- If the host's connection drops, the race ends for everyone (see below).

## The relay's limits

The Cloudflare relay refuses some requests so it cannot be misused.

- **Origin.** A browser must come from `https://glee-builds.github.io`, or from `localhost`, `127.0.0.1` or `[::1]` on any port. Any other web page gets a 403. Requests with no Origin (Node tools, tests) are allowed.
- **Room codes.** Only four letters from `BCDFGHJKMNPQRSTVWXYZ` reach a room. Other paths get a 404 and wake nothing.
- **Connection attempts.** 60 a minute per address, then a 429. A household reconnecting stays far under this.
- **Messages.** A socket that sends more than 1,500 messages in 10 seconds is closed with 1008 "Too many messages". Real play is about 20 a second from the host and 30 from a guest.
- **Adding an origin.** In the Cloudflare dashboard, open the Worker, then Settings, Variables, and add `ALLOWED_ORIGINS` with a comma separated list such as `https://games.example.org`. No code change is needed.
- **Deploying.** The rate limit needs Wrangler 4.36.0 or later. Redeploy with `cd cloudflare && npx wrangler deploy`.

## When the connection drops

- **A guest's connection drops** (phone changes network, brief signal loss). The guest shows "reconnecting" and joins the same room again, with a growing pause between tries, for up to 20 seconds. After that it gives up and shows the usual "closed" message. The host keeps that seat for 30 seconds. A CPU driver steers the kart meanwhile. When the guest returns it gets the same seat, the same kart and its place in the race, and the CPU driver stops. The guest proves it is the same device with a random secret it made when it first joined (`token` in its hello message, with its old player id). After 30 seconds, or with a wrong secret, a returning guest is a normal new join (and is turned away if the race has started).
- **A guest who leaves on purpose** (sends `bye`) frees the seat at once, as before: a CPU driver takes the kart and the others see "X left".
- **The host's screen sleeps or its tab is hidden.** A guest that hears nothing from the host for 2 seconds shows a "waiting for the host" notice (`session.link` is `'stalled'`) and holds its view still instead of driving off alone. When the host wakes, snapshots resume and the guest carries on. The host does not try to simulate the gap: a pause longer than 1 second is skipped, so the race resumes where it stopped. The 30 second seat timer also does not run during that pause.

`session.link` is `'ok'`, `'stalled'` or `'reconnecting'` (always `'ok'` for the host and solo), and `session.on('link', fn)` fires when it changes.

### What cannot be fixed without changing the relay

If the host's connection drops, the relay closes the room (every guest is closed with 4001 "Host left"), so the race ends for everyone. The relay change to make later: when the host socket closes, keep the room for 30 seconds and let a host connect again with the same code (and a secret) to take it back, closing the guests only after that. The browser side could then rejoin the host the same way it rejoins a guest.

## Cup

The host can turn on a cup (`session.setOptions({ cup: true })`): one race on every track, starting with the chosen one, with points by place from `CUP.points` in `src/config.js`. CPU racers score too, and keep the same racers and names for the whole cup.

- `lobby.cup` is `null`, or `{ round, of, order, points, last, done }`. `order` is the track ids, `points` is the total per player id, `last` is what the latest race gave each id, and `done` is true after the final race. It is plain JSON, and the host sends it to guests with every lobby message. The host sends it before the finish snapshot, so a guest always has the new points when its race ends.
- While a cup is on, the track follows the cup and `setOptions({ trackId })` is ignored.
- After a race the host calls `session.next()`: it starts the next race straight away, or after the last race sets `done` and goes to the lobby, where the screen shows the final standings. Starting a race from the lobby when `done` is true begins a fresh cup with points reset. `session.toLobby()` in the middle of a cup keeps points and round. `setOptions({ cup: false })` clears it. Guests' `next()` does nothing.
- A guest who leaves keeps their points. A guest who joins mid-cup starts at 0.

## For programmers

The message format, limits and close codes live once in `cloudflare/rules.js`; `cloudflare/worker.js` and `server/relay-core.mjs` both import it. The browser side is `src/net/relay.js`. Tests: `npm test` covers laptop mode. To test the Cloudflare version, run `npx wrangler dev` in `cloudflare/`, then `RELAY_WORKER_URL=ws://localhost:8787 node --test tests/relay-worker.test.js`.

The tests that cover dropped connections, stalls and the cup are `tests/net-resilience.test.js` and `tests/net-cup.test.js`. The `local` transport has a test hook: `session.cutLink()` on a guest drops its connection, and `net.blocked = true` stops that guest joining again until set back to `false` (`net.backoff` and `net.rejoinMs` shorten the retry timing).
