import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../src/tracks/index.js';
import { checkTrack } from '../tools/track-check.mjs';
import { ASSIST } from '../src/config.js';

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
    for (const u of def.tunnels ?? []) assert.ok(['rock', 'falls', 'cave', 'ice'].includes(u.style), `tunnel style ${u.style}`);
  });
  test(`${def.id} has ramps, a secret path and a theme`, () => {
    assert.ok(def.ramps?.length >= 1);
    assert.ok(def.shortcuts?.length >= 1);
    // The track format: colours and mood are strings; the fog range is in metres and light strengths (sunI, skyI) are numbers.
    const isNumber = (k) => /^(fogNear|fogFar|[a-z]+I)$/.test(k); // the fog range in metres, light strengths such as sunI
    for (const [k, v] of Object.entries(def.theme)) {
      if (isNumber(k)) assert.ok(Number.isFinite(v), `${k} is a finite number`);
      else assert.equal(typeof v, 'string', `${k} is a string`);
    }
  });
}

for (const def of TRACKS) {
  test(`${def.id} has 7 to 11 lines of 3 to 5 fruit in lanes guided steering reaches`, () => {
    assert.ok(def.fruit?.length >= 7 && def.fruit.length <= 11, `${def.fruit?.length} lines`);
    for (const f of def.fruit) {
      assert.ok(f.n >= 3 && f.n <= 5);
      assert.ok(Math.abs(f.lane) <= ASSIST.laneLimit);
    }
    // Neighbouring lines sit on opposite sides, so picking a lane matters.
    const sorted = [...def.fruit].sort((a, b) => a.at - b.at);
    for (let i = 1; i < sorted.length; i++) assert.ok(Math.sign(sorted[i].lane) !== Math.sign(sorted[i - 1].lane), `line ${i} alternates`);
  });
}

test('the track check flags fruit that is badly placed', () => {
  const base = TRACKS[0];
  const bad = (fruit) => checkTrack({ ...base, fruit }).errors.join('\n');
  const ok = base.fruit;
  assert.match(bad(ok.slice(0, 3)), /lines of fruit/);
  assert.match(bad([{ ...ok[0], lane: 0.9 }, ...ok.slice(1)]), /lane 0.9/);
  assert.match(bad([{ ...ok[0], n: 9 }, ...ok.slice(1)]), /9 fruit/);
  // Right on top of the first boost pad.
  assert.match(bad([{ at: base.boosts[0].at, lane: 0.5, n: 3 }, ...ok.slice(1)]), /boost 0/);
  assert.match(bad([{ at: base.ramps[0].at, lane: 0.5, n: 3 }, ...ok.slice(1)]), /ramp 0/);
  assert.match(bad([{ at: base.itemRows[0], lane: 0.5, n: 3 }, ...ok.slice(1)]), /item row 0/);
  assert.match(bad([{ at: base.crossings[0].at, lane: 0.5, n: 3 }, ...ok.slice(1)]), /crossing 0/);
});

for (const def of TRACKS) {
  test(`${def.id} has rides of a known kind in reachable lanes`, () => {
    assert.ok(def.rides?.length >= 1);
    for (const r of def.rides) assert.ok(['vine', 'log'].includes(r.kind) && Math.abs(r.lane) <= ASSIST.laneLimit && r.len >= 30 && r.len <= 50);
  });
}

test('the track check flags rides that are badly placed', () => {
  const base = TRACKS[0];
  const bad = (rides) => checkTrack({ ...base, rides }).errors.join('\n');
  const ok = base.rides[0];
  assert.match(bad([{ ...ok, lane: 0.9 }]), /lane 0.9/);
  assert.match(bad([{ ...ok, len: 80 }]), /80 m long/);
  assert.match(bad([{ ...ok, kind: 'rope' }]), /kind rope/);
  assert.match(bad([{ ...ok, at: base.ramps[0].at + 0.01 }]), /ramp 0/);
  assert.match(bad([{ ...ok, at: 0.3 }]), /bend|shortcut/);
  assert.match(bad([ok, { ...ok, at: ok.at + 0.01 }]), /each other/);
});
