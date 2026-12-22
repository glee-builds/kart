// Item boxes, the roulette, using items, hazards and kart-to-kart contact.
// To add an item: one line in config.ITEMS plus one entry in ITEM_TABLE below. A hazard (something left
// on the road) also needs an entry in HAZARD_TABLE, and the renderer's looks are in render/effects.js:
// see "Adding things" in docs/architecture.md.
import { ITEMS, ITEM_BOX, ITEM_RULES, PHYS, FRUIT } from '../config.js';
import { pointAt } from './track.js';

export const itemCfg = (id) => ITEMS.find((i) => i.id === id);

// Seeded random numbers (mulberry32). The state lives in race.rng so a race
// replays exactly for the same seed.
export function rand(race) {
  race.rng = (race.rng + 0x6d2b79f5) >>> 0;
  let t = race.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

const rocket = (kart, race, cfg) => { kart.boost = Math.max(kart.boost, cfg.time * race.specs[kart.id].boostTime); };

// What happens when a kart uses each item. `cfg` is its entry in config.ITEMS.
export const ITEM_TABLE = {
  boost: { use: rocket },
  mega: { use: rocket },
  bubble: { use: (kart, race, cfg) => { kart.bubble = cfg.time; } },
  puddle: { use: (kart, race) => dropHazard(race, 'puddle', kart) },
  melon: { use: (kart, race) => launch(race, 'melon', kart, { s: kart.s + PHYS.kartRadius + 3, lat: kart.lat }) },
  bees: { use: (kart, race) => launch(race, 'bees', kart, { target: karterAhead(race, kart) }) },
  cloud: {
    use: (kart, race, cfg) => {
      for (const k of race.karts) if (k.prog > kart.prog && !k.finished) strike(race, k, 'cloud', () => { k.slow = Math.max(k.slow, cfg.time); });
    },
  },
  comet: { use: (kart, race, cfg) => { kart.comet = cfg.time; kart.spin = kart.slow = 0; } },
};

// What a hazard does to the kart it reaches, and (for moving ones) how it moves
// each step. Hazard types share the id of the item that makes them. A `ground`
// hazard lies on the road: a kart in the air or on a secret path passes it by.
const spin = (kart, cfg) => { kart.spin = Math.max(kart.spin, cfg.time); };
export const HAZARD_TABLE = {
  puddle: { hit: spin, ground: true },
  // Rolls down the road in the thrower's lane.
  melon: {
    hit: spin,
    ground: true,
    move(h, race, dt, cfg) {
      h.s += cfg.speed * (race.scale ?? 1) * dt;
      onRoad(h, race.track);
    },
  },
  // Homes in on the kart that was one place ahead; with nobody ahead it fizzles.
  bees: {
    hit: (kart, cfg) => { kart.slow = Math.max(kart.slow, cfg.time); },
    move(h, race, dt, cfg) {
      const t = race.karts.find((k) => k.id === h.target);
      if (!t) { h.age = Math.max(h.age, cfg.life - FIZZLE); return; }
      const dx = t.x - h.x, dz = t.z - h.z, d = Math.hypot(dx, dz) || 1, step = Math.min(d, cfg.speed * (race.scale ?? 1) * dt);
      h.x += (dx / d) * step; h.z += (dz / d) * step;
    },
  },
};
const FIZZLE = 1; // seconds bees with nobody to chase hang around

export function createBoxes(track) {
  const boxes = [];
  for (const at of track.def.itemRows || []) {
    for (const f of ITEM_BOX.lanes) {
      const p = pointAt(track, at * track.length, f * track.half);
      boxes.push({ id: boxes.length, x: p.x, z: p.z, s: at * track.length, lat: f * track.half, active: true, timer: 0 });
    }
  }
  return boxes;
}

function dropHazard(race, type, kart) {
  // Just behind the kart, where a follower will meet it.
  const back = PHYS.kartRadius + 2;
  race.hazards.push({
    id: race.nextId++, type, owner: kart.id,
    x: kart.x - Math.sin(kart.h) * back, z: kart.z - Math.cos(kart.h) * back, age: 0,
  });
}

// Put a road-following hazard at its s / lat.
function onRoad(h, track) {
  const p = pointAt(track, h.s, h.lat);
  h.x = p.x; h.z = p.z;
}

// A hazard that travels: starts at the thrower, `extra` says where it is bound.
function launch(race, type, kart, extra) {
  const h = { id: race.nextId++, type, owner: kart.id, x: kart.x, z: kart.z, age: 0, ...extra };
  if (h.s !== undefined) onRoad(h, race.track);
  race.hazards.push(h);
}

// The kart one place ahead of `kart` (null for the leader). Fixed at launch.
function karterAhead(race, kart) {
  const k = race.karts.find((o) => o.place === kart.place - 1);
  return k ? k.id : null;
}

// Weights run from the leader to the last place, so help goes to those behind:
// by place, or by distance when the gap to the leader is big whatever the place.
function rollItem(race, kart) {
  const byPlace = race.karts.length > 1 ? (kart.place - 1) / (race.karts.length - 1) : 0;
  const behind = Math.max(...race.karts.map((k) => k.prog)) - kart.prog; // prog is metres raced
  const t = Math.min(1, Math.max(byPlace, behind / ITEM_RULES.gapFull) + race.specs[kart.id].luck);
  const w = ITEMS.map((i) => i.weight[0] + (i.weight[1] - i.weight[0]) * t);
  let r = rand(race) * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ITEMS.length; i++) if ((r -= w[i]) < 0) return ITEMS[i].id;
  return ITEMS[0].id;
}

