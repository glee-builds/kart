// Animal crossings. Where every animal is depends only on the track and the
// race clock, so the host, the guests and the renderer all agree without
// sending anything over the network.
import { CROSSING } from '../config.js';
import { pointAt, lapDelta } from './track.js';

const KART_R = 1; // metres: the kart's own size for a bump
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// One crossing's herd at time t: [{ x, z, h, s, lat, r, kind, k, walking }].
// h faces the way the animal walks. Lat uses the road's convention (+ is left).
// Animals wait off the road between crossings (walking false).
export function herdAt(track, c, t) {
  const spec = CROSSING.animals[c.animal] || CROSSING.animals.tortoise;
  const span = 2 * (track.half + CROSSING.margin);
  const cycle = Math.floor(t / CROSSING.period), into = t - cycle * CROSSING.period;
  const dir = cycle % 2 === 0 ? 1 : -1; // +1 walks right edge to left edge
  const out = [];
  for (let k = 0; k < spec.n; k++) {
    const walked = clamp(into * CROSSING.speed - k * spec.gap, 0, span);
    const lat = dir * (walked - span / 2);
    const s = c.s + (k % 2 ? 1.2 : -1.2) * (k ? 1 : 0); // a loose line, not a wall
    const p = pointAt(track, s, lat);
    // Facing across the road: road heading turned a quarter, toward where it walks.
    out.push({ x: p.x, z: p.z, h: p.h + (dir > 0 ? Math.PI / 2 : -Math.PI / 2), s, lat, r: spec.r, kind: c.animal, k, walking: walked > 0 && walked < span });
  }
  return out;
}

// Every animal on the track at time t.
export const animalsAt = (track, t) => (track.crossings || []).flatMap((c) => herdAt(track, c, t));

// A soft bump for karts that touch an animal. Mutates karts; returns
// [{ id, kind }] for the karts that were bumped this step.
export function bumpKarts(race, t) {
  const track = race.track, hits = [];
  if (!track.crossings?.length) return hits;
  const herd = animalsAt(track, t).filter((a) => Math.abs(a.lat) < track.half + 2);
  for (const k of race.karts) {
    if (k.finished || k.air > 0 || k.cut >= 0 || k.ride >= 0 || k.safe > 0 || k.bubble > 0 || k.comet > 0) continue;
    const a = herd.find((a) => Math.hypot(a.x - k.x, a.z - k.z) < a.r + KART_R);
    if (!a) continue;
    k.v *= CROSSING.keep;
    k.safe = CROSSING.safe;
    hits.push({ id: k.id, kind: a.kind });
  }
  return hits;
}

// Guided steering: the lane (-1..1, as kart.lane) to steer for so the kart
// passes the herd, or null when nothing is in the way. Picks the clear lane
// nearest to where the kart is heading.
export function dodgeLane(kart, track, t) {
  if (!track.crossings?.length || kart.cut >= 0 || kart.ride >= 0 || kart.air > 0) return null;
  const v = Math.max(kart.v, 5), half = track.half;
  const near = [];
  for (const c of track.crossings) {
    const ahead = lapDelta(track, c.s, kart.s);
    if (ahead < -3 || ahead > v * CROSSING.sight + 6) continue;
    const at = t + Math.max(0, ahead) / v; // when we get there
    for (const a of herdAt(track, c, at)) if (Math.abs(a.lat) < half + 3) near.push(a);
  }
  if (!near.length) return null;
  // Room left beside the nearest animal if we drive in `lane` (negative: we would touch).
  const room = (lane) => Math.min(...near.map((a) => Math.abs(lane * half - a.lat) - a.r - KART_R));
  if (room(kart.lane) >= CROSSING.clear) return null;
  // The nearest lane with enough room; if none has, the lane with the most room.
  let best = null, most = -Infinity, roomiest = kart.lane;
  for (let i = -8; i <= 8; i++) {
    const lane = i / 10, r = room(lane);
    if (r > most) { most = r; roomiest = lane; }
    if (r >= CROSSING.clear && (best === null || Math.abs(lane - kart.lane) < Math.abs(best - kart.lane))) best = lane;
  }
  return best ?? roomiest;
}
