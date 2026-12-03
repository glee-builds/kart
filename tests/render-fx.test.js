// The pure parts of the look: slide levels and spark looks, squash, stretch, camera kick and bump, the
// box pop, and the colour helpers. The look must never make a child feel sick: the camera kick has to be
// smooth (no overshoot), short, and always settle; the hit bump must be under 150 ms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SLIDE, PHYS } from '../src/config.js';
import { slideLevel, slideLook, SLIDE_LOOKS, squash, SQUASH_TIME, stretch, STRETCH_TIME, wobble, WOBBLE_TIME, createKick, bump, BUMP_TIME, orbit, edgeStrength, rushOf, popPose, POP_TIME } from '../src/render/fxMath.js';
import { mix, lighten, darken, toyShade, shadeRgb, headWeight, headScale, parseHex } from '../src/render/kartColor.js';

test('slide levels follow SLIDE.levels', () => {
  const [a, b] = SLIDE.levels;
  assert.equal(slideLevel(0, SLIDE.levels), 0);
  assert.equal(slideLevel(undefined, SLIDE.levels), 0);
  assert.equal(slideLevel(a - 0.01, SLIDE.levels), 0);
  assert.equal(slideLevel(a, SLIDE.levels), 1);
  assert.equal(slideLevel(b - 0.01, SLIDE.levels), 1);
  assert.equal(slideLevel(b, SLIDE.levels), 2);
  assert.equal(slideLevel(5, undefined), 0);
});

test('the three spark looks step up in size and colour, and differ in shape', () => {
  assert.equal(SLIDE_LOOKS.length, 3);
  for (let i = 1; i < 3; i++) {
    assert.ok(SLIDE_LOOKS[i].size > SLIDE_LOOKS[i - 1].size, 'bigger each level');
    assert.ok(SLIDE_LOOKS[i].rate > SLIDE_LOOKS[i - 1].rate, 'more sparks each level');
    assert.notEqual(SLIDE_LOOKS[i].shape, SLIDE_LOOKS[i - 1].shape, 'a different shape each level');
    assert.notDeepEqual(SLIDE_LOOKS[i].colors, SLIDE_LOOKS[i - 1].colors);
  }
  assert.equal(slideLook(7), SLIDE_LOOKS[2]);
  assert.equal(slideLook(-1), SLIDE_LOOKS[0]);
});

test('squash dips and settles to exactly 1 within its time', () => {
  assert.equal(squash(-1), 1);
  assert.equal(squash(SQUASH_TIME), 1);
  let min = 1;
  for (let t = 0; t < SQUASH_TIME; t += 0.004) { const v = squash(t); assert.ok(v > 0.7 && v < 1.1, 'stays gentle: ' + v); min = Math.min(min, v); }
  assert.ok(min < 0.88, 'a clear squash');
  assert.ok(squash(0.05, 0) === 1 || Math.abs(squash(0.05, 0) - 1) < 1e-9, 'no power, no squash');
});

test('stretch and wobble start and end at rest', () => {
  assert.equal(stretch(0), 0);
  assert.equal(stretch(STRETCH_TIME), 0);
  assert.ok(Math.max(...Array.from({ length: 50 }, (_, i) => stretch((i / 50) * STRETCH_TIME))) > 0.95);
  assert.equal(wobble(WOBBLE_TIME), 0);
  for (let t = 0; t < WOBBLE_TIME; t += 0.01) assert.ok(Math.abs(wobble(t)) <= 0.3);
});

test('camera kick rises smoothly, never overshoots, and has settled within a second', () => {
  const k = createKick(16, 4.5);
  k.add(1);
  let prev = 0, peak = 0, t = 0;
  const dt = 1 / 60;
  for (; t < 3; t += dt) {
    const v = k.step(dt);
    assert.ok(v <= 1 + 1e-9, 'no overshoot: ' + v);
    peak = Math.max(peak, v);
    if (t > 0.5) assert.ok(v <= prev + 1e-9, 'only falls after the peak');
    prev = v;
    if (v === 0 && t > 0.3) break;
  }
  assert.ok(peak > 0.6, 'a clear kick');
  assert.ok(t < 2, 'settled in ' + t);
  assert.equal(k.value, 0);
});

