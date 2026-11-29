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
  test(`${def.id} gives every tunnel a known style`, () => {
    for (const u of def.tunnels ?? []) assert.ok(['rock', 'falls', 'cave'].includes(u.style), `tunnel style ${u.style}`);
  });
  test(`${def.id} has ramps, a secret path and a theme`, () => {
    assert.ok(def.ramps?.length >= 1);
    assert.ok(def.shortcuts?.length >= 1);
    // The track format: colours and mood are strings; the fog range is in metres.
    const FOG = ['fogNear', 'fogFar'];
    for (const [k, v] of Object.entries(def.theme)) {
      if (FOG.includes(k)) assert.ok(Number.isFinite(v), `${k} is a finite number`);
      else assert.equal(typeof v, 'string', `${k} is a string`);
    }
  });
}
