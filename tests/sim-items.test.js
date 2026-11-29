import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, pointAt } from '../src/sim/track.js';
import skyline from '../src/tracks/savanna-loop.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { ITEMS, ITEM_RULES, TICK } from '../src/config.js';

const track = buildTrack(skyline);
const DT = TICK;
const cfg = (id) => ITEMS.find((i) => i.id === id);
const bot = (i) => ({ id: 'bot' + i, name: 'B' + i, racer: 'penguin', kart: 'leaf', assist: true, autoGas: true, isBot: true });
const kid = { id: 'kid', name: 'Kid', racer: 'cheetah', kart: 'leaf', assist: true, autoGas: true, isBot: false };

// A race with the kid and some bots parked at the given distances along the road
// (`at` is a list of metres, kid first). Karts are put back after every step, so
// they stand still and places stay as set; items still act on them.
function parked(at) {
  const race = createRace(track, [kid, ...at.slice(1).map((_, i) => bot(i + 1))], { seed: 5 });
  while (race.phase === 'countdown') stepRace(race, {}, DT);
  const spot = race.karts.map((k, i) => ({ ...pointAt(track, at[i], 0), s: at[i] }));
  const pin = () => race.karts.forEach((k, i) => Object.assign(k, { x: spot[i].x, z: spot[i].z, s: spot[i].s, hint: spot[i].i, lat: 0, prog: at[i], v: 0 }));
  pin();
  stepRace(race, {}, DT); // settles places
  pin();
  race.step = (use = 0, n = 1) => {
    for (let i = 0; i < n; i++) { stepRace(race, { kid: { use } }, DT); pin(); }
  };
  race.tap = () => { race.step(1); race.step(0); };
  return race;
}

test('hold keeps the item; release uses it exactly once', () => {
  const race = parked([500]);
  const k = race.karts[0];
  k.item = 'boost';
  race.step(1, 120); // held for two seconds
  assert.equal(k.item, 'boost');
  assert.equal(k.holding, true);
  assert.equal(k.boost, 0);
  const uses = [];
  for (const u of [1, 0, 0, 1, 0]) { race.step(u); uses.push(...race.events.filter((e) => e.type === 'use')); }
  assert.equal(uses.length, 1);
  assert.equal(k.item, null);
  assert.ok(k.boost > 1.4);
  assert.equal(k.holding, false);
});

test('a tap uses the item on release; mega boosts longer', () => {
  const race = parked([500]);
  race.karts[0].item = 'mega';
  race.tap();
  assert.equal(race.karts[0].item, null);
  assert.ok(race.karts[0].boost > cfg('boost').time + 1);
});

test('a button already down when the roulette settles starts holding then', () => {
  const race = parked([500]);
  const k = race.karts[0];
  k.rolling = 0.02;
  race.step(1, 3);
  assert.ok(k.item);
  assert.equal(k.holding, true);
});

test('melon rolls along the road, spins a kart ahead, never the thrower', () => {
  const race = parked([440, 500]);
  const [me, ahead] = race.karts;
  me.item = 'melon';
  race.tap();
  const m = race.hazards.find((h) => h.type === 'melon');
  assert.ok(m);
  const start = Math.hypot(m.x - ahead.x, m.z - ahead.z);
  race.step(0, 15);
  assert.ok(Math.hypot(m.x - ahead.x, m.z - ahead.z) < start, 'closing in');
  let hit;
  for (let i = 0; i < 120 && !hit; i++) { race.step(); hit = race.events.find((e) => e.type === 'hit'); }
  assert.deepEqual([hit.id, hit.by, hit.blocked], [ahead.id, 'melon', false]);
  assert.ok(ahead.spin > 0 && ahead.spin <= cfg('melon').time);
  assert.equal(me.spin, 0);
  assert.equal(race.hazards.length, 0);
});

test('melon with nothing ahead just expires', () => {
  const race = parked([500, 440]);
  race.karts[0].item = 'melon';
  race.tap();
  race.step(0, 60 * cfg('melon').life + 5);
  assert.equal(race.hazards.length, 0);
  assert.equal(race.karts[1].spin, 0);
});

test('bees slow the kart one place ahead, not the others', () => {
  const race = parked([400, 450, 520]);
  const [me, one, two] = race.karts;
  me.item = 'bees';
  race.tap();
  assert.equal(race.hazards[0].target, one.id);
  let hit;
  for (let i = 0; i < 180 && !hit; i++) { race.step(); hit = race.events.find((e) => e.type === 'hit'); }
  assert.deepEqual([hit.id, hit.by], [one.id, 'bees']);
  assert.ok(one.slow > 1 && one.slow <= cfg('bees').time);
  assert.equal(two.slow + me.slow, 0);
});

test('bees from the leader fizzle harmlessly', () => {
  const race = parked([500, 450]);
  race.karts[0].item = 'bees';
  race.tap();
  race.step(0, 120);
  assert.equal(race.hazards.length, 0);
  assert.equal(race.karts[1].slow + race.karts[1].spin, 0);
  assert.ok(!race.events.some((e) => e.type === 'hit'));
});