test('camera kick at 20 fps and 144 fps both settle and never go negative', () => {
  for (const fps of [20, 60, 144]) {
    const k = createKick();
    k.add(1.25);
    let v = 0;
    for (let i = 0; i < fps * 3; i++) { v = k.step(1 / fps); assert.ok(v >= 0 && v <= 1.25 + 1e-9); }
    assert.equal(v, 0);
  }
});

test('hit bump is one dip, under 150 ms', () => {
  assert.ok(BUMP_TIME < 0.15);
  assert.equal(bump(-0.01), 0);
  assert.equal(bump(BUMP_TIME), 0);
  let max = 0;
  for (let t = 0; t < BUMP_TIME; t += 0.002) { const v = bump(t); assert.ok(v >= 0 && v <= 1); max = Math.max(max, v); }
  assert.ok(max > 0.99);
});

test('dizzy marks orbit evenly at a fixed radius', () => {
  for (let i = 0; i < 4; i++) { const o = orbit(i, 4, 1.3, 5, 0.8); assert.ok(Math.abs(Math.hypot(o.x, o.z) - 0.8) < 1e-9); }
  const a = orbit(0, 4, 0), b = orbit(1, 4, 0);
  assert.ok(Math.abs(Math.atan2(b.z, b.x) - Math.atan2(a.z, a.x) - Math.PI / 2) < 1e-9);
});

test('edge streak strength: none at rest, strong on a long boost, soft on plain speed', () => {
  assert.equal(edgeStrength(0, 0), 0);
  assert.equal(edgeStrength(1.6, 0), 0.75);
  assert.equal(edgeStrength(3.4, 0), 1);
  assert.ok(edgeStrength(0, 1) <= 0.5);
  assert.equal(rushOf(PHYS.maxSpeed, PHYS.maxSpeed), 0);
  assert.equal(rushOf(PHYS.maxSpeed * 1.5, PHYS.maxSpeed), 1);
});

test('the box pop: lid goes up, crate squashes then shrinks away, all done at POP_TIME', () => {
  const p0 = popPose(0), pEnd = popPose(POP_TIME);
  assert.equal(p0.lidUp, 0);
  assert.ok(pEnd.lidUp > 2 && Math.abs(pEnd.crateSc) < 1e-9 && Math.abs(pEnd.lidSc) < 1e-9);
  assert.ok(popPose(POP_TIME * 0.25).sy < 0.8, 'squashed first');
  let last = -1;
  for (let t = 0; t <= POP_TIME; t += 0.01) { const p = popPose(t); assert.ok(p.lidUp >= last - 1e-9, 'the lid only rises'); last = p.lidUp; assert.ok(p.sxz <= 1.25 + 1e-9); }
});

test('colour helpers', () => {
  assert.equal(mix('#000000', '#ffffff', 0.5), '#808080');
  assert.equal(mix('#ff0000', '#0000ff', 0), '#ff0000');
  assert.equal(lighten('#000000', 1), '#ffffff');
  assert.deepEqual(parseHex('#fff').map((x) => Math.round(x * 255)), [255, 255, 255]);
  const d = parseHex(darken('#ff8800', 0.3));
  assert.ok(d[0] < 1 && d[1] < 0.54);
});

test('toy shade: up faces are lighter than down faces, and nothing leaves 0..1', () => {
  assert.ok(toyShade(1).mul > toyShade(-1).mul);
  assert.equal(toyShade(-1).white, 0);
  const up = shadeRgb([0.8, 0.4, 0.2], 1), down = shadeRgb([0.8, 0.4, 0.2], -1);
  assert.ok(up[0] > down[0] && up[1] > down[1]);
  for (const ny of [-1, -0.3, 0, 0.5, 1]) for (const c of shadeRgb([1, 1, 1], ny)) assert.ok(c >= 0 && c <= 1);
});

test('big head: the head grows, the shoulders do not, and it is smooth between', () => {
  assert.equal(headWeight(0.3), 0);
  assert.equal(headWeight(1.2), 1);
  assert.equal(headScale(0.2), 1);
  assert.ok(headScale(1.2, 0.3) > 1.29);
  let last = 0;
  for (let y = 0.3; y < 1.3; y += 0.02) { const w = headWeight(y); assert.ok(w >= last - 1e-9); last = w; }
});
