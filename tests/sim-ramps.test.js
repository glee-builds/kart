import test from 'node:test';
import assert from 'node:assert/strict';
import { ASSIST } from '../src/config.js';
import { buildTrack, pointAt, lapDelta } from '../src/sim/track.js';
import base from '../src/tracks/savanna-loop.js';
import { stepKart, makeKart, kartSpec } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { encodeSnap, decodeSnap } from '../src/net/protocol.js';
import { RAMP, SHORTCUT, TICK } from '../src/config.js';

const DT = TICK;
const def = { ...base, ramps: [{ at: 0.198 }], shortcuts: [{ from: 0.304, to: 0.41, side: -1 }, { from: 0.9, to: 0.1, side: 1 }] };
const track = buildTrack(def);
const spec = (o = {}) => ({ ...kartSpec({ kart: 'leaf' }, 3), ...o });
const ramp = track.ramps[0];

// A kart on the road `ds` metres from lap distance s, `lat` metres left, going v.
function put(s, lat, v, id = 'k') {
  const k = makeKart(id, 0, track), p = pointAt(track, s, lat);
  Object.assign(k, { x: p.x, z: p.z, h: p.h, v, s, lat, hint: p.i, prog: s, lap: 1, lane: lat / track.half });
  return k;
}
const drive = (k, sp, seconds, input = { gas: 1 }, each = () => {}) => {
  for (let i = 0; i < seconds * 60; i++) { each(stepKart(k, input, track, sp, DT), i); }
};

test('the test track has the ramp and paths we expect', () => {
  assert.equal(track.ramps.length, 1);
  assert.ok(track.cuts.every((c) => c.saved > 0));
});

test('a fast kart takes off, flies for RAMP.air, and lands with a boost', () => {
  const sp = spec(), k = put(ramp.s - 6, 0, 18);
  let jumps = 0, airSteps = 0, landed = false;
  drive(k, sp, 2, { gas: 1 }, (r) => {
    if (r.jump) jumps++;
    if (k.air > 0) airSteps++;
    if (jumps && k.air === 0 && !landed) { landed = true; assert.ok(Math.abs(k.boost - RAMP.boost) < 0.1); }
  });
  assert.equal(jumps, 1);
  assert.ok(Math.abs(airSteps * DT - RAMP.air) < 0.1, `air ${airSteps * DT}`);
  assert.ok(landed);
});

test('a slow kart rolls over a ramp; one that stays in the air cannot take off again', () => {
  const slow = put(ramp.s - 3, 0, 4);
  drive(slow, spec(), 0.5, {});
  assert.equal(slow.air, 0);
  const k = put(ramp.s - 1, 0, 18);
  stepKart(k, { gas: 1 }, track, spec(), DT);
  assert.ok(k.air > 0);
  const t0 = k.air;
  stepKart(k, { gas: 1 }, track, spec(), DT);
  assert.ok(Math.abs(t0 - k.air - DT) < 1e-9, 'still counting down, not restarted');
});

test('in the air speed holds, steering is weaker, pads and puddles do nothing', () => {
  const sp = spec(), k = put(ramp.s - 1, 0, 18);
  stepKart(k, {}, track, sp, DT); // take off, no gas
  const v = k.v;
  for (let i = 0; i < 20; i++) stepKart(k, { brake: 1 }, track, sp, DT);
  assert.equal(k.v, v);
  const h0 = k.h;
  stepKart(k, { steer: 1 }, track, spec(), DT);
  const air = Math.abs(k.h - h0);
  const g = put(ramp.s - 30, 0, 18);
  g.steer = 1; const h1 = g.h; stepKart(g, { steer: 1 }, track, spec(), DT);
  assert.ok(air < Math.abs(g.h - h1));
});

