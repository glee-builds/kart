import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, pointAt } from '../src/sim/track.js';
import base from '../src/tracks/savanna-loop.js';
import { stepKart, makeKart, kartSpec } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { RAMP, BOT, TICK } from '../src/config.js';

const def = { ...base, ramps: [{ at: 0.3 }], shortcuts: [], boosts: [], itemRows: [], crossings: [], fruit: [] };
const track = buildTrack(def);
const ramp = track.ramps[0];
const spec = (o = {}) => ({ ...kartSpec({ kart: 'leaf' }, 3), ...o });
const put = (s, v) => {
  const k = makeKart('k', 0, track), p = pointAt(track, s, 0);
  return Object.assign(k, { x: p.x, z: p.z, h: p.h, v, s, lat: 0, hint: p.i, prog: s, lap: 1 });
};
// Take off, then return the kart in the air.
const airborne = (sp = spec()) => {
  const k = put(ramp.s - 1, 18);
  stepKart(k, { gas: 1 }, track, sp, TICK);
  assert.ok(k.air > 0);
  return k;
};
const fly = (k, sp, input, each = () => {}) => {
  let steps = 0;
  while (k.air > 0 && steps++ < 200) each(stepKart(k, typeof input === 'function' ? input(steps) : input, track, sp, TICK), steps);
  return steps;
};

test('a kart starts with no trick and Brake not down', () => {
  const k = makeKart('k', 0, track);
  assert.equal(k.trick, 0);
  assert.equal(k.bk, 0);
});

test('a fresh Brake press in the air starts a trick, once, and reports it', () => {
  const sp = spec(), k = airborne(sp);
  const reports = [];
  fly(k, sp, { brake: 1 }, (out) => reports.push(out.trick));
  assert.equal(reports.filter(Boolean).length, 1, 'only on the step it starts');
  assert.equal(reports[0], true, 'on the first step of the press');
});

test('landing after a trick boosts for RAMP.trickBoost, and the trick resets', () => {
  const sp = spec(), k = airborne(sp);
  fly(k, sp, { brake: 1 });
  assert.equal(k.air, 0);
  assert.ok(Math.abs(k.boost - RAMP.trickBoost) < 1e-9, `boost ${k.boost}`);
  assert.equal(k.trick, 0);
});

test('no trick means the plain RAMP.boost', () => {
  const sp = spec(), k = airborne(sp);
  fly(k, sp, { gas: 1 });
  assert.ok(Math.abs(k.boost - RAMP.boost) < 1e-9);
  assert.equal(k.trick, 0);
});

test('Brake held from before take-off is not a trick; letting go and pressing again is', () => {
  const sp = spec(), k = put(ramp.s - 1, 18);
  stepKart(k, { brake: 1 }, track, sp, TICK); // takes off with Brake already down
  assert.ok(k.air > 0);
  let did = false;
  for (let i = 0; i < 10; i++) did = stepKart(k, { brake: 1 }, track, sp, TICK).trick || did;
  assert.equal(did, false);
  assert.equal(k.trick, 0);
  stepKart(k, {}, track, sp, TICK);
  assert.equal(stepKart(k, { brake: 1 }, track, sp, TICK).trick, true);
  assert.equal(k.trick, 1);
});

test('a second press in the same jump does nothing more', () => {
  const sp = spec(), k = airborne(sp);
  let count = 0;
  fly(k, sp, (n) => ({ brake: n % 6 < 3 ? 1 : 0 }), (out) => { if (out.trick) count++; });
  assert.equal(count, 1);
  assert.ok(Math.abs(k.boost - RAMP.trickBoost) < 1e-9);
});

test('Brake on the ground is no trick and does not set one up for the next jump', () => {
  const sp = spec(), k = put(ramp.s - 40, 18);
  for (let i = 0; i < 10; i++) assert.equal(stepKart(k, { brake: 1 }, track, sp, TICK).trick, false);
  assert.equal(k.trick, 0);
  const k2 = airborne(sp);
  fly(k2, sp, {});
  assert.equal(k2.trick, 0);
});

test('the raw Brake counts even when guided steering would change it', () => {
  const sp = spec({ assist: true }), k = airborne(sp);
  assert.equal(stepKart(k, { brake: 1, steer: 1 }, track, sp, TICK).trick, true);
});

test('with the same inputs a kart steps the same way (a guest can predict it)', () => {
  const sp = spec(), a = airborne(sp), b = JSON.parse(JSON.stringify(a));
  fly(a, sp, { brake: 1 });
  fly(b, sp, { brake: 1 });
  assert.deepEqual(a, b);
});

test('the race reports the trick event', () => {
  const race = createRace(track, [{ id: 'me', name: 'Me', racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true }], { seed: 1 });
  const k = race.karts[0];
  race.phase = 'racing'; race.time = 5;
  const p = pointAt(track, ramp.s - 1, 0);
  Object.assign(k, { x: p.x, z: p.z, h: p.h, v: 18, s: ramp.s - 1, lat: 0, hint: p.i, prog: ramp.s - 1, lane: 0 });
  stepRace(race, { me: { gas: 1 } }, TICK);
  assert.ok(race.events.some((e) => e.type === 'jump'));
  stepRace(race, { me: { brake: 1 } }, TICK);
  assert.deepEqual(race.events.filter((e) => e.type === 'trick'), [{ type: 'trick', id: 'me' }]);
  assert.equal(k.trick, 1);
});

// CPU racers: BOT.trick per jump, decided once per jump with the race's seeded random numbers.
function botJumps(seed, laps = 3) {
  const players = Array.from({ length: 8 }, (_, i) => ({ id: 'c' + i, name: 'C', racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true, isBot: true }));
  const race = createRace(track, players, { seed, laps });
  let jumps = 0, tricks = 0;
  while (race.phase !== 'finished' && race.time < 300) {
    stepRace(race, {}, TICK);
    for (const e of race.events) {
      if (e.type === 'jump') jumps++;
      if (e.type === 'trick') tricks++;
    }
  }
  return { jumps, tricks, race };
}

test('CPU racers trick on about BOT.trick of their jumps, never twice in one', () => {
  let jumps = 0, tricks = 0;
  for (let seed = 1; seed <= 10; seed++) { const r = botJumps(seed); jumps += r.jumps; tricks += r.tricks; }
  assert.ok(jumps > 200, `jumps ${jumps}`);
  const share = tricks / jumps;
  assert.ok(Math.abs(share - BOT.trick) < 0.12, `share ${share}`);
  assert.ok(tricks <= jumps);
});

test('the same seed gives the same CPU tricks', () => {
  const a = botJumps(7), b = botJumps(7);
  assert.equal(a.tricks, b.tricks);
  assert.equal(a.jumps, b.jumps);
});
