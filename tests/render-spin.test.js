// The drawn spin must end soon after the sim's spin does, at any frame rate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spinStep, SPIN_RATE } from '../src/render/spin.js';
import { ITEMS } from '../src/config.js';

const TAU = Math.PI * 2;
// Seconds the kart is drawn spinning for a sim spin of `spin` seconds at `fps` (frame times vary a little).
function drawn(spin, fps, seed = 1) {
  let a = 0, t = 0, left = spin, x = seed;
  const rnd = () => (x = (x * 16807) % 2147483647) / 2147483647;
  do {
    const dt = (0.8 + 0.4 * rnd()) / fps;
    a = spinStep(a, left > 0, dt);
    left -= dt; t += dt;
    assert.ok(t < 60, 'the drawn spin never ended');
  } while (left > 0 || a > 0);
  return t;
}

test('a kart at rest stays at rest', () => {
  assert.equal(spinStep(0, false, 1 / 60), 0);
});

test('the drawn spin ends within one fast turn of the sim spin, at any frame rate', () => {
  const extra = TAU / (SPIN_RATE * 2) + 0.07; // the rest of a turn at double speed, plus a frame
  for (const fps of [30, 60, 120]) for (const spin of [0.3, 0.45, 0.5, 0.6, 1, 2]) for (let seed = 1; seed <= 20; seed++) {
    const t = drawn(spin, fps, seed);
    assert.ok(t <= spin + extra, `spin ${spin}s at ${fps} fps was drawn for ${t.toFixed(2)}s`);
  }
});

test('the angle only rises during a spin, so the kart never snaps back', () => {
  let a = 0;
  for (let i = 0; i < 30; i++) { const b = spinStep(a, true, 1 / 60); assert.ok(b > a); a = b; }
});

test('no item spins a kart for longer than 0.6 seconds', () => {
  for (const id of ['puddle', 'melon']) assert.ok(ITEMS.find((i) => i.id === id).time <= 0.6, id);
  assert.ok(ITEMS.find((i) => i.id === 'comet').hitSpin <= 0.6);
});
