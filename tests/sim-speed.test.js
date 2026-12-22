import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack, pointAt } from '../src/sim/track.js';
import { TRACKS } from '../src/tracks/index.js';
import base from '../src/tracks/savanna-loop.js';
import { kartSpec, makeKart, stepKart } from '../src/sim/kart.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { PHYS, SLIDE, SPEEDS, DEFAULT_SPEED, ITEMS, SHORTCUT, TICK, speedById } from '../src/config.js';

const lone = (extra = {}) => ({ id: 'me', name: 'Me', racer: 'elephant', kart: 'leaf', assist: true, autoGas: true, ...extra });
const scale = (id) => speedById(id).scale;

test('gallop is the default class and its spec is the unscaled spec', () => {
  assert.equal(DEFAULT_SPEED, 'gallop');
  const a = kartSpec(lone(), 3), b = kartSpec(lone(), 3, 'gallop'), c = kartSpec(lone(), 3, 'nonsense');
  assert.equal(a.pace, 1);
  assert.deepEqual(b, a);
  assert.deepEqual(c, a);
  assert.equal(a.maxSpeed, PHYS.maxSpeed);
  assert.equal(a.boostSpeed, PHYS.boostSpeed);
  assert.equal(a.accel, PHYS.accel * 1);
  assert.equal(a.offroadMax, PHYS.offroadMax);
  assert.equal(a.brake, PHYS.brake);
  assert.equal(a.reverseMax, PHYS.reverseMax);
});

test('a class scales top speed, boost, acceleration, braking, the grass, reversing and the comet', () => {
  const g = kartSpec(lone(), 3, 'gallop');
  for (const cls of SPEEDS) {
    const sp = kartSpec(lone(), 3, cls.id);
    assert.equal(sp.pace, cls.scale);
    for (const key of ['maxSpeed', 'boostSpeed', 'accel', 'brake', 'offroadMax', 'reverseMax']) {
      assert.ok(Math.abs(sp[key] - g[key] * cls.scale) < 1e-9, `${cls.id} ${key}`);
    }
    assert.ok(Math.abs(sp.cometSpeed - ITEMS.find((i) => i.id === 'comet').speed * cls.scale) < 1e-9);
    assert.equal(sp.turnRate, g.turnRate, 'steering is not scaled');
  }
  assert.ok(kartSpec(lone(), 3, 'stroll').maxSpeed < g.maxSpeed && g.maxSpeed < kartSpec(lone(), 3, 'stampede').maxSpeed);
});

test('createRace takes a speed class, remembers it and gives every kart a spec at that pace', () => {
  const track = buildTrack(base);
  for (const cls of SPEEDS) {
    const race = createRace(track, [lone(), lone({ id: 'c', isBot: true })], { seed: 1, speed: cls.id });
    assert.equal(race.speed, cls.id);
    assert.ok(Object.values(race.specs).every((s) => s.pace === cls.scale));
  }
  assert.equal(createRace(track, [lone()], { seed: 1 }).speed, 'gallop');
  assert.equal(createRace(track, [lone()], { seed: 1, speed: 'warp' }).speed, 'gallop');
  assert.equal(createRace(track, [lone()], { speed: undefined }).speed, 'gallop');
});

test('a kart really tops out higher in a faster class', () => {
  const track = buildTrack({ ...base, ramps: [], shortcuts: [], crossings: [] });
  const top = (id) => {
    const sp = { ...kartSpec({ kart: 'leaf', assist: true }, 3, id), noSlide: true }, k = makeKart('k', 0, track), p = pointAt(track, 20, 0);
    Object.assign(k, { x: p.x, z: p.z, h: p.h, s: 20, lat: 0, hint: p.i, prog: 20 });
    let mx = 0;
    for (let i = 0; i < 60 * 12; i++) { stepKart(k, { gas: 1 }, track, sp, TICK); mx = Math.max(mx, k.v); }
    return mx;
  };
  assert.ok(top('stroll') < top('gallop') && top('gallop') < top('stampede'));
  assert.ok(Math.abs(top('stampede') / top('gallop') - scale('stampede')) < 0.02);
});

test('the comet runs at the scaled speed', () => {
  const track = buildTrack({ ...base, ramps: [], shortcuts: [], crossings: [] });
  const run = (id) => {
    const sp = kartSpec({ kart: 'leaf' }, 3, id), k = makeKart('k', 0, track), p = pointAt(track, 20, 0);
    Object.assign(k, { x: p.x, z: p.z, h: p.h, s: 20, lat: 0, hint: p.i, prog: 20, v: sp.cometSpeed, comet: 1 });
    stepKart(k, { gas: 1 }, track, sp, TICK);
    return [k.v, sp.cometSpeed];
  };
  for (const cls of SPEEDS) { const [v, c] = run(cls.id); assert.ok(Math.abs(v - c) < 0.2, `${cls.id}: ${v} vs ${c}`); }
});

