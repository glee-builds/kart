// The corner slide: when it starts, which way it leans, how it charges, what ends it, what it pays.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, pointAt } from '../src/sim/track.js';
import base from '../src/tracks/savanna-loop.js';
import { kartSpec, makeKart, stepKart, slideLevel } from '../src/sim/kart.js';
import { guide } from '../src/sim/assist.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { SLIDE, ASSIST, TICK } from '../src/config.js';

// No ramps, paths or animals: the road is just the road. The first 128 m are straight.
// The bends are found from SLIDE.curv, so the tests hold at any setting: the longest bend that is
// clearly sharper than the threshold, left (+1) and right (-1).
const track = buildTrack({ ...base, ramps: [], shortcuts: [], crossings: [] });
function longestBend(sign) {
  let best = null, from = null;
  for (let s = 140; s <= track.length - 20; s += 0.5) {
    const hit = sign * pointAt(track, s, 0).curv >= SLIDE.curv * 1.15;
    if (hit && from === null) from = s;
    if (!hit && from !== null) { if (!best || s - from > best.to - best.from) best = { from, to: s }; from = null; }
  }
  return best;
}
const LEFT = longestBend(1), RIGHT = longestBend(-1);
const LOOK = Math.max(ASSIST.minLook, kartSpec({ kart: 'leaf' }, 3).maxSpeed * ASSIST.lookahead);
const IN_LEFT = LEFT.from - LOOK + 4, IN_RIGHT = RIGHT.from - LOOK + 4; // the look-ahead point is inside the bend
const BEFORE_LEFT = LEFT.from - LOOK - 3, BEFORE_RIGHT = RIGHT.from - LOOK - 3; // a fresh kart here meets this bend first
const spec = (o = {}) => ({ ...kartSpec({ kart: 'leaf', assist: true, autoGas: true }, 3), ...o });
const plain = (o = {}) => spec({ assist: false, autoGas: false, ...o }); // not guided
const top = spec().maxSpeed;

function put(s, v = top, extra = {}, lat = 0) {
  const k = makeKart('k', 0, track), p = pointAt(track, s, lat);
  Object.assign(k, { x: p.x, z: p.z, h: p.h, v, s, lat, hint: p.i, prog: s, lap: 1, lane: lat / track.half, ...extra });
  return k;
}
const GAS = { gas: 1, steer: 0 };
function run(k, sp, seconds, input = GAS, each = () => {}) {
  for (let i = 0; i < Math.round(seconds / TICK); i++) each(stepKart(k, input, track, sp, TICK), i);
}
// A kart in the middle of a slide on the straight (the slide's own condition no longer holds): only the grace keeps it.
const onStraight = (extra = {}) => put(60, top, { slide: 1, charge: 1, ...extra });

test('the numbers the slide leans on exist', () => {
  assert.ok(SLIDE.minSpeed > 0 && SLIDE.curv > 0 && SLIDE.steer > 0 && SLIDE.inside > 1 && SLIDE.grace > 0);
  assert.equal(SLIDE.levels.length, 2);
  assert.equal(SLIDE.boosts.length, 2);
  assert.equal(slideLevel(0), 0);
  assert.equal(slideLevel(SLIDE.levels[0] - 0.01), 0);
  assert.equal(slideLevel(SLIDE.levels[0]), 1);
  assert.equal(slideLevel(SLIDE.levels[1] - 0.01), 1);
  assert.equal(slideLevel(SLIDE.levels[1]), 2);
  assert.equal(slideLevel(99), 2);
});

test('a fresh kart is not sliding and has no charge', () => {
  const k = makeKart('k', 0, track);
  assert.equal(k.slide, 0);
  assert.equal(k.charge, 0);
});

// ---- start conditions and direction ----

test('a guided kart slides into a left bend (slide +1) and a right bend (slide -1)', () => {
  for (const [s, want] of [[BEFORE_LEFT, 1], [BEFORE_RIGHT, -1]]) {
    const k = put(s), sp = spec();
    let started = 0, first = 0;
    run(k, sp, 3, GAS, (out) => { if (out.slide) { started++; first ||= k.slide; } });
    assert.ok(started >= 1, `a slide started near ${s}`);
    assert.equal(first, want, `sign near ${s}`);
  }
});