test('an airborne kart passes over a puddle and is not bumped', () => {
  const race = createRace(track, [{ id: 'a', kart: 'leaf', racer: 'cheetah' }, { id: 'b', kart: 'leaf', racer: 'cheetah' }], { seed: 3 });
  while (race.phase === 'countdown') stepRace(race, {}, DT);
  const [a, b] = race.karts;
  Object.assign(a, { air: 0.5, v: 15 });
  Object.assign(b, { x: a.x + 2.5, z: a.z, v: 0 });
  race.hazards.push({ id: 99, type: 'puddle', owner: 'z', x: a.x - 1, z: a.z, age: 0.1 });
  const bx = b.x;
  stepRace(race, {}, DT);
  assert.equal(a.spin, 0);
  assert.equal(race.hazards.length, 1);
  assert.equal(b.x, bx);
  a.air = 0; // back on the ground: now it trips
  stepRace(race, {}, DT);
  assert.ok(a.spin > 0);
});

test('a secret path is entered only from the right side and lane, going forward', () => {
  const c = track.cuts[0], sp = spec();
  const tryIt = (lat, v = 20) => { const k = put(c.from - 4, lat, v); stepKart(k, {}, track, sp, DT); return k.cut; };
  assert.equal(tryIt(c.side * track.half * (SHORTCUT.lane + 0.1)), 0);
  assert.equal(tryIt(c.side * track.half * (SHORTCUT.lane - 0.1)), -1, 'too near the middle');
  assert.equal(tryIt(-c.side * track.half * 0.8), -1, 'wrong side');
  assert.equal(tryIt(c.side * track.half * 0.8, -5), -1, 'backing up');
  const far = put(c.from - SHORTCUT.mouth - 8, c.side * track.half * 0.8, 20);
  stepKart(far, {}, track, sp, DT);
  assert.equal(far.cut, -1, 'too far before the entrance');
});

// Drives a kart onto path `i` and off again, returning what was seen.
function usePath(i, sp = spec({ assist: true, autoGas: true })) {
  const c = track.cuts[i], k = put(c.from - 12 + (c.from < 12 ? track.length : 0), c.side * track.half * 0.55, 20);
  k.prog = k.s - (k.s > track.length / 2 && c.from < 12 ? track.length : 0);
  const s0 = k.s, p0 = k.prog;
  let last = k.prog, secrets = 0, steps = 0, onPath = 0;
  while (steps++ < 60 * 20 && (secrets === 0 || k.cut >= 0)) {
    const r = stepKart(k, { gas: 1 }, track, sp, DT);
    if (r.secret >= 0) secrets++;
    if (k.cut >= 0) onPath++;
    assert.ok(k.prog >= last - 1e-9, 'progress never goes back');
    last = k.prog;
  }
  return { k, c, s0, p0, secrets, onPath, steps };
}

test('on a path, progress only rises and equals the road distance at the exit', () => {
  const { k, c, s0, p0, secrets, onPath } = usePath(0);
  assert.equal(secrets, 1);
  assert.ok(onPath > 30);
  assert.equal(k.cut, -1);
  assert.ok(Math.abs(k.prog - (p0 + lapDelta(track, c.out, s0))) < 1e-6);
  assert.ok(Math.abs(k.s - c.out) < 1e-6);
  // It comes back inside the road, in the lane guided steering keeps to, and back up near road pace.
  assert.ok(Math.abs(k.lat - c.side * ASSIST.laneLimit * track.half) < 1e-6, `lat ${k.lat}`);
  assert.ok(c.speed >= SHORTCUT.minSpeed && c.speed <= SHORTCUT.speed);
  assert.ok(k.v >= c.speed - 1e-6 && k.v <= 0.9 * spec({}).maxSpeed + 1e-6, `v ${k.v}`);
  // Guided steering carries on without a swerve: heading along the road.
  const sp = spec({ assist: true, autoGas: true });
  let maxSteer = 0;
  for (let i = 0; i < 90; i++) { stepKart(k, { gas: 1 }, track, sp, DT); maxSteer = Math.max(maxSteer, Math.abs(k.steer)); }
  assert.ok(maxSteer < 0.8, `steer ${maxSteer}`);
  assert.ok(Math.abs(k.lat) <= track.half + 0.5);
});

