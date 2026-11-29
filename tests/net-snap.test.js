import test from 'node:test';
import assert from 'node:assert/strict';
import { buildTrack } from '../src/sim/track.js';
import skyline from '../src/tracks/savanna-loop.js';
import { createRace, stepRace } from '../src/sim/race.js';
import { encodeSnap, decodeSnap } from '../src/net/protocol.js';

test('a snapshot carries holding and slow to the guest, and moving hazards', () => {
  const track = buildTrack(skyline);
  const p = (id, isBot) => ({ id, name: id, racer: 'penguin', kart: 'leaf', assist: true, autoGas: true, isBot });
  const race = createRace(track, [p('a', false), p('b', true)], { seed: 1 });
  while (race.phase === 'countdown') stepRace(race, {}, 1 / 60);
  race.karts[0].holding = true;
  race.karts[1].slow = 1.25;
  race.hazards.push({ id: 7, type: 'melon', owner: 'a', x: 1.5, z: 2.5, age: 0, s: 10, lat: 0 });
  const snap = decodeSnap(JSON.parse(JSON.stringify(encodeSnap(race, [], {}))), ['a', 'b']);
  assert.equal(snap.karts[0].holding, true);
  assert.equal(snap.karts[1].holding, false);
  assert.equal(snap.karts[1].slow, 1.25);
  assert.deepEqual(snap.hazards, [{ id: 7, type: 'melon', x: 1.5, z: 2.5, owner: 'a' }]);
});
