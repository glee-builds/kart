// Ride look numbers: the lift of a riding kart and the keep-out discs for scenery.
import test from 'node:test';
import assert from 'node:assert/strict';
import { RIDE } from '../src/config.js';
import { buildTrack } from '../src/sim/track.js';
import savanna from '../src/tracks/savanna-loop.js';
import { rideHeight, rideLift, rideKeepOut } from '../src/render/rideMath.js';

const vine = { s: 100, lat: 3, len: 40, kind: 'vine' }, log = { s: 100, lat: -3, len: 40, kind: 'log' };

test('vine swing: low at both ends, highest in the middle', () => {
  assert.ok(Math.abs(rideHeight(vine, 0)) < 1e-9 && Math.abs(rideHeight(vine, 40)) < 1e-9);
  assert.ok(Math.abs(rideHeight(vine, 20) - RIDE.height.vine) < 1e-9);
});
test('log ride: eases up over 2 m, flat on top, eases down over the last 2 m', () => {
  assert.equal(rideHeight(log, 0), 0);
  assert.ok(rideHeight(log, 1) > 0 && rideHeight(log, 1) < RIDE.height.log);
  assert.ok(Math.abs(rideHeight(log, 20) - RIDE.height.log) < 1e-9);
  assert.ok(Math.abs(rideHeight(log, 3) - RIDE.height.log) < 1e-9 && Math.abs(rideHeight(log, 37) - RIDE.height.log) < 1e-9);
  assert.ok(rideHeight(log, 39) < RIDE.height.log && rideHeight(log, 40) < 1e-9);
});
test('rideLift is 0 off a ride and for a ride the track does not have', () => {
  const track = { rides: [vine] };
  assert.equal(rideLift(track, { ride: -1, rideT: 5 }), 0);
  assert.equal(rideLift(track, { ride: 3, rideT: 5 }), 0);
  assert.equal(rideLift({}, { ride: 0, rideT: 5 }), 0);
  assert.ok(rideLift(track, { ride: 0, rideT: 20 }) > 2);
});
test('keep-out discs: none without rides, some with', () => {
  const t = buildTrack(savanna);
  const n = rideKeepOut({ ...t, rides: [] }).length;
  assert.equal(n, 0);
  assert.ok(rideKeepOut({ ...t, rides: [{ ...vine, s: 100 }] }).length >= 2);
});
