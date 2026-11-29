// Turns a track definition (src/tracks/*.js) into numbers the sim and the
// renderer can use: the centre line sampled about every metre.
//
// Coordinates: x and z on the ground, y up, heading h with forward =
// (sin h, cos h). Turning left makes h grow.
// Track coordinates: s = metres along the lap (0..length), lat = metres to
// the left of the centre line (negative = right).

import { PHYS, SHORTCUT } from '../config.js';

const STEP = 1; // target metres between samples
const SHOULDER = 3; // a secret path starts and ends this far outside the road edge

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (3 * p1 - p0 - 3 * p2 + p3) * t3);
}

export function buildTrack(def) {
  const P = def.points, m = P.length;
  const xs = [], zs = [];
  for (let i = 0; i < m; i++) {
    const a = P[(i + m - 1) % m], b = P[i], c = P[(i + 1) % m], d = P[(i + 2) % m];
    const steps = Math.max(2, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / STEP));
    for (let k = 0; k < steps; k++) {
      xs.push(catmull(a[0], b[0], c[0], d[0], k / steps));
      zs.push(catmull(a[1], b[1], c[1], d[1], k / steps));
    }
  }
  const n = xs.length;
  const px = Float64Array.from(xs), pz = Float64Array.from(zs);
  const tx = new Float64Array(n), tz = new Float64Array(n);
  const dist = new Float64Array(n), curv = new Float64Array(n);
  let length = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    dist[i] = length;
    length += Math.hypot(px[j] - px[i], pz[j] - pz[i]);
  }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    const dx = px[b] - px[a], dz = pz[b] - pz[a], l = Math.hypot(dx, dz) || 1;
    tx[i] = dx / l;
    tz[i] = dz / l;
  }
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n;
    const cross = tx[a] * tz[b] - tz[a] * tx[b]; // sin of the turn between neighbours
    const ds = Math.hypot(px[b] - px[a], pz[b] - pz[a]) || 1;
    curv[i] = -Math.asin(Math.max(-1, Math.min(1, cross))) / ds; // + = bends left
  }
  const track = { def, n, length, half: def.width / 2, px, pz, tx, tz, dist, curv };
  // Ramps and secret paths, worked out once for the sim and the renderer.
  // ramps: { s, x, z, h } at the centre of the road.
  // cuts:  a straight path from (ax, az) beside the road at lap distance
  //        `from` to (bx, bz) beside the road at `to`, `length` metres long,
  //        heading `h`; `saved` is how many metres shorter than the road it is
  //        and `speed` is how fast a kart is carried along it.
  track.ramps = (def.ramps || []).map((r) => ({ s: r.at * length, ...pointAt(track, r.at * length) }));
  // crossings: where a herd of animals walks across the road (see sim/crossing.js).
  track.crossings = (def.crossings || []).map((c) => ({ s: c.at * length, animal: c.animal }));
  // tunnels: covered stretches of road, from lap distance s0 to s1 (scenery only).
  // `style` is passed through for the renderer; the sim never reads it.
  track.tunnels = (def.tunnels || []).map((u) => ({ s0: u.from * length, s1: u.to * length, style: u.style }));
  track.cuts = (def.shortcuts || []).map((c) => {
    const from = c.from * length, to = c.to * length, off = c.side * (track.half + SHOULDER);
    const a = pointAt(track, from, off), b = pointAt(track, to, off), len = Math.hypot(b.x - a.x, b.z - a.z);
    const road = lapDelta(track, to, from);
    // Paced so the path gains SHORTCUT.gain seconds on the road, however much shorter it is.
    const speed = Math.max(SHORTCUT.minSpeed, Math.min(SHORTCUT.speed, len / (road / PHYS.maxSpeed - SHORTCUT.gain)));
    return { from, to, side: c.side, ax: a.x, az: a.z, bx: b.x, bz: b.z, length: len, h: Math.atan2(b.x - a.x, b.z - a.z), saved: road - len, speed };
  });
  return track;
}

// Left of the driving direction. With y up and forward = (tx, tz), left is
// (tz, -tx): a kart heading +z has +x on its left.
const leftX = (t, i) => t.tz[i];
const leftZ = (t, i) => -t.tx[i];

// Where is (x, z) on the track? `hint` is the sample index from the last
// call (or -1 to search the whole lap). Searching only near the hint is
// what stops a kart from "jumping" to another part of the circuit.
export function locate(track, x, z, hint = -1) {
  const { n, px, pz } = track;
  let best = -1, bestD = Infinity;
  const from = hint < 0 ? 0 : hint - 12, to = hint < 0 ? n : hint + 25;
  for (let k = from; k < to; k++) {
    const i = ((k % n) + n) % n;
    const d = (x - px[i]) ** 2 + (z - pz[i]) ** 2;
    if (d < bestD) (bestD = d), (best = i);
  }
  const dx = x - px[best], dz = z - pz[best];
  const along = dx * track.tx[best] + dz * track.tz[best];
  const lat = dx * leftX(track, best) + dz * leftZ(track, best);
  let s = track.dist[best] + along;
  s = ((s % track.length) + track.length) % track.length;
  return { i: best, s, lat };
}

// The world position and heading at distance s along the lap, lat metres left.
export function pointAt(track, s, lat = 0) {
  const { n, length, dist, px, pz, tx, tz } = track;
  s = ((s % length) + length) % length;
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (dist[mid] <= s) lo = mid;
    else hi = mid - 1;
  }
  const i = lo, r = s - dist[i];
  return {
    i,
    x: px[i] + tx[i] * r + leftX(track, i) * lat,
    z: pz[i] + tz[i] * r + leftZ(track, i) * lat,
    h: Math.atan2(tx[i], tz[i]),
    curv: track.curv[i],
  };
}

// Starting grid: slot 0 is pole, two karts per row, behind the line.
export function gridSlot(track, k) {
  const row = Math.floor(k / 2), side = k % 2 ? -1 : 1;
  return pointAt(track, -6 - row * 7 - (k % 2) * 3, side * track.half * 0.4);
}

// Shortest signed difference between two lap distances.
export function lapDelta(track, s1, s0) {
  let d = s1 - s0;
  if (d > track.length / 2) d -= track.length;
  if (d < -track.length / 2) d += track.length;
  return d;
}
