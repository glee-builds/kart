// Every tunable number and every piece of pick-list content lives here.
// A racer, kart or item is one entry in its list here, plus its look and behaviour elsewhere:
// see "Adding things" in docs/architecture.md.

export const TICK = 1 / 60; // sim step, seconds
export const SNAP_HZ = 20; // host snapshots per second
export const MAX_PLAYERS = 4; // people in one room
export const FIELD = 8; // karts in a race: CPU racers fill the seats people leave empty
// The public relay that lets devices find each other by room code
// (see docs/multiplayer.md). Empty turns racing together off.
export const RELAY_URL = 'wss://safari-sprint-relay.glee-builds.workers.dev';

export const COUNTDOWN = 3; // seconds before GO

// Driving feel. Units: metres, seconds, radians.
export const PHYS = {
  maxSpeed: 22,
  accel: 11,
  brake: 28,
  reverseMax: 7,
  coast: 5, // slow-down with no gas
  turnRate: 2.1, // rad/s at full steer, at speed
  steerResponse: 9, // how fast the wheel follows the input
  offroadMax: 16, // top speed on the grass (road top speed is 22)
  offroadDrag: 9, // how fast the grass pulls speed down to offroadMax
  wallMargin: 4, // barrier sits this far outside the road edge
  kartRadius: 1.5,
  boostSpeed: 31,
};

// The on-screen steering arrows. A press starts at `start` of full steering and grows to full over
// `ramp` seconds, so a tap is a small nudge and only a long hold steers all the way. Keys and tilt are not changed.
export const BUTTON_STEER = { start: 0.2, ramp: 1.6 };

// The most laps a race can have. The tracks are long, so two laps is already a full race.
export const MAX_LAPS = 2;

// Guided steering (the easy setting). The kart mostly follows the road by itself (see playerHelp);
// the player's steering only chooses a lane.
export const ASSIST = {
  lookahead: 0.55, // seconds of travel to aim ahead
  minLook: 7, // metres
  laneRate: 0.9, // lanes per second a CPU racer moves its target lane
  playerLaneRate: 0.55, // the same for a player: slower, so wild steering wobbles less
  playerHelp: 0.75, // share of the steering guided steering does for a player; the rest is the player's own wheel
  // The player picks how much help: the same share, by level. A profile's `guide` is one of these keys;
  // a missing or unknown one gets playerHelp. At 1 the kart follows the road by itself.
  levels: { low: 0.5, medium: 0.75, high: 1 },
  laneLimit: 0.62, // fraction of the half-width the target lane may reach
  cornerSlow: 0.86, // speed factor in the tightest corners
};

// `color` is the racer's team colour: scarf, kart paint, minimap dot.
// `perk` is the racer's one strength: small multipliers that kartSpec folds
// into the kart (see sim/kart.js for the keys). Each is worth about the same;
// `node tools/race-stats.mjs` shows how evenly they finish.
export const RACERS = [
  { id: 'cheetah', name: 'Dash', animal: 'Cheetah cub', color: '#ffb020', accent: '#fff0c2', strength: 'Quick off the line', perk: { accel: 1.6 } },
  { id: 'elephant', name: 'Peanut', animal: 'Baby elephant', color: '#4aa8ff', accent: '#d4ebff', strength: 'Shrugs off hits', perk: { tough: 0.5 } },
  { id: 'penguin', name: 'Waddles', animal: 'Penguin', color: '#ff5d8f', accent: '#ffd6e3', strength: 'Loves boost pads', perk: { padTime: 1.22 } },
  { id: 'raccoon', name: 'Bandit', animal: 'Raccoon', color: '#9b6bff', accent: '#e2d6ff', strength: 'Lucky with items', perk: { luck: 0.2 } },
  { id: 'giraffe', name: 'Stretch', animal: 'Giraffe', color: '#37c871', accent: '#cff5de', strength: 'Longer rockets', perk: { boostTime: 1.3 } },
  { id: 'zebra', name: 'Zigzag', animal: 'Zebra', color: '#ef4444', accent: '#ffd4d4', strength: 'Great at catching up', perk: { catchUp: 2.5, luck: 0.15 } },
  { id: 'lion', name: 'Roary', animal: 'Lion cub', color: '#14b8a6', accent: '#c8f3ee', strength: 'Fastest on a clear road', perk: { speed: 1.015 } },
  { id: 'hippo', name: 'Splash', animal: 'Hippo', color: '#a3d42a', accent: '#e8f7c2', strength: 'Puddles and rain are no bother', perk: { immune: ['puddle', 'cloud'] } },
];