test('the path saves a little time over staying on the road, and only a little', () => {
  const c = track.cuts[0], sp = { ...spec({ assist: true, autoGas: true }), noSlide: true }; // the corner slide's boost would blur the comparison
  const goal = (k0) => k0.prog + lapDelta(track, c.out, k0.s) + 40;
  const time = (k, lane) => {
    const g = goal(k); let t = 0;
    k.lane = lane;
    while (k.prog < g && t < 60 * 30) { stepKart(k, { gas: 1 }, track, sp, DT); t++; if (k.cut < 0 && lane !== 0 && t < 5) k.lane = lane; }
    return t * DT;
  };
  const viaPath = time(put(c.from - 15, c.side * track.half * 0.55, 20), c.side * 0.55);
  const onRoad = time(put(c.from - 15, 0, 20), 0);
  assert.ok(viaPath < onRoad - 0.2 && viaPath > onRoad - 1, `${viaPath} vs ${onRoad}`);
});

test('laps and the finish count when a path is used on every lap, even across the start line', () => {
  const sp = spec({ assist: true, autoGas: true });
  for (const cuts of [[0], [1], [0, 1]]) {
    const k = put(0, 0, 20); k.prog = 0;
    const laps = []; let secrets = 0;
    for (let i = 0; i < 60 * 240 && k.prog < 3 * track.length; i++) {
      // steer into the entrance of each wanted path
      const want = cuts.map((n) => track.cuts[n]).find((c) => lapDelta(track, c.from, k.s) > -SHORTCUT.mouth && lapDelta(track, c.from, k.s) < 50);
      if (want && k.cut < 0) k.lane = want.side * 0.55;
      else if (k.cut < 0 && !want) k.lane = 0;
      const lap = k.lap, r = stepKart(k, { gas: 1 }, track, sp, DT);
      if (r.secret >= 0) secrets++;
      if (k.lap > lap) laps.push(k.lap);
    }
    assert.ok(k.prog >= 3 * track.length, `finished ${cuts}`);
    assert.deepEqual(laps, [2, 3]);
    assert.equal(secrets, 3 * cuts.length);
  }
});

test('a three-lap bot race on a track with a ramp and paths finishes with sane places', () => {
  const ps = [0, 1, 2, 3].map((i) => ({ id: 'bot' + i, name: 'B', racer: 'penguin', kart: 'leaf', assist: true, isBot: true }));
  const race = createRace(track, ps, { laps: 3, seed: 11 });
  const ev = [];
  for (let i = 0; i < 60 * 400 && race.phase !== 'finished'; i++) { stepRace(race, {}, DT); ev.push(...race.events); }
  assert.equal(race.phase, 'finished');
  assert.deepEqual(race.karts.map((k) => k.place).sort(), [1, 2, 3, 4]);
  assert.ok(race.karts.every((k) => k.finished)); // a finished kart may still be on a path or in the air when the race ends
  assert.ok(ev.some((e) => e.type === 'jump'), 'ramp used');
  assert.ok(ev.some((e) => e.type === 'secret'), 'a bot takes a path now and then');
  assert.ok(ev.filter((e) => e.type === 'secret').length < ev.filter((e) => e.type === 'jump').length * 2 + 12);
  assert.equal(ev.filter((e) => e.type === 'finish').length, 4);
});

test('a snapshot carries air, cut and cutT', () => {
  const race = createRace(track, [{ id: 'a', kart: 'leaf', racer: 'cheetah' }, { id: 'b', kart: 'leaf', racer: 'cheetah' }], { seed: 1 });
  Object.assign(race.karts[0], { air: 0.4, cut: 1, cutT: 12.5 });
  const snap = decodeSnap(JSON.parse(JSON.stringify(encodeSnap(race, [], {}))), ['a', 'b']);
  assert.deepEqual([snap.karts[0].air, snap.karts[0].cut, snap.karts[0].cutT], [0.4, 1, 12.5]);
  assert.deepEqual([snap.karts[1].air, snap.karts[1].cut, snap.karts[1].cutT], [0, -1, 0]);
});