test('cloud slows every unfinished kart ahead and nobody else', () => {
  const race = parked([400, 450, 520, 300]);
  const [me, a, b, behind] = race.karts;
  b.finished = true; // a finisher is left alone
  me.item = 'cloud';
  race.tap();
  assert.ok(a.slow > 1 && a.slow <= cfg('cloud').time);
  assert.equal(b.slow + behind.slow + me.slow, 0);
  assert.equal(race.hazards.length, 0);
});

test('a slowed kart has a capped top speed', () => {
  const race = parked([400, 450]);
  const a = race.karts[1];
  race.karts[0].item = 'cloud';
  race.tap();
  a.v = 20;
  for (let i = 0; i < 30; i++) stepRace(race, {}, DT); // not pinned: let it run
  assert.ok(a.v < 22 * cfg('cloud').slow + 0.5, 'v ' + a.v);
  assert.ok(a.v > 5);
});

test('a bubble blocks every kind of hit', () => {
  for (const item of ['melon', 'bees', 'cloud', 'puddle']) {
    const race = parked([440, 500]);
    const [me, ahead] = race.karts;
    ahead.bubble = 10;
    me.item = item;
    if (item === 'puddle') me.item = null, race.hazards.push({ id: 90, type: 'puddle', owner: me.id, x: ahead.x, z: ahead.z, age: 5 });
    race.tap();
    race.step(0, 150);
    assert.equal(ahead.bubble, 0, item);
    assert.equal(ahead.spin + ahead.slow, 0, item);
  }
});

test('safe window: after a hit nothing more lands, then it ends', () => {
  const race = parked([440, 500]);
  const [me, ahead] = race.karts;
  me.item = 'melon';
  race.tap();
  race.step(0, 120);
  assert.ok(ahead.safe > 0);
  // A second melon passes through the safe kart without being used up.
  ahead.spin = 0;
  race.hazards.push({ id: 91, type: 'puddle', owner: me.id, x: ahead.x, z: ahead.z, age: 5 });
  race.step();
  assert.equal(ahead.spin, 0);
  assert.equal(race.hazards.length, 1);
  let hit = false; // the spin is short, so look for it on every step
  for (let i = 0; i < Math.ceil(ITEM_RULES.safe * 60) && !hit; i++) { race.step(); hit = ahead.spin > 0; }
  assert.ok(hit, 'hit once the window is over');
});

test('a comet kart ignores every hit', () => {
  const race = parked([440, 500]);
  const [me, ahead] = race.karts;
  ahead.comet = 5;
  me.item = 'cloud';
  race.tap();
  assert.equal(ahead.slow, 0);
  assert.equal(ahead.safe, 0);
});

// Seeded rolls for a kart in the given place (everyone else parked 10 m apart).
function rolls(slot, gap, n = 600) {
  const at = [0, 1, 2, 3].map((i) => 1000 - i * gap);
  const race = parked(at);
  const k = race.karts[slot];
  const counts = {};
  for (let i = 0; i < n; i++) {
    k.item = null; k.rolling = 0.001;
    race.step();
    counts[k.item] = (counts[k.item] || 0) + 1;
  }
  return counts;
}

test('a kart far behind rolls strong items much more than the leader; the leader never gets weight-0 items', () => {
  const lead = rolls(0, 10), last = rolls(3, 10), far = rolls(3, 60);
  for (const id of ['mega', 'bees', 'cloud', 'comet']) assert.equal(lead[id] || 0, 0, id);
  for (const id of ['mega', 'comet']) assert.ok((last[id] || 0) > 30, id);
  const strong = (c) => ['mega', 'bees', 'cloud', 'comet'].reduce((a, id) => a + (c[id] || 0), 0);
  assert.ok(strong(last) > 250);
  assert.ok(strong(far) >= strong(last) - 30);
});

test('a kart 120 m back rolls like last place even while in 2nd place', () => {
  const race = parked([1000, 1000 - ITEM_RULES.gapFull, 500, 400]);
  race.karts[1].place = 2;
  const k = race.karts[1];
  let strong = 0;
  for (let i = 0; i < 400; i++) { k.item = null; k.rolling = 0.001; race.step(); if (['mega', 'bees', 'cloud', 'comet'].includes(k.item)) strong++; }
  // 2nd of 4 by place is t = 1/3; gap pushes it to t = 1, so strong items dominate.
  assert.ok(strong > 200, 'strong ' + strong);
});

test('full bot races still finish and nobody is stopped for long', () => {
  for (const seed of [1, 2, 3]) {
    const race = createRace(track, [0, 1, 2, 3].map(bot), { laps: 3, seed });
    const still = {};
    let worst = 0, hits = 0;
    for (let i = 0; i < 400 * 60 && race.phase !== 'finished'; i++) {
      stepRace(race, {}, DT);
      hits += race.events.filter((e) => e.type === 'hit').length;
      if (race.phase !== 'racing') continue;
      for (const k of race.karts) {
        still[k.id] = k.v < 2 && !k.finished ? (still[k.id] || 0) + DT : 0;
        worst = Math.max(worst, still[k.id]);
      }
    }
    assert.equal(race.phase, 'finished', 'seed ' + seed);
    assert.ok(race.karts.every((k) => k.finished));
    assert.ok(worst < 2, `stopped ${worst.toFixed(1)} s (seed ${seed})`);
    assert.ok(hits > 0, 'items are being used');
  }
});