// Karts trade one thing for another, never enough to decide a race.
// speed / accel / turn / boost / offroad are multipliers on PHYS; the bars in
// the picker are drawn from these numbers.
export const KARTS = [
  { id: 'leaf', name: 'Leaf Buggy', shape: 'leaf', speed: 1.0, accel: 1.0, turn: 1.0 },
  { id: 'log', name: 'Log Racer', shape: 'log', speed: 1.009, accel: 0.9, turn: 0.95 },
  { id: 'sled', name: 'Ice Sled', shape: 'sled', speed: 0.992, accel: 1.2, turn: 1.05 },
  { id: 'banana', name: 'Banana Boat', shape: 'banana', speed: 0.99, accel: 1.0, turn: 0.98, boost: 1.04 },
  { id: 'coconut', name: 'Coconut Cruiser', shape: 'coconut', speed: 0.995, accel: 1.08, turn: 1.1 },
  { id: 'jeep', name: 'Safari Jeep', shape: 'jeep', speed: 1.0, accel: 0.95, turn: 0.98, offroad: 1.2 },
  // Earned with trophies (a 1st, 2nd or 3rd best place on a track in a speed class; see ui/records.js).
  // `unlock` is how many trophies it takes. Stats stay as close to the others as the first six.
  { id: 'shell', name: 'Shell Racer', shape: 'shell', speed: 1.0, accel: 1.02, turn: 1.0, unlock: 1 },
  { id: 'pod', name: 'Seed Pod', shape: 'pod', speed: 1.004, accel: 1.05, turn: 1.02, unlock: 3 },
  { id: 'drum', name: 'Drum Roller', shape: 'drum', speed: 1.006, accel: 0.98, turn: 1.0, boost: 1.03, unlock: 5 },
];
export const kartUnlocked = (kart, trophies) => !(kart?.unlock > 0) || trophies >= kart.unlock;

// Items are gentle: nothing stops a kart for more than about a second, and a
// kart that was just hit is safe for `ITEM_RULES.safe` seconds.
// `weight` is [leading .. far behind]: the further back a kart runs, the
// more boosts and strong items it rolls (see ITEM_RULES.gapFull).
// Hold the item button to carry an item; let go to use it.
export const ITEMS = [
  { id: 'boost', name: 'Rocket', icon: '🚀', weight: [4, 3], time: 1.6 },
  { id: 'mega', name: 'Mega Rocket', icon: '🔥', weight: [0, 6], time: 3.4 },
  { id: 'bubble', name: 'Bubble', icon: '🫧', weight: [3, 1], time: 10 },
  { id: 'puddle', name: 'Puddle', icon: '💧', weight: [4, 0], time: 0.6, life: 25, radius: 2.2, grace: 1.5 },
  // Rolls ahead along the road and spins the first kart it reaches.
  { id: 'melon', name: 'Melon', icon: '🍉', weight: [2, 3], time: 0.5, speed: 42, life: 6, radius: 2.0, grace: 0.6 },
  // Flies to the kart one place ahead and slows it for a moment.
  { id: 'bees', name: 'Bees', icon: '🐝', weight: [0, 3], time: 1.6, slow: 0.6, speed: 46, life: 8, radius: 2.4, grace: 0 },
  // Rains on every kart ahead: each one slows for a moment.
  { id: 'cloud', name: 'Rain Cloud', icon: '🌧️', weight: [0, 2], time: 1.8, slow: 0.65 },
  { id: 'comet', name: 'Comet', icon: '☄️', weight: [0, 4], time: 4, speed: 28, hitSpin: 0.45 },
];
// gapFull: metres behind the leader at which a kart rolls the full "far behind" weights, whatever its place.
// safe: seconds a kart cannot be hit again after a hit.
export const ITEM_RULES = { gapFull: 120, safe: 3 };
export const ITEM_BOX = { respawn: 4, radius: 2.4, rollTime: 1.2, lanes: [-0.75, -0.25, 0.25, 0.75] }; // lanes: fractions of the half-width

