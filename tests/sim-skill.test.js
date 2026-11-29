import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/sim/track.js';
import savanna from '../src/tracks/savanna-loop.js';
import { createRace, stepRace, stepDraft } from '../src/sim/race.js';
import { cruise, makeKart } from '../src/sim/kart.js';
import { TICK, START_BOOST, DRAFT, BOT } from '../src/config.js';

const track = buildTrack(savanna);
const kid = (o = {}) => ({ id: 'kid', name: 'Kid', racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true, isBot: false, ...o });
const bot = (i) => ({ id: 'bot' + i, name: 'B' + i, racer: 'penguin', kart: 'leaf', assist: true, autoGas: true, isBot: true });
const rockets = (events) => events.filter((e) => e.type === 'rocket');

// Runs the countdown with `during`, then `after(t)` for `seconds` after GO; returns events and the race.
function start(player, during, after, seconds = 1, others = []) {
  const race = createRace(track, [player, ...others], { seed: 1 });
  const events = [];
  while (race.phase === 'countdown') { stepRace(race, { [player.id]: during }, TICK); events.push(...race.events); }
  for (let t = 0; t < seconds; t += TICK) { stepRace(race, { [player.id]: after(t) }, TICK); events.push(...race.events); }
  return { race, events };
}
const BRAKE = { steer: 0, gas: 0, brake: 1, use: 0 }, GAS = { steer: 0, gas: 1, brake: 0, use: 0 }, NONE = { steer: 0, gas: 0, brake: 0, use: 0 };

test('brake held to GO and released inside the window earns a rocket start', () => {
  const { race, events } = start(kid(), BRAKE, (t) => (t < START_BOOST.window / 2 ? BRAKE : NONE));
  assert.equal(rockets(events).length, 1);
  assert.ok(race.karts[0].boost > 0);
});

test('letting go early, late, or never touching anything is a normal start', () => {
  const early = start(kid(), NONE, () => NONE);
  assert.equal(rockets(early.events).length, 0);
  const late = start(kid(), BRAKE, (t) => (t < START_BOOST.window + 0.2 ? BRAKE : NONE), 1.5);
  assert.equal(rockets(late.events).length, 0);
  const tapped = start(kid(), NONE, (t) => (t > 0.1 && t < 0.2 ? BRAKE : NONE)); // braking after GO, not before
  assert.equal(rockets(tapped.events).length, 0);
  // and nothing is slower than the plain start
  assert.ok(early.race.karts[0].v > 0 && early.race.karts[0].boost === 0);
});

test('holding brake past GO keeps the kart on the grid, with no penalty after', () => {
  const { race, events } = start(kid(), BRAKE, (t) => (t < 2 ? BRAKE : GAS), 2);
  assert.equal(race.karts[0].v, 0);
  assert.ok(race.karts[0].prog < 0);
  assert.equal(rockets(events).length, 0);
  for (let i = 0; i < 180; i++) stepRace(race, { kid: NONE }, TICK);
  assert.ok(race.karts[0].v > 5); // auto gas takes over once let go
});

test('with auto gas off, a fresh gas press in the window earns it; gas held from before does not', () => {
  const press = start(kid({ autoGas: false }), NONE, () => GAS);
  assert.equal(rockets(press.events).length, 1);
  const held = start(kid({ autoGas: false }), GAS, () => GAS);
  assert.equal(rockets(held.events).length, 0);
  const late = start(kid({ autoGas: false }), NONE, (t) => (t > START_BOOST.window + 0.1 ? GAS : NONE), 1);
  assert.equal(rockets(late.events).length, 0);
});

test('CPU racers sometimes get a rocket start, the same way for the same seed', () => {
  const who = (seed) => {
    const race = createRace(track, [bot(1), bot(2), bot(3), bot(4)], { seed });
    const events = [];
    while (race.phase === 'countdown') stepRace(race, {}, TICK);
    events.push(...race.events);
    stepRace(race, {}, TICK); events.push(...race.events);
    return rockets(events).map((e) => e.id).join();
  };
  const all = Array.from({ length: 30 }, (_, i) => who(i + 1));
  const n = all.join(',').split(',').filter(Boolean).length;
  assert.ok(n > 120 * 0.15 && n < 120 * 0.6, `${n} of 120 (BOT.rocket ${BOT.rocket})`);
  assert.deepEqual(all, Array.from({ length: 30 }, (_, i) => who(i + 1)));
});

// `back` charges behind `front`, which is `gap` metres ahead and `side` metres to the left.
function towed(gap, side, seconds = 2) {
  const race = createRace(track, [kid({ id: 'back' }), kid({ id: 'front' })], { seed: 1 });
  const [back, front] = race.karts;
  Object.assign(back, { s: 100, lat: 0, v: 20 });
  Object.assign(front, { s: 100 + gap, lat: side, v: 20 });
  const events = [];
  const run = (secs) => { for (let i = 0; i < secs * 60; i++) { stepDraft(race, TICK); events.push(...race.events); race.events = []; } };
  run(seconds);
  return { race, back, front, events, run };
}

test('draft charges behind a kart in range and lane, not beside, not too far', () => {
  assert.equal(towed(8, 0.5).back.draft, 1);
  assert.equal(towed(0, 0.5).back.draft, 0); // alongside
  assert.equal(towed(DRAFT.dist + 5, 0).back.draft, 0); // too far
  assert.equal(towed(8, DRAFT.width + 1).back.draft, 0); // other lane
  assert.equal(towed(8, 0).front.draft, 0); // nothing ahead of the leader
  const slow = towed(8, 0, 0); slow.front.v = 3; slow.run(2);
  assert.equal(slow.back.draft, 0); // the kart ahead is crawling
});

test('draft event fires once per charge, decays after pulling out, and adds top speed', () => {
  const t = towed(8, 0, 3);
  assert.equal(t.events.filter((e) => e.type === 'draft' && e.id === 'back').length, 1);
  t.back.lat = 6; // pulls out
  t.run(DRAFT.build / 2 / 2);
  assert.ok(t.back.draft > 0 && t.back.draft < 1);
  t.run(1);
  assert.equal(t.back.draft, 0);
  t.back.lat = 0; t.run(2); // tucks in again: a second charge, a second event
  assert.equal(t.events.filter((e) => e.type === 'draft' && e.id === 'back').length, 2);
  const spec = t.race.specs.back, k = makeKart('x', 0, track), base = cruise(k, spec);
  k.draft = 1;
  assert.ok(Math.abs(cruise(k, spec) - base * (1 + DRAFT.speed)) < 1e-9);
});

test('race state stays plain JSON with rocket and draft in play', () => {
  const race = createRace(track, [kid(), bot(1), bot(2), bot(3)], { seed: 3 });
  while (race.phase === 'countdown') stepRace(race, { kid: BRAKE }, TICK);
  for (let i = 0; i < 600; i++) stepRace(race, { kid: i < 20 ? BRAKE : NONE }, TICK);
  const copy = JSON.parse(JSON.stringify(race));
  assert.deepEqual(JSON.parse(JSON.stringify(copy)), copy);
  assert.equal(typeof race.karts[0].draft, 'number');
});
