// Every tunable number and every piece of pick-list content lives here.
// To add a racer, a kart or an item, add one entry to its list.

export const TICK = 1 / 60; // sim step, seconds
export const SNAP_HZ = 20; // host snapshots per second
export const MAX_PLAYERS = 4;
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
  offroadMax: 11, // top speed on the grass
  offroadDrag: 18,
  wallMargin: 4, // barrier sits this far outside the road edge
  kartRadius: 1.5,
  boostSpeed: 31,
};

// Guided steering (the easy setting). The kart follows the road by itself;
// the player's steering only chooses a lane.
export const ASSIST = {
  lookahead: 0.55, // seconds of travel to aim ahead
  minLook: 7, // metres
  laneRate: 0.9, // lanes per second the stick moves the target lane
  laneLimit: 0.62, // fraction of the half-width the target lane may reach
  cornerSlow: 0.86, // speed factor in the tightest corners
};

// `color` is the racer's team colour: scarf, kart paint, minimap dot.
export const RACERS = [
  { id: 'cheetah', name: 'Dash', animal: 'Cheetah cub', color: '#ffb020', accent: '#fff0c2' },
  { id: 'elephant', name: 'Peanut', animal: 'Baby elephant', color: '#4aa8ff', accent: '#d4ebff' },
  { id: 'penguin', name: 'Waddles', animal: 'Penguin', color: '#ff5d8f', accent: '#ffd6e3' },
  { id: 'raccoon', name: 'Bandit', animal: 'Raccoon', color: '#9b6bff', accent: '#e2d6ff' },
];

// Karts differ a little in feel, never enough to decide a race.
// speed / accel / turn are multipliers on PHYS.
export const KARTS = [
  { id: 'leaf', name: 'Leaf Buggy', shape: 'leaf', speed: 1.0, accel: 1.0, turn: 1.0 },
  { id: 'log', name: 'Log Racer', shape: 'log', speed: 1.02, accel: 0.93, turn: 0.97 },
  { id: 'sled', name: 'Ice Sled', shape: 'sled', speed: 0.98, accel: 1.1, turn: 1.04 },
];

// Items are gentle: nothing stops a kart for more than about a second.
// `weight` is [leading .. trailing]: the chance shifts toward helpful
// items the further back a kart is running.
export const ITEMS = [
  { id: 'boost', name: 'Rocket', icon: '🚀', weight: [3, 5], time: 1.6 },
  { id: 'bubble', name: 'Bubble', icon: '🫧', weight: [3, 2], time: 10 },
  { id: 'puddle', name: 'Puddle', icon: '💧', weight: [3, 1], slow: 0.55, time: 1.1, life: 25, radius: 2.2, grace: 1.5 },
  { id: 'comet', name: 'Comet', icon: '☄️', weight: [0, 3], time: 4, speed: 28, hitSpin: 0.7 },
];
export const ITEM_BOX = { respawn: 4, radius: 2.4, rollTime: 1.2, lanes: [-0.75, -0.25, 0.25, 0.75] }; // lanes: fractions of the half-width

// CPU racers. They ease off when ahead of every human so young players
// stay in the race.
export const BOT = { speed: 0.84, leadEase: 0.72 };

export const DEFAULT_PROFILE = { name: 'Player', racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true };
