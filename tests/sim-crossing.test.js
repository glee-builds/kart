// Animal crossings, the automatic turn-around, and smooth secret path exits.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, pointAt, lapDelta } from '../src/sim/track.js';
import base from '../src/tracks/savanna-loop.js';
import { stepKart, makeKart, kartSpec } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { herdAt, animalsAt, bumpKarts, dodgeLane } from '../src/sim/crossing.js';
import { encodeSnap, decodeSnap } from '../src/net/protocol.js';
import { checkTrack } from '../tools/track-check.mjs';
import { CROSSING, TICK as DT } from '../src/config.js';

const track = buildTrack(base);
const cross = track.crossings[0];
const spec = (o = {}) => ({ ...kartSpec({ kart: 'leaf' }, 3), ...o });

function put(s, lat, v, id = 'k') {
  const k = makeKart(id, 0, track), p = pointAt(track, s, lat);
  Object.assign(k, { x: p.x, z: p.z, h: p.h, v, s, lat, hint: p.i, prog: s, lap: 1, lane: lat / track.half });
  return k;
}
// A time when the first animal is in the middle of the road.
const midRoad = (CROSSING.margin + track.half) / CROSSING.speed;

test('every savanna, jungle and dunes crossing has a herd that walks across and back', () => {
  assert.equal(track.crossings.length, 1);
  const a0 = herdAt(track, cross, 0.01), a1 = herdAt(track, cross, midRoad);
  assert.ok(a0.every((a) => Math.abs(a.lat) > track.half), 'waits off the road');
  assert.ok(Math.abs(a1[0].lat) < 0.5 && a1[0].walking, 'leader mid-road');
  const back = herdAt(track, cross, CROSSING.period + midRoad);
  assert.ok(Math.abs(back[0].lat) < 0.5);
  // The next crossing walks the other way.
  assert.ok(Math.sign(herdAt(track, cross, midRoad + 1)[0].lat) === -Math.sign(herdAt(track, cross, CROSSING.period + midRoad + 1)[0].lat));
});

test('animal positions depend only on the clock, so every device agrees', () => {
  assert.deepEqual(animalsAt(track, 37.25), animalsAt(buildTrack(base), 37.25));
});

test('touching an animal is a soft bump: half speed, then a short safe time', () => {
  const t = midRoad, a = herdAt(track, cross, t)[0];
  const race = createRace(track, [{ id: 'a', kart: 'leaf', racer: 'cheetah' }], { seed: 1 });
  const k = race.karts[0];
  Object.assign(k, { x: a.x, z: a.z, v: 20, s: a.s, lat: a.lat, prog: a.s });
  const hits = bumpKarts(race, t);
  assert.deepEqual(hits, [{ id: 'a', kind: 'elephant' }]);
  assert.equal(k.v, 20 * CROSSING.keep);
  assert.equal(k.safe, CROSSING.safe);
  assert.deepEqual(bumpKarts(race, t), [], 'no second bump while safe');
});

test('a bubble, a comet or a jump goes past an animal untouched', () => {
  const t = midRoad, a = herdAt(track, cross, t)[0];
  for (const extra of [{ bubble: 1 }, { comet: 1 }, { air: 0.3 }]) {
    const race = createRace(track, [{ id: 'a', kart: 'leaf', racer: 'cheetah' }], { seed: 1 });
    Object.assign(race.karts[0], { x: a.x, z: a.z, v: 20, ...extra });
    assert.deepEqual(bumpKarts(race, t), []);
    assert.equal(race.karts[0].v, 20);
  }
});

