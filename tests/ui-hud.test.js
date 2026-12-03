import test from 'node:test';
import assert from 'node:assert/strict';
import { slideLevel, slideFill, slideNotch, slideScale, reelDelay, placeMove } from '../src/ui/hud.js';
import { SLIDE } from '../src/config.js';

test('slide level follows the charge and the configured levels', () => {
  const [a, b] = SLIDE.levels;
  assert.equal(slideLevel(0), 0);
  assert.equal(slideLevel(a - 0.01), 0);
  assert.equal(slideLevel(a), 1);
  assert.equal(slideLevel(b - 0.01), 1);
  assert.equal(slideLevel(b), 2);
  assert.equal(slideLevel(b + 5), 2);
});

test('missing slide fields count as nothing', () => {
  assert.equal(slideLevel(undefined), 0);
  assert.equal(slideLevel(NaN), 0);
  assert.equal(slideFill(undefined), 0);
  assert.equal(slideLevel(1, undefined), slideLevel(1));
  assert.equal(slideLevel(1, []), slideLevel(1, [0.6, 1.5]));
});

test('the meter fills from 0 to 1 and its notches sit in order inside it', () => {
  assert.equal(slideFill(-3), 0);
  assert.equal(slideFill(99), 1);
  assert.ok(slideFill(0.5) > 0 && slideFill(0.5) < 1);
  const n1 = slideNotch(undefined, 0), n2 = slideNotch(undefined, 1);
  assert.ok(0 < n1 && n1 < n2 && n2 < 1);
  // reaching a level lands exactly on its notch
  assert.ok(Math.abs(slideFill(SLIDE.levels[0]) - n1) < 1e-9);
  assert.ok(slideScale() > SLIDE.levels[1]);
});

test('the item reel starts fast and slows to a stop', () => {
  assert.ok(reelDelay(0) < reelDelay(0.5));
  assert.ok(reelDelay(0.5) < reelDelay(1));
  assert.ok(reelDelay(0) >= 0.04 && reelDelay(1) <= 0.35);
  assert.equal(reelDelay(-1), reelDelay(0));
  assert.equal(reelDelay(7), reelDelay(1));
});

test('a place change reads as up, down or nothing', () => {
  assert.equal(placeMove(null, 3), '');
  assert.equal(placeMove(3, 3), '');
  assert.equal(placeMove(3, 2), 'up');
  assert.equal(placeMove(2, 5), 'down');
});
