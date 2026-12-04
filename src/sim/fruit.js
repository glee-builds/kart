// Fruit on the road. A track lists lines of fruit (`fruit` in the track files);
// a kart on the ground that drives through one picks it up, and it grows back
// after FRUIT.respawn seconds. What each one is worth is in kart.js (cruise()).
import { FRUIT, PHYS } from '../config.js';
import { pointAt } from './track.js';

// Every fruit on the track: [{ id, x, z, s, lat, active, timer }]. A line is `n`
// fruit starting at lap fraction `at`, FRUIT.gap metres apart, in one lane.
export function createFruit(track) {
  const list = [];
  for (const line of track.def.fruit || []) {
    for (let i = 0; i < line.n; i++) {
      const s = line.at * track.length + i * FRUIT.gap, lat = line.lane * track.half;
      const p = pointAt(track, s, lat);
      list.push({ id: list.length, x: p.x, z: p.z, s: ((s % track.length) + track.length) % track.length, lat, active: true, timer: 0 });
    }
  }
  return list;
}

// Grow picked fruit back, then let each kart on the ground pick up what it drives through.
// A kart already at FRUIT.max still picks the fruit (so it is not left in the way) and
// the event is still sent, so the look still pops.
export function stepFruit(race, dt) {
  const fruit = race.fruit;
  if (!fruit || !fruit.length) return;
  const reach = FRUIT.radius + PHYS.kartRadius * 0.5;
  for (const f of fruit) if (!f.active && (f.timer -= dt) <= 0) f.active = true;
  for (const k of race.karts) {
    if (k.air > 0 || k.cut >= 0 || k.ride >= 0 || k.finished) continue;
    for (const f of fruit) {
      if (!f.active || Math.hypot(f.x - k.x, f.z - k.z) >= reach) continue;
      f.active = false;
      f.timer = FRUIT.respawn;
      k.fruit = Math.min(FRUIT.max, (k.fruit || 0) + 1);
      race.events.push({ type: 'fruit', id: k.id, n: k.fruit });
    }
  }
}