// Something hits a kart. A comet kart or a recently hit one is passed over
// (returns false and the hit is not used up); a bubble soaks the hit up. Either
// way a landed hit gives ITEM_RULES.safe seconds of peace. The racer's perk
// may make it immune to this item, or shorten what the hit does.
function strike(race, kart, by, apply) {
  const spec = race.specs[kart.id];
  if (kart.comet > 0 || kart.safe > 0 || kart.ride >= 0 || spec.immune.includes(by)) return false;
  const blocked = kart.bubble > 0;
  if (blocked) kart.bubble = 0;
  else {
    const spin = kart.spin, slow = kart.slow;
    apply(kart);
    if (kart.spin > spin) kart.spin = Math.max(spin, kart.spin * spec.tough);
    if (kart.slow > slow) kart.slow = Math.max(slow, kart.slow * spec.tough);
    // A hit that lands shakes some fruit loose (a bubble soaked it up, so nothing spills).
    const lost = Math.min(kart.fruit || 0, FRUIT.spill);
    if (lost > 0) {
      kart.fruit -= lost;
      race.events.push({ type: 'spill', id: kart.id, n: kart.fruit });
    }
  }
  kart.safe = ITEM_RULES.safe;
  race.events.push({ type: 'hit', id: kart.id, by, blocked });
  return true;
}

// inputs: { [id]: input actually used this step } (only `use` is read here).
export function stepItems(race, inputs, dt) {
  const { karts, boxes, hazards, events } = race;
  const reach = ITEM_BOX.radius + PHYS.kartRadius * 0.5;

  for (const b of boxes) {
    if (!b.active && (b.timer -= dt) <= 0) b.active = true;
  }

  for (const k of karts) {
    // Pick up a box, start the roulette.
    if (!k.item && k.rolling <= 0 && !k.finished) {
      for (const b of boxes) {
        if (b.active && Math.hypot(b.x - k.x, b.z - k.z) < reach) {
          b.active = false;
          b.timer = ITEM_BOX.respawn;
          k.rolling = ITEM_BOX.rollTime;
          events.push({ type: 'pickup', id: k.id, box: b.id });
          break;
        }
      }
    }
    // Roulette settles.
    if (k.rolling > 0 && (k.rolling -= dt) <= 0) {
      k.rolling = 0;
      k.item = rollItem(race, k);
      events.push({ type: 'item', id: k.id, item: k.item });
    }
    // Hold the button to keep an item; letting go uses it (so a tap uses it at once).
    const down = !!(inputs[k.id] && inputs[k.id].use), ready = !!k.item && k.rolling <= 0;
    if (ready && k.holding && !down) {
      const item = k.item;
      k.item = null;
      ITEM_TABLE[item].use(k, race, itemCfg(item));
      events.push({ type: 'use', id: k.id, item });
    }
    k.holding = ready && down && !!k.item;
  }

  // Hazards: move, age, expire, trip karts.
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i], cfg = itemCfg(h.type), type = HAZARD_TABLE[h.type];
    h.age += dt;
    if (type.move) type.move(h, race, dt, cfg);
    if (h.age >= cfg.life) { hazards.splice(i, 1); continue; }
    for (const k of karts) {
      if (h.target !== undefined && k.id !== h.target) continue; // homing: only its target
      if (type.ground && (k.air > 0 || k.cut >= 0 || k.ride >= 0)) continue; // flying over it, or off on a secret path or a ride
      if (k.id === h.owner && h.age < cfg.grace) continue;
      if (Math.hypot(h.x - k.x, h.z - k.z) > cfg.radius + PHYS.kartRadius * 0.5) continue;
      if (!strike(race, k, h.type, (kk) => type.hit(kk, cfg))) continue; // passes over a safe kart
      hazards.splice(i, 1);
      break;
    }
  }

  // Kart-to-kart contact: a gentle push apart and a little speed shared.
  const touch = {};
  const dmin = PHYS.kartRadius * 2;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      if (a.cut >= 0 && a.cut === b.cut) { // on the same secret path: just make room, no bump and no lost speed
        const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz), gap = PHYS.kartRadius * 1.5;
        if (d < gap) {
          const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, push = Math.min(gap - d, 3 * dt) / 2;
          a.x -= nx * push; a.z -= nz * push;
          b.x += nx * push; b.z += nz * push;
        }
        continue;
      }
      if (a.air > 0 || b.air > 0 || a.cut >= 0 || b.cut >= 0 || a.ride >= 0 || b.ride >= 0) continue; // nobody to bump up there
      const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= dmin) continue;
      const key = a.id + '|' + b.id;
      touch[key] = true;
      const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
      const push = (dmin - d) / 2;
      a.x -= nx * push; a.z -= nz * push;
      b.x += nx * push; b.z += nz * push;
      const share = Math.min(1, 6 * dt) * 0.5, dv = b.v - a.v;
      a.v += dv * share;
      b.v -= dv * share;
      if (!race.touch[key]) events.push({ type: 'bump', id: a.id, other: b.id });
      cometHit(race, a, b);
      cometHit(race, b, a);
    }
  }
  race.touch = touch;
}

// A comet kart sends a plain kart it touches into a short spin.
function cometHit(race, from, to) {
  if (from.comet <= 0) return;
  strike(race, to, 'comet', () => { to.spin = Math.max(to.spin, itemCfg('comet').hitSpin); });
}