// Ramps: seconds in the air, how high the hop looks, and the boost on landing.
// Air trick: a fresh press of Brake while in the air (Brake does nothing else up
// there) makes the kart flip, and it lands with `trickBoost` seconds instead.
export const RAMP = { air: 0.9, height: 2.2, boost: 0.7, trickBoost: 1.6, halfLen: 3 };
// Springs: a bouncy pad one lane wide, `halfLen` by `halfWidth` metres each way
// from its centre. The hop and the landing boost are the ramp's (see RAMP).
export const SPRING = { halfLen: 2.5, halfWidth: 3 };
// Streams: a strip `halfWidth` metres each side of its lane. While a kart on the
// ground is in it, its boost is kept at least `boost` seconds.
export const STREAM = { halfWidth: 3, boost: 0.35 };
// Fruit lies on the road in short lines (see `fruit` in the track files). Each
// one a kart carries adds a little top speed, up to `speed` extra at `max`.
// A hit that lands spills `spill` of them. A picked fruit grows back after
// `respawn` seconds. `gap` is the metres between fruit in a line.
export const FRUIT = { max: 10, speed: 0.06, spill: 2, respawn: 8, radius: 2.0, gap: 7 };
// Speed classes: one for the whole race, chosen in the lobby. `scale` multiplies
// top speed, boost speed and acceleration; 'gallop' is the game as it always was.
export const SPEEDS = [
  { id: 'stroll', name: 'Stroll', note: 'Gentle', scale: 0.85 },
  { id: 'gallop', name: 'Gallop', note: 'Just right', scale: 1 },
  { id: 'stampede', name: 'Stampede', note: 'Fast', scale: 1.18 },
];
export const DEFAULT_SPEED = 'gallop';
// Sky: one for the whole race, chosen in the lobby like the speed class. 'usual' is the track as
// designed; the others lay `theme` over the track's own theme (render only: the race is the same).
// `rain` adds falling rain. A sky that matches the track's own mood (night on a night track) is the usual look.
export const SKIES = [
  { id: 'usual', name: 'Usual', note: 'As built', theme: {} },
  { id: 'sunset', name: 'Sunset', note: 'Golden', theme: { mood: 'day', skyTop: '#ff7a59', skyBottom: '#ffd27a', fog: '#ffc58a', skyLight: '#ffd0a0', groundLight: '#c07850', sunColor: '#ffb36b', sunI: 1.3, skyI: 0.75, fillColor: '#ff6fa8', fillI: 0.55, sunDir: [-0.7, 0.25, 0.65] } },
  { id: 'night', name: 'Night', note: 'Stars out', theme: { mood: 'night', skyTop: '#0d0b3a', skyBottom: '#3c2a7a', fog: '#2a2360', skyLight: '#8f9cff', groundLight: '#3a2a68', sunColor: '#cfd9ff', sunI: 1.9, skyI: 1.5, fillColor: '#ff7ad9', fillI: 0.9 } },
  { id: 'rain', name: 'Rain', note: 'Splashy', rain: true, theme: { mood: 'day', skyTop: '#6f8aa6', skyBottom: '#c3d0da', fog: '#a9b8c4', fogNear: 70, fogFar: 520, skyLight: '#d0dcea', groundLight: '#7a8a70', sunColor: '#e8eef5', sunI: 0.9, skyI: 1.0, fillColor: '#b0c8ff', fillI: 0.35 } },
];
export const DEFAULT_SKY = 'usual';
export const skyById = (id) => SKIES.find((x) => x.id === id) ?? SKIES.find((x) => x.id === DEFAULT_SKY);
// Rides: a vine to swing on over the road, or a fallen log to roll along beside it. A kart that
// passes a ride's start within `catch` metres of its lane (driving forward, on the ground) is carried
// along that lane for the ride's length at `speed` times its top speed, out of reach of items and
// bumps, and let go with `boost` seconds of boost. Height in metres at the top of the swing / on the log.
export const RIDE = { catch: 1.8, speed: 1.08, boost: 1.2, height: { vine: 2.6, log: 1.0 } };
export const speedById = (id) => SPEEDS.find((x) => x.id === id) ?? SPEEDS.find((x) => x.id === DEFAULT_SPEED);
// Secret paths. A kart takes one when it passes the entrance within `mouth`
// metres along the road while driving at least `lane` (a share of the
// half-width) toward that side. It is then carried along at a pace that
// gains `gain` seconds on a kart that stays on the road (never slower than
// `minSpeed` or faster than `speed`), so a path is a treat, not a must.
// bend: metres of the straight path given over to the curve back onto the road;
// merge: how far past the path's planned end (`to`, along the road) the curve joins the exit lane.
// 30 and 40 keep the turn onto the road no sharper than the road's own bends.
export const SHORTCUT = { mouth: 9, lane: 0.5, gain: 0.5, minSpeed: 10, speed: 26, bend: 30, merge: 40 };

