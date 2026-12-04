// Rides (vines and logs): catch, carry, release, immunity, bots, and a whole race.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RIDE, TICK } from '../src/config.js';
import { buildTrack, pointAt, lapDelta } from '../src/sim/track.js';
import { kartSpec, makeKart, stepKart } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { stepItems } from '../src/sim/items.js';
import { TRACKS } from '../src/tracks/index.js';
import base from '../src/tracks/savanna-loop.js';

const dt = TICK, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const def = { ...base, rides: [{ at: 0.1, lane: 0.3, len: 40, kind: 'vine' }], shortcuts: [{ from: 0.26, to: 0.43, side: 1 }] };
const track = buildTrack(def);
const ride = track.rides[0];
const spec = (o = {}) => ({ ...kartSpec({ kart: 'leaf' }, 9), ...o });

function put(s, lat, v = 15, id = 'k') {
  const k = makeKart(id, 0, track), p = pointAt(track, s, lat);
  Object.assign(k, { x: p.x, z: p.z, h: p.h, v, s, lat, hint: p.i, prog: s, lap: 1, lane: lat / track.half });
  return k;
}
const hold = { steer: 0, gas: 1, brake: 0, use: 0 };

test('buildTrack turns rides into metres', () => {
  assert.equal(ride.s, 0.1 * track.length);
  assert.ok(Math.abs(ride.lat - 0.3 * track.half) < 1e-9);
  assert.deepEqual([ride.len, ride.kind], [40, 'vine']);
  assert.deepEqual(buildTrack({ ...base, rides: undefined }).rides, []);
});

test('a kart passing the start inside the catch distance is caught, outside is not', () => {
  for (const [off, caught] of [[0, true], [RIDE.catch - 0.1, true], [-(RIDE.catch - 0.1), true], [RIDE.catch + 0.3, false], [-(RIDE.catch + 0.3), false]]) {
    const k = put(ride.s - 3, ride.lat + off), sp = spec();
    let got = -1;
    for (let i = 0; i < 60 && got < 0; i++) got = stepKart(k, hold, track, sp, dt).ride;
    assert.equal(got >= 0, caught, `offset ${off}`);
    assert.equal(k.ride, caught ? 0 : -1);
  }
});

test('not caught in the air, on a secret path, or going backwards', () => {
  const sp = spec();
  const a = put(ride.s - 3, ride.lat); a.air = 5;
  for (let i = 0; i < 30; i++) stepKart(a, hold, track, sp, dt);
  assert.equal(a.ride, -1);
  const c = put(ride.s - 3, ride.lat); c.cut = 0; c.cutT = 0;
  for (let i = 0; i < 5; i++) stepKart(c, hold, track, sp, dt);
  assert.equal(c.ride, -1);
  const b = put(ride.s + 3, ride.lat, 10);
  b.h += Math.PI; // facing back down the road
  for (let i = 0; i < 20; i++) stepKart(b, { steer: 0, gas: 0, brake: 0, use: 0 }, track, sp, dt);
  assert.equal(b.ride, -1);
});

test('a ridden kart moves at ride speed in the ride lane and ignores input', () => {
  const sp = spec(), k = put(ride.s - 0.1, ride.lat, 12);
  stepKart(k, hold, track, sp, dt);
  assert.equal(k.ride, 0);
  let before = k.prog, worst = 0, max = 0;
  for (let i = 0; i < 90; i++) {
    stepKart(k, { steer: i % 2 ? 1 : -1, gas: 0, brake: 1, use: 0 }, track, sp, dt);
    assert.ok(k.prog >= before, 'progress only rises');
    before = k.prog;
    if (k.ride < 0) break;
    assert.ok(Math.abs(k.v - RIDE.speed * sp.maxSpeed) < 1e-6);
    assert.equal(k.offroad, false);
    if (k.rideT > 10) worst = Math.max(worst, Math.abs(k.lat - ride.lat)); // settled by now
    max = Math.max(max, Math.abs(k.steer));
  }
  assert.ok(worst < 0.05, `stays in the lane (${worst})`);
});

