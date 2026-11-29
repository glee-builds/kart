import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../src/tracks/index.js';
import { checkTrack } from '../tools/track-check.mjs';

test('there are at least three tracks with unique ids', () => {
  assert.ok(TRACKS.length >= 3);
  assert.equal(new Set(TRACKS.map((t) => t.id)).size, TRACKS.length);
});

for (const def of TRACKS) {
  test(`${def.id} passes the track checks`, () => {
    const { errors } = checkTrack(def);
    assert.deepEqual(errors, []);
  });
  test(`${def.id} has ramps, a secret path and a theme`, () => {
    assert.ok(def.ramps?.length >= 1);
    assert.ok(def.shortcuts?.length >= 1);
    assert.ok(Object.values(def.theme).every((v) => typeof v === 'string'));
  });
}
