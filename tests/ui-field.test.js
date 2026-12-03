import test from 'node:test';
import assert from 'node:assert/strict';
import { ordinal } from '../src/ui/menus.js';
import { FIELD, CUP } from '../src/config.js';

test('places read up to the size of the field', () => {
  const words = Array.from({ length: FIELD }, (_, i) => ordinal(i + 1));
  assert.deepEqual(words, ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th']);
});

test('the cup pays every place in the field', () => {
  assert.ok(CUP.points.length >= FIELD);
});
