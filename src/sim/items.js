// Item boxes, the roulette, using items, hazards and kart-to-kart contact.
// To add an item: one line in config.ITEMS plus one entry in ITEM_TABLE below.
// A new kind of hazard (something left on the road) is one entry in HAZARD_TABLE.
import { ITEMS, ITEM_BOX, PHYS } from '../config.js';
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

// What happens when a kart uses each item. `cfg` is its entry in config.ITEMS.
export const ITEM_TABLE = {
  boost: { use: (kart, race, cfg) => { kart.boost = Math.max(kart.boost, cfg.time); } },
  bubble: { use: (kart, race, cfg) => { kart.bubble = cfg.time; } },
  puddle: { use: (kart, race) => dropHazard(race, 'puddle', kart) },
  comet: { use: (kart, race, cfg) => { kart.comet = cfg.time; } },
};

// What a hazard does to the kart that touches it (after bubble and comet
// have had their say). Hazard types share the id of the item that drops them.
export const HAZARD_TABLE = {
  puddle: { hit: (kart, cfg) => { kart.spin = Math.max(kart.spin, cfg.time); } },
};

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

// Weights run from the leader to the last place, so help goes to those behind.
function rollItem(race, kart) {
  const t = race.karts.length > 1 ? (kart.place - 1) / (race.karts.length - 1) : 0;
  const w = ITEMS.map((i) => i.weight[0] + (i.weight[1] - i.weight[0]) * t);
  let r = rand(race) * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < ITEMS.length; i++) if ((r -= w[i]) < 0) return ITEMS[i].id;
  return ITEMS[0].id;
}

// A bubble soaks up one hit. Returns true when the hit was absorbed.
function popBubble(kart) {
  if (kart.bubble <= 0) return false;
  kart.bubble = 0;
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
    // Use on press only, not while held.
    const want = !!(inputs[k.id] && inputs[k.id].use);
    if (want && !race.useHeld[k.id] && k.item && k.rolling <= 0) {
      const item = k.item;
      k.item = null;
      ITEM_TABLE[item].use(k, race, itemCfg(item));
      events.push({ type: 'use', id: k.id, item });
    }
    race.useHeld[k.id] = want;
  }

  // Hazards: age, expire, trip karts.
  for (let i = hazards.length - 1; i >= 0; i--) {
    const h = hazards[i], cfg = itemCfg(h.type);
    h.age += dt;
    if (h.age >= cfg.life) { hazards.splice(i, 1); continue; }
    for (const k of karts) {
      if (k.comet > 0) continue; // a comet rides over anything
      if (k.id === h.owner && h.age < cfg.grace) continue;
      if (Math.hypot(h.x - k.x, h.z - k.z) > cfg.radius + PHYS.kartRadius * 0.5) continue;
      const blocked = popBubble(k);
      if (!blocked) HAZARD_TABLE[h.type].hit(k, cfg);
      events.push({ type: 'hit', id: k.id, by: h.type, blocked });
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
  if (from.comet <= 0 || to.comet > 0 || to.spin > 0.3) return;
  const blocked = popBubble(to);
  if (!blocked) to.spin = Math.max(to.spin, itemCfg('comet').hitSpin);
  race.events.push({ type: 'hit', id: to.id, by: 'comet', blocked });
}
