// Karts are drawn part-way between the last two game steps.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSmoother, mixAngle } from '../src/net/smooth.js';

test('angles blend the short way round', () => {
  assert.ok(Math.abs(mixAngle(0.1, -0.1, 0.5)) < 1e-9);
  assert.ok(Math.abs(mixAngle(3.1, -3.1, 0.5) - Math.PI) < 0.01);
  assert.equal(mixAngle(1, 2, 0), 1);
  assert.equal(mixAngle(1, 2, 1), 2);
});

test('a stand-in sits between the last two steps and reads the rest from its kart', () => {
  const karts = [{ id: 'a', x: 0, z: 0, h: 0, lap: 1 }];
  const s = createSmoother();
  s.mark(karts);
  karts[0].x = 1; karts[0].z = 2; karts[0].h = 0.5; karts[0].lap = 2;
  const [d] = s.blend(karts, 0.25);
  assert.deepEqual([d.x, d.z, d.h], [0.25, 0.5, 0.125]);
  assert.equal(d.lap, 2);
  assert.equal(d.id, 'a');
  assert.deepEqual([karts[0].x, karts[0].z], [1, 2]); // the real kart is untouched
  assert.equal(s.blend(karts, 1)[0].x, 1);
  assert.equal(s.blend(karts, 1)[0], d); // the same stand-in every frame
});

test('a reset across the track is not slid through', () => {
  const karts = [{ id: 'a', x: 0, z: 0, h: 0 }];
  const s = createSmoother();
  s.mark(karts);
  karts[0].x = 40;
  assert.equal(s.blend(karts, 0.5)[0].x, 40);
});

test('a new race gets new stand-ins', () => {
  const s = createSmoother();
  const one = [{ id: 'a', x: 5, z: 5, h: 0 }], two = [{ id: 'b', x: 9, z: 9, h: 0 }];
  s.mark(one);
  const d = s.blend(two, 0.5)[0];
  assert.equal(d.id, 'b');
  assert.equal(d.x, 9);
});