// Skill has a place even with guided steering and auto gas.
// Rocket start: hold Brake during the countdown and let go within `window`
// seconds after GO (with auto gas off: press Gas in that window) for `time`
// seconds of boost. Letting go early or late just starts normally.
// Animal crossings: a small herd walks across the road and back on a fixed
// timetable (worked out from the race clock, so every device agrees). Touching
// one is a soft bump: the kart drops to `keep` of its speed and cannot be bumped
// again for `safe` seconds. A bubble or comet shrugs it off; a jump flies over.
// Guided steering (and the CPU racers) slide around the herd by themselves.
export const CROSSING = {
  period: 16, // seconds from one crossing to the next (each one walks the other way)
  speed: 3.2, // m/s the herd walks
  margin: 6, // metres beyond the kerb where they start and stop
  keep: 0.5, safe: 1.5,
  sight: 1.3, // seconds ahead that guided steering looks for the herd
  clear: 1.2, // metres of room guided steering leaves around an animal
  animals: { // r: bump radius in metres; n: herd size; gap: metres between them
    elephant: { r: 2.1, n: 2, gap: 10 },
    tortoise: { r: 1.3, n: 3, gap: 4.5 },
    camel: { r: 1.6, n: 3, gap: 5.5 },
    crab: { r: 1.3, n: 3, gap: 4.5 },
    penguin: { r: 1.3, n: 3, gap: 4.5 },
    ostrich: { r: 1.6, n: 3, gap: 5.5 },
  },
};

// Corner slides. A kart going at least `minSpeed` of its top speed through a
// bend slides: a guided kart when the road bends at least `curv` (1/metres), a
// free-steering kart when its wheel is turned at least `steer`. While it slides
// a charge builds (faster, by `inside`, when a guided player leans to the inside
// of the bend). When the slide ends, a charge past `levels[i]` seconds pays out
// `boosts[i]` seconds of boost. `grace` seconds of straight road do not end it.
export const SLIDE = { minSpeed: 0.7, curv: 0.02, steer: 0.6, inside: 1.6, levels: [0.6, 1.5], boosts: [0.4, 0.8], grace: 0.25 };

export const START_BOOST = { window: 0.5, time: 2 };
// Slipstream: stay within `dist` metres behind another kart, no more than
// `width` metres to either side, for `build` seconds and the kart gains
// `speed` extra top speed until it pulls out or passes.
export const DRAFT = { dist: 20, width: 3, build: 0.8, speed: 0.15 };
// A cup is one race on every track; points by finishing place.
export const CUP = { points: [10, 8, 6, 5, 4, 3, 2, 1] };

// Help for whoever is behind: a kart gains top speed with its distance to
// the leader, reaching `speed` extra at `gap` metres back. Small on purpose,
// so the items do most of the catching up and a good drive still counts.
export const CATCH_UP = { gap: 160, speed: 0.08 };

// CPU racers. Each race deals them these paces (shares of top speed) at
// random, so the field spreads out from quick to gentle.
// Each pace also swells and fades by `surge` every `surgeEvery` seconds, so
// the order keeps changing. A CPU racer ahead of every player eases to
// `leadEase` so young players stay in the race. Each gets a rocket start
// (see START_BOOST) with probability `rocket`, and does an air trick off a
// ramp with probability `trick`. They line up for a boost pad, spring or stream from
// `padSight` metres away.
export const BOT = { paces: [0.98, 0.95, 0.92, 0.89, 0.86, 0.83, 0.8], surge: 0.05, surgeEvery: 28, leadEase: 0.95, padSight: 45, rocket: 0.35, trick: 0.4 };

export const DEFAULT_PROFILE = { name: 'Player', racer: 'cheetah', kart: 'leaf', assist: true, guide: 'medium', autoGas: true };