test('the slide starts as the kart turns in: guided steering looks ahead, so it starts before the bend', () => {
  const k = put(BEFORE_LEFT - 20), sp = spec();
  let at = null;
  run(k, sp, 2, GAS, (out) => { if (out.slide && at === null) at = k.s; });
  assert.ok(at !== null && at < LEFT.from, `started at ${at} m, bend begins at ${LEFT.from} m`);
  assert.ok(at > BEFORE_LEFT - 20);
});

test('no slide on a straight, however fast', () => {
  const k = put(10), sp = spec();
  run(k, sp, 3, GAS, (out) => assert.ok(!out.slide));
  assert.equal(k.slide, 0);
  assert.equal(k.charge, 0);
});

test('no slide below the minimum speed, a slide just above it', () => {
  const slow = put(IN_LEFT, SLIDE.minSpeed * top - 3), fast = put(IN_LEFT, SLIDE.minSpeed * top + 3), sp = spec();
  // Keep the speed steady: a held brake-free coast would change it, so pin it each step.
  let a = 0, b = 0;
  for (let i = 0; i < 120; i++) {
    slow.v = SLIDE.minSpeed * top - 3; fast.v = SLIDE.minSpeed * top + 3;
    if (stepKart(slow, GAS, track, sp, TICK).slide) a++;
    if (stepKart(fast, GAS, track, sp, TICK).slide) b++;
    if (b) break;
  }
  assert.equal(a, 0);
  assert.equal(slow.slide, 0);
  assert.ok(b >= 1);
});

test('a kart that is not guided slides when its wheel is turned far enough, on a straight road', () => {
  const right = put(10), left = put(10), light = put(10), sp = plain();
  for (let i = 0; i < 40; i++) {
    stepKart(right, { gas: 1, steer: 1 }, track, sp, TICK);
    stepKart(left, { gas: 1, steer: -1 }, track, sp, TICK);
    stepKart(light, { gas: 1, steer: SLIDE.steer - 0.2 }, track, sp, TICK);
  }
  assert.equal(right.slide, -1, 'wheel to the right: right-hand bend');
  assert.equal(left.slide, 1, 'wheel to the left: left-hand bend');
  assert.equal(light.slide, 0, 'a gentle wheel does not slide');
  assert.ok(right.steer >= SLIDE.steer && left.steer <= -SLIDE.steer);
});

test('an unguided kart ignores the road ahead: a bend does nothing without the wheel', () => {
  const k = put(IN_LEFT), sp = plain();
  run(k, sp, 0.5, { gas: 1, steer: 0 });
  assert.equal(k.slide, 0);
});

test('a kart in the air, off the road, spinning, on a secret path or finished does not start a slide', () => {
  const sp = spec();
  const cases = { air: { air: 0.5 }, offroad: { grass: 1 }, spin: { spin: 1 }, finished: { finished: true } };
  for (const [name, extra] of Object.entries(cases)) {
    const k = put(180, top, extra.grass ? {} : extra, extra.grass ? track.half + 1 : 0);
    let n = 0;
    for (let i = 0; i < 20; i++) {
      if (!extra.grass) Object.assign(k, extra); // hold the state (the grass is a place, not a flag)
      if (stepKart(k, GAS, track, sp, TICK).slide) n++;
    }
    assert.equal(n, 0, name);
    assert.equal(k.slide, 0, name);
  }
});

// ---- charge and the inside bonus ----

test('charge counts seconds while sliding and is 0 when not sliding', () => {
  const k = put(IN_LEFT), sp = spec({ boostTime: 1 });
  let sliding = 0;
  run(k, sp, 0.6, GAS, () => { if (k.slide) sliding++; });
  assert.ok(sliding > 0);
  // Sliding steps each add one tick (no inside lean, no bonus).
  assert.ok(Math.abs(k.charge - sliding * TICK) < 1e-9 || k.slide === 0, `charge ${k.charge} after ${sliding} steps`);
  const flat = put(10);
  run(flat, sp, 1);
  assert.equal(flat.charge, 0);
});

// The kart already sliding left, in the middle of the left bend, with raw steer as given.
const bendCharge = (steer, { bot = false, guided = true } = {}) => {
  const k = put(IN_LEFT, top, { slide: 1, charge: 0, isBot: bot }), sp = guided ? spec() : plain();
  if (!guided) k.steer = -1; // wheel held left: the unguided way to stay in the slide
  for (let i = 0; i < 10; i++) {
    if (!guided) k.steer = -1;
    stepKart(k, { gas: 1, steer }, track, sp, TICK);
  }
  return k;
};

