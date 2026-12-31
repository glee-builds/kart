import test from 'node:test';
import assert from 'node:assert/strict';
import { RAMP, SPRING, STREAM, TICK } from '../src/config.js';
import { buildTrack, pointAt } from '../src/sim/track.js';
import base from '../src/tracks/savanna-loop.js';
import { stepKart, makeKart, kartSpec } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { checkTrack } from '../tools/track-check.mjs';

const DT = TICK;
// The start straight, with everything else on the road taken away.
const bare = { ...base, boosts: [], ramps: [], rides: [], shortcuts: [], crossings: [] };
const def = { ...bare, springs: [{ at: 0.02, lane: 0.4 }], streams: [{ from: 0.04, to: 0.08, lane: -0.4 }] };
const track = buildTrack(def);
const spec = () => ({ ...kartSpec({ kart: 'leaf' }, 3), noSlide: true });
const spring = track.springs[0], stream = track.streams[0];

function put(s, lat, v, on = track) {
  const k = makeKart('k', 0, on), p = pointAt(on, s, lat);
  Object.assign(k, { x: p.x, z: p.z, h: p.h, v, s, lat, hint: p.i, prog: s, lap: 1, lane: lat / on.half });
  return k;
}
function drive(k, steps, input = { gas: 1 }, on = track) {
  const seen = [];
  for (let i = 0; i < steps; i++) seen.push(stepKart(k, input, on, spec(), DT));
  return seen;
}

test('springs and streams are built in metres, and are empty without any', () => {
  assert.ok(Math.abs(spring.s - 0.02 * track.length) < 1e-9);
  const p = pointAt(track, spring.s, 0.4 * track.half);
  assert.deepEqual([spring.x, spring.z, spring.h, spring.lane], [p.x, p.z, p.h, 0.4]);
  assert.ok(Math.abs(stream.len - (stream.s1 - stream.s0)) < 1e-9 && stream.lane === -0.4);
  const none = buildTrack(base);
  assert.deepEqual([none.springs, none.streams], [[], []]);
});

test('a spring launches a fast kart in its lane, like a ramp', () => {
  const k = put(spring.s - 6, spring.lane * track.half, 18);
  let landing = 0;
  const seen = [];
  for (let i = 0; i < 120; i++) {
    const was = k.air;
    seen.push(stepKart(k, { gas: 1 }, track, spec(), DT));
    if (was > 0 && k.air === 0) landing = k.boost;
  }
  const hops = seen.filter((r) => r.jump);
  assert.equal(hops.length, 1);
  assert.equal(hops[0].spring, 0);
  assert.equal(seen.filter((r) => r.spring >= 0).length, 1);
  assert.equal(k.air, 0);
  assert.equal(landing, RAMP.boost, 'landed with a boost');
  const t = put(spring.s - 1, spring.lane * track.half, 18);
  drive(t, 1);
  assert.equal(t.air, RAMP.air);
});

test('a spring leaves alone a kart that is slow or beside it', () => {
  const slow = put(spring.s - 3, spring.lane * track.half, 4);
  assert.ok(drive(slow, 40, {}).every((r) => !r.jump && r.spring === -1));
  const beside = put(spring.s - 6, spring.lane * track.half - SPRING.halfWidth - 0.5, 18);
  assert.ok(drive(beside, 60).every((r) => !r.jump && r.spring === -1));
});

test('a stream keeps the boost up only inside its strip', () => {
  const k = put(stream.s0 - 4, stream.lane * track.half, 18);
  let entries = 0;
  for (let i = 0; i < 600 && k.s < stream.s1 - 1; i++) {
    const r = stepKart(k, { gas: 1 }, track, spec(), DT);
    if (r.stream === 0) entries++;
    if (k.s > stream.s0) assert.equal(k.boost, STREAM.boost * spec().boostTime);
  }
  assert.equal(entries, 1);
  drive(k, 60);
  assert.equal(k.boost, 0, 'runs out after the end');
  const beside = put(stream.s0 + 2, stream.lane * track.half + STREAM.halfWidth + 0.5, 18);
  assert.ok(drive(beside, 30).every((r) => r.stream === -1));
  assert.equal(beside.boost, 0);
});

test('a kart is faster through a stream than beside it, and one without the field still works', () => {
  const inside = put(stream.s0 + 1, stream.lane * track.half, 20), beside = put(stream.s0 + 1, -stream.lane * track.half, 20);
  delete inside.stream; // as a kart rebuilt from an older snapshot would be
  const first = drive(inside, 90);
  drive(beside, 90);
  assert.equal(first[0].stream, 0);
  assert.ok(inside.s > beside.s + 3 && inside.v > beside.v + 3, `${inside.s} ${inside.v} vs ${beside.s} ${beside.v}`);
});

test('the race reports springs and streams, and computer racers use them', () => {
  const players = [0, 1, 2, 3].map((i) => ({ id: 'bot' + i, name: 'B', racer: 'penguin', kart: 'leaf', assist: true, isBot: true }));
  const race = createRace(track, players, { laps: 2, seed: 5 });
  const events = [];
  for (let i = 0; i < 60 * 300 && race.phase !== 'finished'; i++) { stepRace(race, {}, DT); events.push(...race.events); }
  assert.equal(race.phase, 'finished');
  for (const type of ['spring', 'stream']) assert.ok(events.some((e) => e.type === type && e.id.startsWith('bot')), type);
  assert.ok(events.filter((e) => e.type === 'jump').length >= events.filter((e) => e.type === 'spring').length);
});

test('a track with neither behaves as it did before', () => {
  const run = (d) => {
    const on = buildTrack(d), k = put(0, 0, 0, on);
    drive(k, 60 * 30, { gas: 1 }, on);
    return k;
  };
  assert.deepEqual(run(base), run({ ...base, springs: [], streams: [] }));
});

test('the track check passes good placements and flags bad ones', () => {
  const errors = (o) => checkTrack({ ...base, ...o }).errors.join('\n');
  const pad = base.boosts[0];
  assert.match(errors({ springs: [{ at: pad.at, lane: pad.lane }] }), /spring 0 is 0 m from boost 0/);
  assert.match(errors({ springs: [{ at: 0.02, lane: 0.9 }] }), /spring 0 is in lane 0.9/);
  const L = buildTrack(base).length;
  assert.match(errors({ streams: [{ from: 0.2, to: 0.2 + 20 / L, lane: 0.4 }] }), /stream 0 is 20 m long/);
  assert.match(errors({ streams: [{ from: 0.98, to: 0.02, lane: 0.4 }] }), /crosses the start line/);
  assert.match(errors({ streams: [{ from: pad.at - 25 / L, to: pad.at + 25 / L, lane: 0.2 }] }), /boost 0 sits inside stream 0/);
  assert.equal(errors({ springs: [{ at: 0.0384, lane: 0.4 }], streams: [{ from: 0.1153, to: 0.1467, lane: 0.4 }] }), '');
});
