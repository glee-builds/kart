// The drawing surface follows the on-screen size and stays put while the canvas is hidden.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shownSize } from '../src/render/canvasSize.js';

test('a shown canvas is drawn at its on-screen size', () => {
  assert.deepEqual(shownSize({ clientWidth: 370, clientHeight: 74, width: 1110, height: 222 }), [370, 74]);
});

test('a hidden canvas has no size, whatever its drawing surface holds', () => {
  assert.equal(shownSize({ clientWidth: 0, clientHeight: 0, width: 1110, height: 222 }), null);
  assert.equal(shownSize({ clientWidth: 370, clientHeight: 0, width: 1110, height: 222 }), null);
});

test('hiding a canvas on a phone screen does not grow its drawing surface', () => {
  // What the menus do: size the surface at three drawing pixels per on-screen pixel, then hide the canvas.
  const canvas = { clientWidth: 370, clientHeight: 74, width: 300, height: 150 };
  let sized = '';
  const fit = () => {
    const s = shownSize(canvas);
    if (!s || s.join('x') === sized) return;
    sized = s.join('x');
    canvas.width = s[0] * 3; canvas.height = s[1] * 3;
  };
  fit();
  canvas.clientWidth = 0; canvas.clientHeight = 0;
  for (let i = 0; i < 30; i++) fit();
  assert.deepEqual([canvas.width, canvas.height], [1110, 222]);
});