test('a person leaning into the bend charges SLIDE.inside times faster', () => {
  const plainK = bendCharge(0), leaning = bendCharge(-1);
  assert.equal(plainK.slide, 1);
  assert.equal(leaning.slide, 1);
  assert.ok(Math.abs(plainK.charge - 10 * TICK) < 1e-9, `${plainK.charge}`);
  assert.ok(Math.abs(leaning.charge - 10 * TICK * SLIDE.inside) < 1e-9, `${leaning.charge}`);
});

test('the lean must be at least 0.3 and toward the inside', () => {
  assert.ok(Math.abs(bendCharge(-0.29).charge - 10 * TICK) < 1e-9, 'a slight lean is not enough');
  assert.ok(Math.abs(bendCharge(-0.3).charge - 10 * TICK * SLIDE.inside) < 1e-9, '0.3 is enough');
  assert.ok(Math.abs(bendCharge(1).charge - 10 * TICK) < 1e-9, 'leaning to the outside is no bonus');
});

test('the inside bonus mirrors in a right-hand bend', () => {
  const k = put(IN_RIGHT, top, { slide: -1, charge: 0 }), sp = spec();
  for (let i = 0; i < 10; i++) stepKart(k, { gas: 1, steer: 1 }, track, sp, TICK);
  assert.equal(k.slide, -1);
  assert.ok(Math.abs(k.charge - 10 * TICK * SLIDE.inside) < 1e-9);
});

test('CPU racers get no inside bonus, and neither does an unguided kart', () => {
  assert.ok(Math.abs(bendCharge(-1, { bot: true }).charge - 10 * TICK) < 1e-9);
  const free = bendCharge(-1, { guided: false });
  assert.equal(free.slide, 1);
  assert.ok(Math.abs(free.charge - 10 * TICK) < 1e-9, `${free.charge}`);
});

// ---- grace ----

test('a short straight does not end the slide: the grace keeps it and the charge waits', () => {
  const k = onStraight(), sp = spec();
  const steps = Math.floor((SLIDE.grace - 0.02) / TICK);
  for (let i = 0; i < steps; i++) {
    const out = stepKart(k, GAS, track, sp, TICK);
    assert.equal(out.mini, 0);
  }
  assert.equal(k.slide, 1);
  assert.equal(k.charge, 1, 'no charge while waiting');
});

test('the condition coming back during the grace restarts the wait', () => {
  const k = put(IN_LEFT, top, { slide: 1, charge: 0.4, slideGap: SLIDE.grace - 0.01 });
  const sp = spec();
  let gone = false;
  run(k, sp, 0.5, GAS, (out) => { if (out.mini || (!k.slide && k.charge === 0 && k.s > LEFT.from - LOOK)) gone = true; });
  assert.ok(k.charge > 0.4 || k.slide === 1, 'the slide carried on into the bend');
  assert.ok(!gone || k.s > LEFT.to);
});

test('after the grace the slide ends and pays', () => {
  const k = onStraight(), sp = spec();
  let mini = 0;
  run(k, sp, SLIDE.grace + 0.1, GAS, (out) => { mini = mini || out.mini; });
  assert.equal(k.slide, 0);
  assert.equal(k.charge, 0);
  assert.ok(mini > 0);
});

// ---- ends with no payout ----

function noPayout(name, k, sp, input = GAS) {
  const out = stepKart(k, input, track, sp, TICK);
  assert.equal(out.mini, 0, `${name}: no payout`);
  assert.equal(k.boost, 0, `${name}: no boost`);
  return out;
}

test('a hit (spin) ends the slide with no payout', () => {
  const k = onStraight({ spin: 1.5 });
  noPayout('spin', k, spec());
  assert.equal(k.slide, 0);
  assert.equal(k.charge, 0);
});

test('leaving the road ends the slide with no payout', () => {
  const k = put(60, top, { slide: 1, charge: 1 }, track.half + 1); // on the grass
  noPayout('offroad', k, spec());
  assert.equal(k.slide, 0);
  assert.equal(k.charge, 0);
});

