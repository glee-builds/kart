// The setting sun shows only in the last two minutes of a limited day, and sinks steadily.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sunLevel, SUNDOWN } from '../src/ui/sundown.js';

test('no sun with no limit or with plenty of time left', () => {
  assert.equal(sunLevel(Infinity), null);
  assert.equal(sunLevel(SUNDOWN + 1), null);
  assert.equal(sunLevel(NaN), null);
});

test('the sun appears at two minutes and sinks to nothing as time runs out', () => {
  assert.equal(sunLevel(SUNDOWN), 0);
  assert.equal(sunLevel(SUNDOWN / 2), 0.5);
  assert.equal(sunLevel(0), 1);
  assert.equal(sunLevel(-5), 1);
});
