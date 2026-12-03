import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, pointAt } from '../src/sim/track.js';
import base from '../src/tracks/savanna-loop.js';
import { TRACKS } from '../src/tracks/index.js';
import { makeKart, kartSpec, cruise, stepKart } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { createFruit, stepFruit } from '../src/sim/fruit.js';
import { botInput } from '../src/sim/bot.js';
import { FRUIT, TICK, ASSIST, PHYS } from '../src/config.js';

const def = { ...base, fruit: [{ at: 0.3, lane: 0.5, n: 4 }, { at: 0.5, lane: -0.5, n: 3 }], boosts: [], itemRows: [], ramps: [], shortcuts: [], crossings: [] };
const track = buildTrack(def);
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'P' + i, racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true }));
const newRace = (n = 1, speed) => createRace(track, people(n), { seed: 5, speed });
const spot = (k, s, lat) => { const p = pointAt(track, s, lat); Object.assign(k, { x: p.x, z: p.z, h: p.h, s, lat, hint: p.i, prog: s, v: 20 }); };

test('createFruit lays each line FRUIT.gap apart in its lane', () => {
  const f = createFruit(track);
  assert.equal(f.length, 7);
  assert.deepEqual(f.map((x) => x.id), [0, 1, 2, 3, 4, 5, 6]);
  assert.ok(f.every((x) => x.active && x.timer === 0));
  assert.ok(Math.abs(f[1].s - f[0].s - FRUIT.gap) < 1e-9);
  assert.ok(Math.abs(f[0].lat - 0.5 * track.half) < 1e-9 && Math.abs(f[4].lat + 0.5 * track.half) < 1e-9);
  const p = pointAt(track, f[2].s, f[2].lat);
  assert.ok(Math.hypot(p.x - f[2].x, p.z - f[2].z) < 1e-9);
});

test('a track with no fruit key gets no fruit, and the race still runs', () => {
  const bare = buildTrack({ ...base, fruit: undefined });
  assert.deepEqual(createFruit(bare), []);
  const race = createRace(bare, people(2), { seed: 1 });
  for (let i = 0; i < 300; i++) stepRace(race, {}, TICK);
  assert.deepEqual(race.fruit, []);
});

test('race.fruit is created with the race', () => {
  assert.equal(newRace().fruit.length, 7);
});

test('a kart driving through a fruit picks it up, once, and the event says how many', () => {
  const race = newRace(), k = race.karts[0], f = race.fruit[0];
  spot(k, f.s, f.lat);
  race.events = [];
  stepFruit(race, TICK);
  assert.equal(k.fruit, 1);
  assert.equal(f.active, false);
  assert.ok(Math.abs(f.timer - FRUIT.respawn) < 1e-9);
  assert.deepEqual(race.events, [{ type: 'fruit', id: 'p0', n: 1 }]);
  stepFruit(race, TICK);
  assert.equal(k.fruit, 1, 'a picked fruit is not picked twice');
});

test('the reach is FRUIT.radius plus half a kart radius', () => {
  const reach = FRUIT.radius + PHYS.kartRadius * 0.5;
  for (const [off, want] of [[reach - 0.1, 1], [reach + 0.1, 0]]) {
    const race = newRace(), k = race.karts[0], f = race.fruit[0];
    spot(k, f.s, f.lat);
    k.x += off; // sideways in world x is close enough: only the distance matters
    k.z = f.z; k.x = f.x + off;
    stepFruit(race, TICK);
    assert.equal(k.fruit, want, `offset ${off}`);
  }
});

test('fruit grows back after FRUIT.respawn seconds', () => {
  const race = newRace(), k = race.karts[0], f = race.fruit[0];
  spot(k, f.s, f.lat);
  stepFruit(race, TICK);
  spot(k, f.s + 100, 0);
  for (let t = 0; t < FRUIT.respawn - 0.1; t += TICK) stepFruit(race, TICK);
  assert.equal(f.active, false);
  for (let t = 0; t < 0.3; t += TICK) stepFruit(race, TICK);
  assert.equal(f.active, true);
});

test('a kart in the air, on a secret path or finished does not pick fruit', () => {
  for (const patch of [{ air: 0.5 }, { cut: 0 }, { finished: true }]) {
    const race = newRace(), k = race.karts[0], f = race.fruit[0];
    spot(k, f.s, f.lat);
    Object.assign(k, patch);
    stepFruit(race, TICK);
    assert.equal(k.fruit, 0, JSON.stringify(patch));
    assert.equal(f.active, true);
  }
});

test('fruit is capped at FRUIT.max, but the fruit is still picked, still respawns and still sends the event', () => {
  const race = newRace(), k = race.karts[0], f = race.fruit[0];
  k.fruit = FRUIT.max;
  spot(k, f.s, f.lat);
  race.events = [];
  stepFruit(race, TICK);
  assert.equal(k.fruit, FRUIT.max);
  assert.equal(f.active, false);
  assert.deepEqual(race.events, [{ type: 'fruit', id: 'p0', n: FRUIT.max }]);
  spot(k, f.s + 100, 0);
  for (let t = 0; t < FRUIT.respawn + 0.1; t += TICK) stepFruit(race, TICK);
  assert.equal(f.active, true);
});

test('two karts side by side each take their own fruit; one fruit goes to one kart', () => {
  const race = newRace(2), [a, b] = race.karts, f = race.fruit[0];
  spot(a, f.s, f.lat);
  spot(b, f.s, f.lat);
  race.events = [];
  stepFruit(race, TICK);
  assert.equal(a.fruit + b.fruit, 1);
  assert.equal(race.events.length, 1);
});