test('taking off ends the slide with no payout', () => {
  const k = onStraight({ air: 0.5 });
  noPayout('air', k, spec());
  assert.equal(k.slide, 0);
  assert.equal(k.charge, 0);
  const ramped = buildTrack({ ...base, ramps: [{ at: 0.2 }], shortcuts: [], crossings: [] });
  const r = ramped.ramps[0], p = pointAt(ramped, r.s - 3, 0), j = makeKart('j', 0, ramped);
  Object.assign(j, { x: p.x, z: p.z, h: p.h, v: 20, s: r.s - 3, lat: 0, hint: p.i, prog: r.s - 3, slide: -1, charge: 2 });
  let jumped = false;
  for (let i = 0; i < 30 && !jumped; i++) { const out = stepKart(j, GAS, ramped, spec(), TICK); jumped = out.jump; assert.equal(out.mini, 0); }
  assert.ok(jumped);
  assert.equal(j.slide, 0);
  assert.equal(j.charge, 0);
  assert.equal(j.boost, 0);
});

test('entering a secret path ends the slide with no payout', () => {
  const cut = buildTrack({ ...base, ramps: [], shortcuts: [{ from: 0.3, to: 0.45, side: 1 }], crossings: [] });
  const c = cut.cuts[0], p = pointAt(cut, c.from - 4, cut.half * 0.8), k = makeKart('k', 0, cut);
  Object.assign(k, { x: p.x, z: p.z, h: p.h, v: 20, s: c.from - 4, lat: cut.half * 0.8, hint: p.i, prog: c.from - 4, slide: 1, charge: 2 });
  let on = false;
  for (let i = 0; i < 120 && !on; i++) { const out = stepKart(k, GAS, cut, spec(), TICK); on = k.cut >= 0; assert.equal(out.mini, 0); }
  assert.ok(on);
  assert.equal(k.slide, 0);
  assert.equal(k.charge, 0);
  stepKart(k, GAS, cut, spec(), TICK);
  assert.equal(k.boost, 0);
});

test('a change of direction ends the old slide with no payout and starts the new one', () => {
  const k = put(IN_LEFT, top, { slide: -1, charge: 3 }), sp = spec(); // the left bend, but sliding right
  const out = stepKart(k, GAS, track, sp, TICK);
  assert.equal(out.mini, 0);
  assert.equal(k.boost, 0);
  assert.equal(out.slide, true, 'a new slide begins');
  assert.equal(k.slide, 1);
  assert.ok(k.charge <= TICK + 1e-9, 'the charge starts again');
});

test('slowing under the minimum speed ends it after the grace, with the payout', () => {
  const k = onStraight({ v: 3, charge: SLIDE.levels[0] + 0.1 }), sp = spec();
  let mini = 0;
  for (let i = 0; i < 30; i++) { k.v = 3; mini = mini || stepKart(k, { brake: 1 }, track, sp, TICK).mini; }
  assert.equal(mini, 1);
});

// ---- payout ----

test('a short slide pays nothing, a medium one level 1, a long one level 2', () => {
  const sp = spec({ boostTime: 1 });
  const ends = (charge) => {
    const k = onStraight({ charge }); let mini = 0;
    run(k, sp, SLIDE.grace + 0.1, GAS, (out) => { mini = mini || out.mini; });
    return { mini, boost: k.boost };
  };
  const none = ends(SLIDE.levels[0] - 0.05), one = ends(SLIDE.levels[0]), two = ends(SLIDE.levels[1]);
  assert.equal(none.mini, 0);
  assert.equal(none.boost, 0);
  assert.equal(one.mini, 1);
  assert.ok(one.boost > 0 && one.boost <= SLIDE.boosts[0], `${one.boost}`);
  assert.equal(two.mini, 2);
  assert.ok(two.boost > one.boost);
});

test('the boost is exactly SLIDE.boosts[level - 1] times the kart boostTime on the step it is paid', () => {
  for (const boostTime of [1, 1.5]) for (const level of [1, 2]) {
    const k = onStraight({ charge: SLIDE.levels[level - 1] }), sp = spec({ boostTime });
    let paid = null;
    for (let i = 0; i < 60 && paid === null; i++) {
      const before = k.boost, out = stepKart(k, GAS, track, sp, TICK);
      if (out.mini) { assert.equal(out.mini, level); paid = k.boost; assert.equal(before, 0); }
    }
    assert.ok(paid !== null);
    // The countdown runs first in the step, so the boost is whole when paid.
    assert.ok(Math.abs(paid - SLIDE.boosts[level - 1] * boostTime) < 1e-9, `level ${level} x${boostTime}: ${paid}`);
  }
});

test('a payout never shortens a boost already running', () => {
  const k = onStraight({ charge: SLIDE.levels[0], boost: 5 });
  run(k, spec(), SLIDE.grace + 0.1);
  assert.ok(k.boost > 4);
});

