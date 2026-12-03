import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, gridSlot, locate } from '../src/sim/track.js';
import { TRACKS } from '../src/tracks/index.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { FIELD, BOT, CUP, TICK, PHYS, RACERS, KARTS, ITEMS } from '../src/config.js';

const roster = (n, humans = 1) => Array.from({ length: n }, (_, i) => ({
  id: i < humans ? 'h' + i : 'c' + i, name: 'K' + i, racer: RACERS[i % RACERS.length].id, kart: KARTS[i % KARTS.length].id,
  assist: true, autoGas: true, isBot: i >= humans,
}));

test('the field is 8, the pace list deals out to 7 CPU racers, the cup scores 8 places', () => {
  assert.equal(FIELD, 8);
  assert.equal(BOT.paces.length, FIELD - 1);
  assert.equal(CUP.points.length, FIELD);
});

for (const def of TRACKS) {
  const track = buildTrack(def);
  test(`${def.id}: eight grid slots are on the road, behind the line and clear of each other`, () => {
    const spots = Array.from({ length: FIELD }, (_, k) => gridSlot(track, k));
    spots.forEach((p, k) => {
      const loc = locate(track, p.x, p.z, -1);
      assert.ok(Math.abs(loc.lat) < track.half - PHYS.kartRadius, `slot ${k} lat ${loc.lat}`);
      assert.ok(loc.s > track.length - 45, `slot ${k} starts behind the line`);
    });
    for (let a = 0; a < FIELD; a++) for (let b = a + 1; b < FIELD; b++) {
      assert.ok(Math.hypot(spots[a].x - spots[b].x, spots[a].z - spots[b].z) > PHYS.kartRadius * 2.5, `${a} and ${b} overlap`);
    }
  });

  test(`${def.id}: a field of 8 starts with places 1 to 8 and all CPU paces dealt out once`, () => {
    const race = createRace(track, roster(FIELD), { seed: 4 });
    assert.equal(race.karts.length, FIELD);
    assert.deepEqual(race.karts.map((k) => k.place), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.deepEqual(Object.values(race.pace).sort(), [...BOT.paces].sort());
    assert.equal(Object.keys(race.specs).length, FIELD);
  });
}

test('an all-CPU field of 8 gets a pace each even though the list holds 7', () => {
  const race = createRace(buildTrack(TRACKS[0]), roster(FIELD, 0), { seed: 4 });
  assert.equal(Object.keys(race.pace).length, FIELD);
  assert.ok(Object.values(race.pace).every((p) => p > 0));
});

test('a full race of 8 finishes with every kart placed once, and stays on the road', () => {
  for (const def of TRACKS) {
    const track = buildTrack(def);
    const race = createRace(track, roster(FIELD, 0), { seed: 9, laps: 2 }); // all CPU: the race runs until all 8 finish
    let hit = false;
    while (race.phase !== 'finished' && race.time < 400) {
      stepRace(race, {}, TICK);
      for (const k of race.karts) if (Number.isNaN(k.x) || Math.abs(k.lat) > track.half + PHYS.wallMargin + 1) hit = true;
    }
    assert.equal(race.phase, 'finished', def.id);
    assert.equal(hit, false);
    assert.ok(race.karts.every((k) => k.finished), `${def.id}: all 8 finish`);
    assert.deepEqual(race.karts.map((k) => k.place).sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
    const order = [...race.karts].sort((a, b) => a.place - b.place);
    for (let i = 1; i < order.length; i++) assert.ok(order[i].finishTime >= order[i - 1].finishTime, 'places follow finish times');
  }
});

test('item rolls work for every place in a field of 8: the leader gets gentle items, the last kart gets help', () => {
  const track = buildTrack(TRACKS[0]);
  const counts = { first: {}, last: {} };
  for (let seed = 1; seed <= 150; seed++) {
    const race = createRace(track, roster(FIELD), { seed });
    race.phase = 'racing'; race.time = 5;
    race.karts.forEach((k, i) => { k.prog = 100 - i; k.place = i + 1; k.rolling = 0; k.item = null; });
    const first = race.karts[0], last = race.karts[FIELD - 1];
    first.rolling = last.rolling = TICK / 2; // the roulette settles on this step
    stepRace(race, {}, TICK);
    for (const [which, k] of [['first', first], ['last', last]]) counts[which][k.item] = (counts[which][k.item] || 0) + 1;
  }
  assert.equal(counts.first.mega || 0, 0, 'the leader never rolls the far-behind items');
  assert.ok((counts.last.mega || 0) > 0, 'the last kart does');
  assert.ok(Object.keys(counts.last).every((id) => ITEMS.some((i) => i.id === id)));
});

test('8 karts in the same lane bump apart without trouble', () => {
  const race = createRace(buildTrack(TRACKS[1]), roster(FIELD, 0), { seed: 3 });
  for (let i = 0; i < 60 * 8; i++) stepRace(race, {}, TICK);
  assert.ok(race.karts.every((k) => Number.isFinite(k.x) && k.v > 5));
});
