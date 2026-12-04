// Pure numbers for rides (vines and logs): how high a riding kart sits, and where the posts stand.
import { RIDE, PHYS } from '../config.js';
import { pointAt } from '../sim/track.js';

const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
export const RAMP_LEN = 2; // metres a log ride takes to rise and to come down
export const BEAM_Y = 8.5; // the vine branch is high, so the chase camera stays under it

// Height of a ride's surface above the road at `t` metres along it.
export function rideHeight(ride, t) {
  if (ride.kind === 'log') return RIDE.height.log * ease(t / RAMP_LEN) * ease((ride.len - t) / RAMP_LEN);
  return RIDE.height.vine * Math.sin(Math.PI * Math.min(1, Math.max(0, t / ride.len)));
}
// Lift of kart k above the road: 0 unless it is on a ride this track has.
export function rideLift(track, k) {
  const r = k.ride >= 0 ? track.rides?.[k.ride] : null;
  return r ? rideHeight(r, k.rideT || 0) : 0;
}
// Side of the road a ride's posts stand on: away from the middle.
const sideOf = (ride) => (ride.lat >= 0 ? 1 : -1);
export function ridePostLat(track, ride) { return sideOf(ride) * (track.half + PHYS.wallMargin + 2); }
// Where the two end trees of a vine ride stand, as [{ x, z }].
export function ridePosts(track, ride) {
  return [0, ride.len].map((d) => { const p = pointAt(track, ride.s + d, ridePostLat(track, ride)); return { x: p.x, z: p.z }; });
}
// Discs scenery keeps out of: the posts of every ride and a strip over the ride itself.
export function rideKeepOut(track) {
  const out = [];
  for (const ride of track.rides ?? []) {
    if (ride.kind === 'vine') for (const p of ridePosts(track, ride)) out.push({ x: p.x, z: p.z, r: 9 });
    for (let d = 0; d <= ride.len; d += 8) { const p = pointAt(track, ride.s + d, ride.lat); out.push({ x: p.x, z: p.z, r: 5 }); }
  }
  return out;
}