test('a secret path carries a kart at its pace times the class scale', () => {
  const def = { ...base, ramps: [], shortcuts: [{ from: 0.26, to: 0.43, side: 1 }], crossings: [] };
  const track = buildTrack(def), c = track.cuts[0];
  for (const cls of SPEEDS) {
    const sp = kartSpec({ kart: 'leaf' }, 3, cls.id), k = makeKart('k', 0, track), p = pointAt(track, c.from - 4, track.half * 0.8);
    Object.assign(k, { x: p.x, z: p.z, h: p.h, s: c.from - 4, lat: p.lat ?? track.half * 0.8, hint: p.i, prog: c.from - 4, v: 20 });
    let on = false;
    for (let i = 0; i < 120 && !on; i++) { stepKart(k, { gas: 1 }, track, sp, TICK); on = k.cut >= 0; }
    assert.ok(on, `${cls.id} enters the path`);
    for (let i = 0; i < 90; i++) stepKart(k, { gas: 1 }, track, sp, TICK); // the speed eases to the path's pace in well under a second
    assert.ok(Math.abs(k.v - c.speed * cls.scale) < 0.01, `${cls.id} ${k.v}`);
    assert.ok(k.v >= SHORTCUT.minSpeed * cls.scale - 0.01 && k.v <= SHORTCUT.speed * cls.scale + 0.01);
  }
});

test('the melon and the bees travel faster in a faster class', () => {
  const track = buildTrack(base);
  const speedOf = (id, type) => {
    const race = createRace(track, [lone(), lone({ id: 'b', isBot: true })], { seed: 1, speed: id });
    race.phase = 'racing'; race.time = 5;
    const [a, b] = race.karts;
    a.item = type === 'melon' ? 'melon' : 'bees'; a.holding = true;
    b.place = 1; a.place = 2; b.prog = 50;
    stepRace(race, { me: { use: 1 } }, TICK); // hold
    stepRace(race, { me: { use: 0 } }, TICK); // let go: fired
    const h = race.hazards[0];
    assert.ok(h, `${type} was thrown`);
    const x0 = h.x, z0 = h.z;
    stepRace(race, {}, TICK);
    return Math.hypot(h.x - x0, h.z - z0) / TICK;
  };
  const melonCfg = ITEMS.find((i) => i.id === 'melon');
  assert.ok(Math.abs(speedOf('gallop', 'melon') - melonCfg.speed) < 3);
  assert.ok(speedOf('stampede', 'melon') > speedOf('gallop', 'melon') * 1.1);
  assert.ok(speedOf('stroll', 'melon') < speedOf('gallop', 'melon') * 0.9);
});

// The proof that guided steering copes. A steady guided player (auto gas, holding a lane) drives a
// full race alone on each track at each class and must never leave the road: not a nibble of grass,
// let alone the barrier. Three lanes, none of them far enough out to enter a secret path.
const LANES = [-0.4, 0, 0.4];
const wall = {};
for (const def of TRACKS) {
  for (const cls of SPEEDS) {
    test(`guided steering keeps a steady kart on the road: ${def.id} at ${cls.id}`, () => {
      const track = buildTrack(def);
      for (const lane of LANES) {
        const race = createRace(track, [lone()], { seed: 11, speed: cls.id });
        const k = race.karts[0];
        let off = 0, worst = 0, slides = 0, paid = 0;
        while (!k.finished && race.time < 400) {
          stepRace(race, { me: { steer: Math.max(-1, Math.min(1, (k.lane - lane) * 4)), gas: 1, brake: 0, use: 0 } }, TICK);
          for (const e of race.events) { if (e.type === 'slide') slides++; if (e.type === 'mini') paid++; }
          if (race.time < 0 || k.cut >= 0) continue;
          worst = Math.max(worst, Math.abs(k.lat));
          if (k.offroad) off++;
        }
        wall[`${def.id} ${cls.id} lane ${lane}`] = worst;
        assert.ok(k.finished, `${def.id} ${cls.id} lane ${lane}: finished`);
        assert.equal(off, 0, `${def.id} ${cls.id} lane ${lane}: ${off} steps off the road (worst ${worst.toFixed(2)} m of ${track.half})`);
        assert.ok(worst < track.half, 'never near the barrier');
        assert.ok(slides > 0 && paid > 0, `${def.id} ${cls.id} lane ${lane}: corner slides really ran (${slides} slides, ${paid} paid)`); // so the proof covers the boosts
      }
    });
  }
}

test('a steady player who never steers also stays on the road at every class', () => {
  for (const def of TRACKS) for (const cls of SPEEDS) {
    const track = buildTrack(def), race = createRace(track, [lone()], { seed: 3, speed: cls.id }), k = race.karts[0];
    let off = 0;
    while (!k.finished && race.time < 400) {
      stepRace(race, { me: { steer: 0, gas: 1 } }, TICK);
      if (race.time > 0 && k.cut < 0 && k.offroad) off++;
    }
    assert.ok(k.finished && off === 0, `${def.id} ${cls.id}: ${off} off-road steps`);
  }
});

test('the safety proof also holds with a gentler slide setting (fewer bends, shorter boosts)', () => {
  const saved = { ...SLIDE };
  try {
    Object.assign(SLIDE, { curv: 0.02, boosts: [0.4, 0.8] });
    for (const def of TRACKS) for (const cls of SPEEDS) {
      const track = buildTrack(def), race = createRace(track, [lone()], { seed: 5, speed: cls.id }), k = race.karts[0];
      let off = 0;
      while (!k.finished && race.time < 400) {
        stepRace(race, { me: { steer: 0, gas: 1 } }, TICK);
        if (race.time > 0 && k.cut < 0 && k.offroad) off++;
      }
      assert.ok(k.finished && off === 0, `${def.id} ${cls.id}: ${off} off-road steps`);
    }
  } finally { Object.assign(SLIDE, saved); }
});
