# How Safari Sprint is put together

Plain HTML, CSS and JavaScript modules. No framework, no build step. Three.js is copied into `vendor/`.

## Layers

```
src/config.js      every tunable number; the racers, karts and items lists
src/tracks/        one data file per track, plus the list of tracks
src/sim/           the race itself: pure functions on plain objects, no browser APIs
src/net/           rooms and syncing; wraps the sim in a "session"
src/net/cup.js      the cup (a race on every track, points by place) as pure functions; the session applies them
src/render/        Three.js drawing of whatever the session reports
src/ui/            menus and the on-screen race display (HTML over the canvas)
src/input/         keyboard, touch buttons, tilt
src/main.js        wires the layers together
```

Rule: `sim` imports only `config` and other `sim` files. `render`, `ui` and `input` never import `net` or change race state; they read a **view** and report input. That is what keeps new tracks, items and screens cheap to add.

## Conventions

- Metres, seconds, radians. Ground plane is x and z, y is up.
- Heading `h`: forward = (sin h, cos h). Turning left increases `h`.
- Input: `{ steer, gas, brake, use }`. `steer` is -1 (full left) .. 1 (full right). `gas`, `brake`, `use` are 0 or 1. `use` is 1 while the Item button is held: the item is kept while held and fired on release (the kart reports `holding`).
- Track coordinates: `s` metres along the lap, `lat` metres left of the centre line.
- Fixed sim step `TICK` (1/60 s).

## Contracts

### sim/track.js (written)
`buildTrack(def)`, `locate(track, x, z, hint)`, `pointAt(track, s, lat)`, `gridSlot(track, k)`, `lapDelta(track, s1, s0)`.

### sim/race.js
```js
createRace(track, players, { laps, seed })   // players: [{ id, name, racer, kart, assist, autoGas, isBot }]
stepRace(race, inputs, dt)                   // inputs: { [id]: input }; mutates race; bots drive themselves
race = {
  phase: 'countdown' | 'racing' | 'finished',
  time,            // seconds; runs from -COUNTDOWN, GO at 0
  laps,
  karts: [kart],   // same order as players
  boxes: [{ id, x, z, s, lat, active }],        // item boxes
  hazards: [{ id, type, x, z, owner }],         // puddles on the road
  events: [{ type, id, ... }],                  // things that happened this step (for sound and effects); cleared each step
}
kart = {
  id, x, z, h, v, steer,           // steer = smoothed wheel angle -1..1, for drawing
  s, lat, hint, prog,              // prog = total metres raced (negative on the grid)
  lap,                             // 1-based, capped at laps
  place,                           // 1-based
  finished, finishTime,
  offroad,                         // boolean
  item,                            // id of held item or null
  holding,                         // true while the Item button keeps the item (the UI may see it absent)
  rolling,                         // seconds left on the item roulette, 0 when settled
  boost, bubble, comet, spin,      // seconds remaining of each effect
  lane,                            // guided steering's current target lane (-1..1)
}
```
`phase` becomes `finished` when every human has finished (or 20 s after the first finisher); unfinished karts are placed by `prog`.

### Round A additions
- `createRace(track, players, { laps, seed, speed })`: `speed` is an id from `config.SPEEDS`; `race.speed` holds it and `race.fruit` is the fruit on the road (`sim/fruit.js`: `createFruit`, `stepFruit`). A race holds up to `config.FIELD` karts; a room holds up to `MAX_PLAYERS` people.
- `kartSpec(player, laps, speed)`: `spec.pace` is the class's scale, already applied to every speed in the spec.
- Kart: `fruit` (0..`FRUIT.max`, adds top speed) and `trick` (1 after a fresh Brake press in the air, until landing). Events: `fruit`, `spill`, `trick`.
- Lobby and view carry `speed`; the view carries `fruit: [{ id, x, z, active }]`. On the wire a snapshot's `f` is one 0 or 1 per fruit.
- A track lists fruit as `fruit: [{ at, lane, n }]`; `node tools/track-check.mjs` checks the placement.
- `springs: [{ at, lane }]`: one-lane bouncy pads that launch like a ramp (`config.SPRING`, `RAMP`). Events: `spring` (and `jump`).
- `streams: [{ from, to, lane }]`: strips that keep a kart's boost up while it drives in them (`config.STREAM`). Events: `stream` on entry.