test('guided steering slides round the herd; a kart driving straight through gets bumped', () => {
  const run = (assist, t0) => {
    const race = createRace(track, [{ id: 'a', kart: 'leaf', racer: 'cheetah', assist }], { seed: 1, laps: 9 });
    race.phase = 'racing'; race.time = t0;
    Object.assign(race.karts[0], put(cross.s - 40, 0, 22, 'a'));
    let bumps = 0;
    for (let i = 0; i < 4 * 60; i++) {
      stepRace(race, { a: { gas: 1, steer: 0 } }, DT);
      bumps += race.events.filter((e) => e.type === 'animal').length;
    }
    return bumps;
  };
  // Arrive at many moments of a crossing: driving straight meets the herd at some of them,
  // guided steering at none.
  const starts = Array.from({ length: 16 }, (_, i) => i);
  assert.ok(starts.filter((t) => run(false, t) > 0).length >= 3);
  assert.deepEqual(starts.filter((t) => run(true, t) > 0), []);
});

test('dodgeLane is null when the road ahead is clear', () => {
  const k = put(cross.s - 200, 0, 20);
  assert.equal(dodgeLane(k, track, midRoad), null);
});

test('a kart facing the wrong way turns itself around and drives on', () => {
  const sp = spec({ assist: false, autoGas: true });
  const k = put(300, 0, 0);
  k.h += Math.PI; // facing back down the road
  const s0 = k.prog;
  for (let i = 0; i < 4 * 60; i++) stepKart(k, { gas: 1, steer: 0 }, track, sp, DT);
  const along = Math.sin(k.h) * track.tx[k.hint] + Math.cos(k.h) * track.tz[k.hint];
  assert.ok(along > 0.9, `heading along the road (${along.toFixed(2)})`);
  assert.ok(k.prog > s0, 'moving forward again');
});

test('backing up for a while turns into driving forward', () => {
  const sp = spec({ assist: false, autoGas: false });
  const k = put(300, 0, 0);
  for (let i = 0; i < 3 * 60; i++) stepKart(k, { brake: 1 }, track, sp, DT);
  assert.ok(k.v > 0, `speed ${k.v.toFixed(1)}`);
});

test('a secret path hands the kart back to the road without a jump', () => {
  const c = track.cuts[0], sp = spec({ assist: true, autoGas: true });
  const k = put(c.from - 12, c.side * track.half * 0.55, 20);
  let worst = 0, turn = 0, last = { x: k.x, z: k.z, h: k.h };
  for (let i = 0; i < 60 * 12; i++) {
    stepKart(k, { gas: 1 }, track, sp, DT);
    worst = Math.max(worst, Math.hypot(k.x - last.x, k.z - last.z));
    turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(k.h - last.h), Math.cos(k.h - last.h))));
    last = { x: k.x, z: k.z, h: k.h };
  }
  assert.ok(worst < 0.8, `largest step ${worst.toFixed(2)} m`); // 26 m/s is 0.43 m a step
  assert.ok(turn < 0.12, `largest turn in a step ${turn.toFixed(3)} rad`);
});

test('a snapshot carries dodge and back', () => {
  const race = createRace(track, [{ id: 'a', kart: 'leaf', racer: 'cheetah' }], { seed: 1 });
  Object.assign(race.karts[0], { dodge: 0.4, back: 0.5 });
  const snap = decodeSnap(JSON.parse(JSON.stringify(encodeSnap(race, [], {}))), ['a']);
  assert.deepEqual([snap.karts[0].dodge, snap.karts[0].back], [0.4, 0.5]);
});

test('track-check keeps tunnels and crossings clear of things to aim for', () => {
  const bad = checkTrack({ ...base, tunnels: [{ from: 0.8, to: 0.86 }], crossings: [{ at: 0.27, animal: 'tortoise' }] });
  assert.ok(bad.errors.some((e) => /tunnel 0 .* ramp/.test(e)), bad.errors.join('\n'));
  assert.ok(bad.errors.some((e) => /crossing 0 .* secret path end/.test(e)), bad.errors.join('\n'));
  assert.ok(checkTrack({ ...base, tunnels: [{ from: 0.3, to: 0.32 }] }).errors.some((e) => /long/.test(e)));
});