test('every fruit carried adds an even share of FRUIT.speed to top speed', () => {
  const sp = kartSpec({ kart: 'leaf' }, 3), k = makeKart('k', 0, track);
  assert.equal(cruise(k, sp), sp.maxSpeed);
  k.fruit = FRUIT.max;
  assert.ok(Math.abs(cruise(k, sp) - sp.maxSpeed * (1 + FRUIT.speed)) < 1e-9);
  k.fruit = FRUIT.max / 2;
  assert.ok(Math.abs(cruise(k, sp) - sp.maxSpeed * (1 + FRUIT.speed / 2)) < 1e-9);
});

test('a loaded kart really does run faster on a clear road', () => {
  const sp = kartSpec({ kart: 'leaf', assist: true }, 3);
  const run = (fruit) => {
    const k = makeKart('k', 0, track);
    spot(k, 100, 0);
    k.v = 0; k.fruit = fruit; k.prog = 0;
    for (let i = 0; i < 600; i++) stepKart(k, { gas: 1 }, track, sp, TICK);
    return k.prog; // metres covered in 10 s
  };
  assert.ok(run(FRUIT.max) > run(0) * 1.03);
});

test('a hit that lands spills FRUIT.spill; a bubble soaks the hit and spills nothing', () => {
  const race2 = newRace(2);
  race2.phase = 'racing'; race2.time = 5;
  const [c, d] = race2.karts;
  c.fruit = 5; d.fruit = 5; d.bubble = 5;
  race2.hazards.push({ id: 90, type: 'puddle', owner: 'x', x: c.x, z: c.z, age: 9 }, { id: 91, type: 'puddle', owner: 'x', x: d.x, z: d.z, age: 9 });
  stepRace(race2, {}, TICK);
  assert.equal(c.fruit, 5 - FRUIT.spill);
  assert.equal(d.fruit, 5, 'soaked by the bubble');
  assert.ok(race2.events.some((e) => e.type === 'spill' && e.id === c.id && e.n === 5 - FRUIT.spill));
  assert.ok(!race2.events.some((e) => e.type === 'spill' && e.id === d.id));
});

test('a hit never spills more than the kart carries, and nothing spills from an empty kart', () => {
  const race = newRace(2);
  race.phase = 'racing'; race.time = 5;
  const [c, d] = race.karts;
  c.fruit = 1; d.fruit = 0;
  race.hazards.push({ id: 90, type: 'puddle', owner: 'x', x: c.x, z: c.z, age: 9 }, { id: 91, type: 'puddle', owner: 'x', x: d.x, z: d.z, age: 9 });
  stepRace(race, {}, TICK);
  assert.equal(c.fruit, 0);
  assert.equal(d.fruit, 0);
  assert.ok(race.events.some((e) => e.type === 'spill' && e.id === c.id && e.n === 0));
  assert.ok(!race.events.some((e) => e.type === 'spill' && e.id === d.id));
});

test('a CPU racer leans toward a fruit line ahead, but a boost pad ahead wins', () => {
  const race = createRace(track, [{ ...people(1)[0], isBot: true }], { seed: 2 });
  const k = race.karts[0], f = race.fruit[0];
  race.phase = 'racing';
  spot(k, f.s - 25, 0);
  k.lane = 0;
  race.time = (52 * Math.PI - 160) / 0.25; // the wander is at its middle, so it wants lane 0
  const toward = botInput(k, race, track).steer;
  assert.ok(toward < -0.3, 'steers left toward the lane +0.5 line (steer is negative for left)');
  for (const o of race.fruit) o.active = false;
  assert.ok(botInput(k, race, track).steer > toward, 'with the fruit gone it no longer pulls left');
  // A pad right in that spot overrides the fruit.
  const padTrack = buildTrack({ ...def, boosts: [{ at: (f.s - 25 + 20) / track.length, lane: -0.8 }] });
  const r2 = createRace(padTrack, [{ ...people(1)[0], isBot: true }], { seed: 2 });
  r2.phase = 'racing';
  const k2 = r2.karts[0];
  const p = pointAt(padTrack, r2.fruit[0].s - 25, 0);
  Object.assign(k2, { x: p.x, z: p.z, h: p.h, s: r2.fruit[0].s - 25, lat: 0, hint: p.i, lane: 0 });
  assert.ok(botInput(k2, r2, padTrack).steer > 0.3, 'steers right toward the pad lane, not toward the fruit');
});

test('every track lays fruit whose lanes guided steering can reach', () => {
  for (const d of TRACKS) {
    const t = buildTrack(d), list = createFruit(t);
    assert.ok(list.length >= 15, d.id);
    for (const f of list) assert.ok(Math.abs(f.lat / t.half) <= ASSIST.laneLimit + 1e-9, `${d.id} fruit ${f.id}`);
  }
});

test('a guided player holding a lane over a lap picks up fruit and stays under the cap', () => {
  const race = newRace();
  const k = race.karts[0];
  let got = 0;
  for (let i = 0; i < 60 * 70 && !k.finished; i++) {
    stepRace(race, { p0: { steer: Math.max(-1, Math.min(1, (k.lane - 0.5) * 4)), gas: 1 } }, TICK);
    got += race.events.filter((e) => e.type === 'fruit').length;
  }
  assert.ok(got >= 3, `picked ${got}`);
  assert.ok(k.fruit <= FRUIT.max);
});
