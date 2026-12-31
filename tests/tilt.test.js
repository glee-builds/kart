// Tilt steering is tuned for young drivers who swing the device widely.
import test from 'node:test';
import assert from 'node:assert/strict';
import { TILT, tiltTarget, createTilt } from '../src/input/tilt.js';

const run = (w, fn, seconds, portrait = false, dt = 1 / 60) => { let peak = 0; for (let t = 0; t < seconds; t += dt) peak = Math.max(peak, Math.abs(w.update(fn(t), portrait, dt))); return peak; };

test('small turns do nothing, full lock is still reachable', () => {
  assert.equal(tiltTarget(TILT.dead - 1), 0);
  assert.equal(tiltTarget(-(TILT.dead - 1)), 0);
  assert.equal(tiltTarget(TILT.full), 1);
  assert.equal(tiltTarget(-TILT.full - 20), -1);
  assert.ok(tiltTarget(20) < 0.1, `20 degrees gives ${tiltTarget(20)}`);
  assert.ok(tiltTarget(40) < 0.5, `40 degrees gives ${tiltTarget(40)}`); // loosened 2026-12 after a real-phone "stiff" report (was < 0.4)
});

test('portrait is gentler than landscape for the same turn', () => {
  for (const d of [20, 30, 45]) assert.ok(tiltTarget(d, true) < tiltTarget(d, false));
});

test('a held turn settles fully; a quick wide wobble mostly cancels', () => {
  const held = run(createTilt(), () => 50, 2);
  const w = createTilt();
  run(w, (t) => 50 * Math.sin(2 * Math.PI * 1.2 * t), 1); // settle into the wobble
  const wobble = run(w, (t) => 50 * Math.sin(2 * Math.PI * 1.2 * (t + 1)), 3);
  assert.ok(held > 0.45, `held ${held}`); // 50 degrees: about half lock
  assert.ok(wobble < held * 0.75, `wobble ${wobble} vs held ${held}`);
});

test('the steer cannot jump: limited change per second, and a stall does not skip ahead', () => {
  const w = createTilt();
  w.update(90, false, 1 / 60);
  assert.ok(Math.abs(w.value) <= TILT.rate / 60 + 1e-9);
  w.reset();
  w.update(90, false, 5); // the page was hidden for 5 s
  assert.ok(Math.abs(w.value) <= TILT.rate * 0.1 + 1e-9);
});

test('lying flat eases back to straight', () => {
  const w = createTilt();
  run(w, () => 60, 2);
  run(w, () => null, 2);
  assert.ok(Math.abs(w.value) < 0.01);
});

test('an on-screen arrow steers gently at first and fully after a long hold', async () => {
  const { buttonSteer } = await import('../src/input/controls.js');
  const { BUTTON_STEER } = await import('../src/config.js');
  assert.equal(buttonSteer(0), BUTTON_STEER.start);
  assert.ok(BUTTON_STEER.start <= 0.3, 'a tap is a small nudge');
  assert.ok(buttonSteer(0.5) < 0.5, 'half a second in, still under half steering');
  assert.ok(buttonSteer(0.4) < buttonSteer(0.8), 'it grows while held');
  assert.equal(buttonSteer(BUTTON_STEER.ramp), 1);
  assert.equal(buttonSteer(60), 1);
});