### Look and feel additions
- Kart: `slide` (-1, 0, 1: sliding through a right or left bend) and `charge` (seconds charged). `slideLevel(charge)` in `sim/kart.js` gives 0, 1 or 2. Numbers in `config.SLIDE`. Events: `slide`, `mini`.
- Render: pure helpers in `render/fxMath.js` and `render/kartColor.js`; particles in `render/fxParticles.js`; the item crate in `render/fxBox.js`; trackside life in `render/worldlife.js` and the horizon in `render/worldscape.js`.
- Screens leave room for the notch and home indicator through `--sat`, `--sab`, `--sal`, `--sar` in `styles.css`; a screen that cannot fit scrolls, nothing is clipped.

### sim/kart.js
`stepKart(kart, input, track, spec, dt)`: one kart, one step, no other karts. `spec` = `{ ...PHYS scaled by the chosen kart, assist, autoGas }`. Used by the race and by a guest's own-kart prediction, so it must depend only on its arguments.

### sim/assist.js
`guide(kart, input, track, dt) -> input`: guided steering. Returns the input to feed `stepKart`.

### sim/items.js
Item boxes, the roulette, using an item, hazards, kart-to-kart bumps. Each item is one entry in a table keyed by the ids in `config.ITEMS`.

### sim/bot.js
`botInput(kart, race, track) -> input`.

### net/session.js
```js
createSession({ mode: 'solo' | 'host' | 'join', code, profile, net }) -> Promise<session>
session = {
  myId, code, isHost,
  lobby: { players: [{ id, name, racer, kart, assist, autoGas, isHost, isBot }], trackId, laps, bots, locked },
  phase: 'lobby' | 'countdown' | 'racing' | 'finished',
  setProfile(patch), setOptions(patch) /* host: trackId, laps, bots, cup, locked (locked refuses new players; a returning guest still gets its seat) */, start() /* host */, toLobby() /* host */,
  setInput(input),
  update(nowMs) -> view,          // call once per animation frame
  on(name, fn),                   // 'lobby', 'phase', 'event', 'error', 'closed'
  close(),
}
view = { phase, time, laps, track, karts: [kart + { name, racer, kartId, isMe, isBot }], me, boxes, hazards }
```
Solo play is a host session nobody joined. The host runs the sim and sends snapshots `SNAP_HZ` times a second; guests send input, draw other karts a moment in the past (interpolated), and predict their own kart with `stepKart`, easing toward the host's answer.

`net` option: `{ kind: 'relay', url }` or `{ kind: 'local' }`. `relay` is a WebSocket to a relay that passes messages between the host and the guests (a Cloudflare Worker, or a laptop running `npm run local`; see `docs/multiplayer.md`). `local` uses BroadcastChannel between tabs of one browser, for tests.

### render/renderer.js
`createRenderer(canvas) -> { setTrack(track), render(view, dt), resize(), dispose() }`

### ui/menus.js, ui/hud.js, input/controls.js
```js
createMenus(root, { onSolo(profile), onHost(profile), onJoin(code, profile) })
  -> { showTitle(msg), showLobby(session), showResults(view, session), hide() }
createHud(root, { onExit, onLeave, onLobby }) -> { update(view), show(), hide(), toast(text, ms), openSheet({ others, host }), closeSheet(), sheetOpen }
createControls(root) -> { read() -> input, setScheme('buttons' | 'tilt'), setItem(icon, holding), calibrate(), show(), hide() }
```

## Orientation and leaving a race