test('released at the end with a boost, heading along the road and no jump', () => {
  const sp = spec(), k = put(ride.s - 0.1, ride.lat + 1.5, 15);
  let released = false, maxStep = 0, maxTurn = 0, ridden = 0;
  for (let i = 0; i < 60 * 8; i++) {
    const x = k.x, z = k.z, h = k.h, was = k.ride;
    stepKart(k, hold, track, sp, dt);
    if (was >= 0) ridden += k.v * dt;
    if (i > 0 && (was >= 0 || released)) {
      maxStep = Math.max(maxStep, Math.hypot(k.x - x, k.z - z) - k.v * dt);
      maxTurn = Math.max(maxTurn, Math.abs(wrap(k.h - h)));
    }
    if (was >= 0 && k.ride < 0) {
      released = true;
      const road = pointAt(track, k.s).h;
      assert.ok(Math.abs(wrap(k.h - road)) < 0.02, 'heading along the road');
      assert.ok(k.boost >= RIDE.boost * sp.boostTime - 2 * dt, `boost ${k.boost}`);
      assert.equal(k.rideT, 0);
    }
    if (released && k.s > ride.s + ride.len + 30) break;
  }
  assert.ok(released);
  assert.ok(Math.abs(ridden - ride.len) < 1.5, `rode ${ridden.toFixed(1)} m`);
  assert.ok(maxStep < 0.8, `largest step error ${maxStep.toFixed(3)} m`);
  assert.ok(maxTurn < 0.12, `largest heading change ${maxTurn.toFixed(3)} rad`);
});

test('items and bumps skip a riding kart', () => {
  const race = createRace(track, [{ id: 'a', kart: 'leaf' }, { id: 'b', kart: 'leaf' }], { seed: 3 });
  race.phase = 'racing'; race.time = 5;
  const [a, b] = race.karts;
  for (const k of [a, b]) { Object.assign(k, { prog: ride.s + 10, s: ride.s + 10, v: 10 }); }
  a.ride = 0; a.rideT = 5;
  Object.assign(a, { x: 0, z: 0 }); Object.assign(b, { x: 0.5, z: 0 });
  race.hazards.push({ id: 1, type: 'puddle', x: 0, z: 0, age: 0.5, owner: 'b' }, { id: 2, type: 'bees', x: 0, z: 0, age: 0.5, owner: 'zz', target: 'a' });
  race.nextId = 3;
  race.events = [];
  const bx = b.x;
  stepItems(race, {}, dt);
  assert.equal(a.spin, 0);
  assert.equal(a.slow, 0);
  assert.equal(race.hazards.length, 2, 'the hazards stay');
  assert.equal(b.x, bx, 'no push');
  assert.ok(!race.events.some((e) => e.type === 'bump' || e.type === 'hit'));
});

test('bots take rides sometimes over many laps, and not always', () => {
  const t = buildTrack({ ...def, laps: 12 });
  const players = [1, 2, 3, 4].map((i) => ({ id: 'bot' + i, kart: 'leaf', isBot: true }));
  const race = createRace(t, players, { laps: 12, seed: 7 });
  const caught = {}, passes = {};
  let was = Object.fromEntries(players.map((p) => [p.id, -1]));
  for (let i = 0; i < 60 * 600 && race.phase !== 'finished'; i++) {
    stepRace(race, {}, dt);
    for (const e of race.events) if (e.type === 'ride') caught[e.id] = (caught[e.id] || 0) + 1;
  }
  const total = Object.values(caught).reduce((a, b) => a + b, 0);
  assert.ok(total >= 5, `bots rode ${total} times`);
  assert.ok(total < 4 * 12, 'not every pass');
});

test('a race with rides on every lap finishes with the right lap counts', () => {
  for (const d of TRACKS) {
    const t = buildTrack(d);
    const players = [{ id: 'p', kart: 'leaf', isBot: true }, { id: 'q', kart: 'leaf', isBot: true }, { id: 'r', kart: 'leaf', isBot: true }];
    const race = createRace(t, players, { laps: 2, seed: 11 });
    const rides = {};
    for (let i = 0; i < 60 * 400 && race.phase !== 'finished'; i++) {
      stepRace(race, {}, dt);
      for (const e of race.events) if (e.type === 'ride') rides[e.id] = (rides[e.id] || 0) + 1;
      for (const k of race.karts) assert.ok(Number.isFinite(k.x) && Number.isFinite(k.prog), 'finite');
    }
    assert.equal(race.phase, 'finished', d.id);
    for (const k of race.karts) { assert.ok(k.finished); assert.equal(k.lap, 2, `${d.id} ${k.id} lap`); }
  }
});