test('the boost makes the kart faster than its top speed', () => {
  const k = onStraight({ charge: SLIDE.levels[1] }), sp = spec();
  run(k, sp, SLIDE.grace + 0.4);
  assert.ok(k.v > sp.maxSpeed + 1, `${k.v} vs ${sp.maxSpeed}`);
});

test('guided steering does not take the boost away: a boosted kart is exempt from the corner slow-down', () => {
  const k = put(IN_LEFT, top + 8, { boost: 1 });
  const bendNow = Math.max(Math.abs(pointAt(track, k.s + 20, 0).curv));
  assert.ok(bendNow >= SLIDE.curv);
  const free = guide(k, { steer: 0, gas: 1, brake: 0, use: 0 }, track, TICK, spec());
  assert.equal(free.gas, 1);
  assert.equal(free.brake, 0);
  const slowed = guide({ ...k, boost: 0 }, { steer: 0, gas: 1, brake: 0, use: 0 }, track, TICK, spec());
  assert.ok(slowed.gas === 0 || slowed.brake === 1, 'without the boost the same kart is eased off');
  assert.ok(ASSIST.cornerSlow < 1);
});

// ---- the race: events, CPU racers, determinism ----

const roster = (n = 3) => Array.from({ length: n }, (_, i) => ({ id: i ? 'cpu' + i : 'me', name: 'P', racer: 'elephant', kart: 'leaf', assist: true, autoGas: true, isBot: i > 0 }));

function logRace(seed, seconds = 40) {
  const race = createRace(track, roster(), { seed });
  const log = [], events = [];
  while (race.time < seconds) {
    stepRace(race, { me: { steer: 0, gas: 1 } }, TICK);
    for (const e of race.events) if (e.type === 'slide' || e.type === 'mini') events.push({ ...e, at: race.time });
    log.push(race.karts.map((k) => `${k.slide}:${k.charge.toFixed(4)}:${k.boost > 0 ? 1 : 0}`).join(' '));
  }
  return { log, events, race };
}

test('the race reports slide and mini events with the contract shape', () => {
  const { events } = logRace(4);
  const slides = events.filter((e) => e.type === 'slide'), minis = events.filter((e) => e.type === 'mini');
  assert.ok(slides.length > 0 && minis.length > 0);
  for (const e of slides) assert.deepEqual(Object.keys(e).filter((x) => x !== 'at').sort(), ['id', 'type']);
  for (const e of minis) { assert.deepEqual(Object.keys(e).filter((x) => x !== 'at').sort(), ['id', 'level', 'type']); assert.ok(e.level === 1 || e.level === 2); }
  assert.ok(events.every((e) => ['me', 'cpu1', 'cpu2'].includes(e.id)));
});

test('CPU racers slide and earn the boosts like any guided kart', () => {
  const { events } = logRace(4, 60);
  for (const id of ['cpu1', 'cpu2']) {
    assert.ok(events.some((e) => e.type === 'slide' && e.id === id), `${id} slid`);
    assert.ok(events.some((e) => e.type === 'mini' && e.id === id), `${id} was paid`);
  }
});

test('every mini follows a slide of the same kart, and slide is only ever -1, 0 or 1', () => {
  const race = createRace(track, roster(4), { seed: 9 }), open = new Set();
  while (race.time < 50) {
    stepRace(race, { me: { steer: 0, gas: 1 } }, TICK);
    for (const e of race.events) {
      if (e.type === 'slide') open.add(e.id);
      if (e.type === 'mini') { assert.ok(open.has(e.id), 'mini without a slide'); open.delete(e.id); }
    }
    for (const k of race.karts) {
      assert.ok(k.slide === -1 || k.slide === 0 || k.slide === 1);
      assert.ok(k.charge >= 0);
      if (k.slide === 0) assert.equal(k.charge, 0);
    }
  }
});

test('the same race twice gives the same slides, charges and events', () => {
  const a = logRace(7), b = logRace(7);
  assert.deepEqual(a.log, b.log);
  assert.deepEqual(a.events, b.events);
  assert.ok(a.events.length > 0);
});

test('a snapshot copy of a kart (what a guest predicts from) steps the same as the original', () => {
  const k = put(BEFORE_LEFT), sp = spec();
  run(k, sp, 0.4);
  const twin = JSON.parse(JSON.stringify(k));
  run(k, sp, 1.5);
  run(twin, sp, 1.5);
  assert.equal(twin.slide, k.slide);
  assert.equal(twin.charge, k.charge);
  assert.equal(twin.boost, k.boost);
});
