// The drawn air trick must finish its one turn by landing, and always end level.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trickStep, TRICK_MAX } from '../src/render/spin.js';
import { RAMP } from '../src/config.js';

const TAU = Math.PI * 2;
// Fly a hop of RAMP.air seconds. The trick flag arrives `late` seconds into it. `hz` is how often `air` is refreshed (0 = every frame).
function hop(fps, late, hz = 0, seed = 1) {
  let a = 0, t = 0, x = seed, held = RAMP.air, nextSnap = 0;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  const log = [];
  while (t < RAMP.air) {
    const dt = (0.8 + 0.4 * rnd()) / fps, air = Math.max(0, RAMP.air - t);
    if (!hz || t >= nextSnap) { held = air; nextSnap = t + 1 / hz; }
    a = trickStep(a, t >= late, held, dt);
    log.push(a);
    t += dt;
  }
  const atLanding = a;
  for (let i = 0; i < 90; i++) a = trickStep(a, false, 0, 1 / fps); // landed: the flag clears
  return { atLanding, end: a, log };
}

test('no trick means no roll', () => {
  assert.equal(trickStep(0, false, 0.5, 1 / 60), 0);
  assert.equal(trickStep(0, false, 0, 1 / 60), 0);
});

test('a full roll is done by landing when the trick starts early enough, at any frame rate or snapshot rate', () => {
  for (const fps of [30, 60, 120]) for (const hz of [0, 20]) for (const late of [0, 0.15, 0.3]) for (let seed = 1; seed <= 10; seed++) {
    const { atLanding, end } = hop(fps, late, hz, seed);
    assert.ok(atLanding >= TAU - 0.9, `${fps} fps, ${hz} Hz, late ${late}: only ${atLanding.toFixed(2)} rad at landing`);
    assert.equal(end, 0, 'ends level');
  }
});

test('the roll only goes forward, never past one turn, and never faster than the cap', () => {
  const { log } = hop(60, 0.1);
  let prev = 0;
  for (const a of log) { assert.ok(a >= prev && a <= TAU); assert.ok(a - prev <= (TRICK_MAX + 1) / 30); prev = a; }
});

test('a trick flag that lingers after the roll is done does not start a second roll', () => {
  let a = TAU;
  for (let i = 0; i < 120; i++) a = trickStep(a, true, 0.3, 1 / 60);
  assert.equal(a, TAU);
  assert.equal(trickStep(a, false, 0, 1 / 60), 0);
});