Every screen works upright (portrait) and sideways. `styles.css` has the landscape layout first and one `@media (orientation: portrait)` block at the end; the race buttons sit in the bottom band in portrait (Item and Gas on the right, Brake above Item, arrows on the left). Tilt steering reads gravity, so it needs no orientation switch; `controls.js` zeroes the wheel again 0.4 s after the device is turned mid-race.

The exit button (and Escape) opens the "Leave the race?" sheet; the race does not pause. "Leave race" calls `session.close()` and shows the title. A guest who leaves is replaced by a computer racer on the host; a host who leaves sends `closed`, so guests land on the title with "The host left, so the race is over." A host racing with others also gets "Back to the lobby" (`session.toLobby()`), which takes everyone back.

## The rich look test

`?look=rich` draws Savanna Loop with models from `rich/models/`. `main.js` calls `loadRich()` (`render/rich.js`) in the background and hands the result to `renderer.setLook(lib)`, which rebuilds the karts and the scenery. `buildKart(racer, kart, lib)` and `buildScenery(track, lib)` keep the same output shape with or without it, so nothing else has to know. Without the flag, `richWanted()` is the only code that runs. Details: `docs/rich-look.md`.

## Adding things

- **A track:** copy `src/tracks/savanna-loop.js`, edit, add to `src/tracks/index.js`. A tunnel entry needs a `style` ('rock', 'falls' or 'cave'; see the format notes in `savanna-loop.js`), which `render/tunnels.js` uses to pick its look. `node tools/track-check.mjs` and the track tests check it. When an existing track's road changes shape, raise its `layout` number: `ui/records.js` then drops the best time and best lap saved for the old shape (the best place and its trophy stay).
- **A racer:** add an entry in `config.RACERS`. Also add its driver in `DRIVERS` in `render/models.js` (without one it is drawn as a plain critter) and its menu face in `FACES` in `ui/menus.js`. Computer racers are named after the racer they drive.
- **A kart:** add an entry in `config.KARTS` with a `shape`. Also add that shape's body in `BODIES` and its wheels in `WHEEL` in `render/models.js`, and its icon in `KART_ART` in `ui/menus.js` (an unknown shape falls back to the leaf buggy).
- **An item:** add an entry in `config.ITEMS` and its `use` in `ITEM_TABLE` in `sim/items.js`. Optional: its look in the hand in `HELD` in `render/effects.js`. An item that leaves something on the road also needs a `HAZARD_TABLE` entry in `sim/items.js` and a `HAZARD_VISUALS` entry (and its prop) in `render/effects.js`.
- **A kart timer** (a number of seconds that counts down, like `boost`): add it to `TIMER_KEYS` in `sim/kart.js`, which starts it at 0 and counts it down. To have guests see it, also add its name to `KART_FIELDS` in `net/protocol.js`, at the end so the wire order stays the same (the session's `TIMERS` then follow by themselves). `tests/kart-fields.test.js` checks that the lists agree.

## Look

Sunny safari: cream and deep-green panels, a sunny yellow main button, leafy green second button, chunky rounded shapes. Panels are opaque and big text has a dark outline so it reads over the bright sky and golden grass. All colours are in the `:root` block of `styles.css`. `dev/ui.html?bg=light` previews the menus over a bright scene.

## Balance and catch-up

- **Racer strengths and kart trade-offs** are numbers in `config.RACERS[].perk` and `config.KARTS`. `kartSpec` (sim/kart.js) folds them into each kart; the picker reads the same numbers for its one-line description.
- **Catch-up** has two parts, both in config: item odds that improve with place and distance (`ITEMS[].weight`, `ITEM_RULES.gapFull`) and a little extra top speed for whoever is behind (`CATCH_UP`).
- **CPU racers** get a different pace each (`BOT.paces`) that swells and fades, so the field spreads out and the order changes.
- **Checking it:** `node tools/race-stats.mjs [races]` runs seeded races with no screen and prints the first-to-last gap, lead changes, how a simulated player finishes, and the win rate of every racer and kart with equal drivers. Run it after changing any of the numbers above; picks should stay near 25% wins.
