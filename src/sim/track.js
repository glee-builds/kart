// Turns a track definition (src/tracks/*.js) into numbers the sim and the
// renderer can use: the centre line sampled about every metre.
//
// Coordinates: x and z on the ground, y up, heading h with forward =
// (sin h, cos h). Turning left makes h grow.
// Track coordinates: s = metres along the lap (0..length), lat = metres to
// the left of the centre line (negative = right).

import { PHYS, SHORTCUT, ASSIST } from '../config.js';

const STEP = 1; // target metres between samples
const BEND_STEPS = 48; // points along the curve at the end of a secret path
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
  //        `from` toward the road at `to`, stopping at (bx, bz), `line` metres
  //        long, heading `h`; then `bend`: a curve that crosses the road edge
  //        at `join` and ends in the exit lane at lap distance `out`. `length` is the whole way,
  //        `saved` how many metres shorter than the road it is and `speed` how
  //        fast a kart is carried along it.
  track.ramps = (def.ramps || []).map((r) => ({ s: r.at * length, ...pointAt(track, r.at * length) }));
  // springs: { s, lane, x, z, h } at the centre of the pad, in its lane.
  track.springs = (def.springs || []).map((q) => {
    const s = q.at * length, p = pointAt(track, s, q.lane * track.half);
    return { s, lane: q.lane, x: p.x, z: p.z, h: p.h };
  });
  // streams: a strip from lap distance s0 to s1 (never across the start line): { s0, s1, len, lane }.
  track.streams = (def.streams || []).map((u) => ({ s0: u.from * length, s1: u.to * length, len: (u.to - u.from) * length, lane: u.lane }));
  // crossings: where a herd of animals walks across the road (see sim/crossing.js).
  track.crossings = (def.crossings || []).map((c) => ({ s: c.at * length, animal: c.animal }));
  // tunnels: covered stretches of road, from lap distance s0 to s1 (scenery only).
  // `style` is passed through for the renderer; the sim never reads it.
  track.tunnels = (def.tunnels || []).map((u) => ({ s0: u.from * length, s1: u.to * length, style: u.style }));
  // rides: a vine or log carries a kart along one lane: { s, lane, lat, len, kind } (s = lap distance of the start).
  track.rides = (def.rides || []).map((r) => ({ s: r.at * length, lane: r.lane, lat: r.lane * track.half, len: r.len, kind: r.kind }));
  track.cuts = (def.shortcuts || []).map((c) => {
    const from = c.from * length, end = c.to * length, off = c.side * (track.half + SHOULDER);
    const a = pointAt(track, from, off), b0 = pointAt(track, end, off), full = Math.hypot(b0.x - a.x, b0.z - a.z);
    const h = Math.atan2(b0.x - a.x, b0.z - a.z), dx = Math.sin(h), dz = Math.cos(h);
    // The straight line stops SHORTCUT.bend metres short of the road, then a curve carries the kart
    // round onto the road, along it, in the lane guided steering keeps to (see exitBend).
    const line = full - Math.min(SHORTCUT.bend, 0.6 * full), bx = a.x + dx * line, bz = a.z + dz * line;
    const out = end + SHORTCUT.merge, bend = exitBend(track, bx, bz, h, out, c.side), arc = bend.at(-1)[3];
    const road = lapDelta(track, out, from);
    // Paced so the path gains SHORTCUT.gain seconds on the road, however much shorter it is. Round the
    // curve the kart speeds back up toward road pace (see followPath), which this allows for.
    const back = 0.9 * PHYS.maxSpeed, goal = road / PHYS.maxSpeed - SHORTCUT.gain;
    const took = (v) => line / v + arc / Math.max(v, (v + back) / 2);
    let lo = SHORTCUT.minSpeed, hi = SHORTCUT.speed;
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (took(mid) > goal) lo = mid; else hi = mid; }
    const speed = hi;
    // `join` is where the curve crosses the road edge: the path's mouth on the road at that end.
    const edge = bend.find((p) => Math.abs(locate(track, p[0], p[1]).lat) < track.half) ?? bend.at(-1);
    const join = locate(track, edge[0], edge[1]).s;
    return { from, to: end, join, out, side: c.side, ax: a.x, az: a.z, bx, bz, line, bend, length: line + arc, h, saved: road - line - arc, speed };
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

// The curve at the end of a secret path: from (x0, z0) heading h0 to the exit lane at lap
// distance `out`, heading along the road. A cubic (Hermite) curve with long handles, so the
// turn is spread along it rather than bunched at the end. Returns [x, z, heading, metres
// from the start] at even steps of the curve parameter.
export function exitBend(track, x0, z0, h0, out, side) {
  const e = pointAt(track, out, side * ASSIST.laneLimit * track.half);
  const d = 1.5 * Math.hypot(e.x - x0, e.z - z0), sx = Math.sin(h0) * d, sz = Math.cos(h0) * d, ex = Math.sin(e.h) * d, ez = Math.cos(e.h) * d;
  const pts = [];
  let run = 0;
  for (let k = 0; k <= BEND_STEPS; k++) {
    const u = k / BEND_STEPS, u2 = u * u, u3 = u2 * u;
    const x = (2 * u3 - 3 * u2 + 1) * x0 + (u3 - 2 * u2 + u) * sx + (3 * u2 - 2 * u3) * e.x + (u3 - u2) * ex;
    const z = (2 * u3 - 3 * u2 + 1) * z0 + (u3 - 2 * u2 + u) * sz + (3 * u2 - 2 * u3) * e.z + (u3 - u2) * ez;
    const gx = (6 * u2 - 6 * u) * x0 + (3 * u2 - 4 * u + 1) * sx + (6 * u - 6 * u2) * e.x + (3 * u2 - 2 * u) * ex;
    const gz = (6 * u2 - 6 * u) * z0 + (3 * u2 - 4 * u + 1) * sz + (6 * u - 6 * u2) * e.z + (3 * u2 - 2 * u) * ez;
    if (k) run += Math.hypot(x - pts[k - 1][0], z - pts[k - 1][1]);
    pts.push([x, z, Math.atan2(gx, gz), run]);
  }
  return pts;
}

// The point `m` metres along a bend from exitBend, with its heading.
export function bendAt(bend, m) {
  let lo = 0, hi = bend.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (bend[mid][3] <= m) lo = mid;
    else hi = mid;
  }
  const p = bend[lo], q = bend[hi], f = Math.max(0, Math.min(1, (m - p[3]) / (q[3] - p[3] || 1)));
  const dh = Math.atan2(Math.sin(q[2] - p[2]), Math.cos(q[2] - p[2]));
  return { x: p[0] + (q[0] - p[0]) * f, z: p[1] + (q[1] - p[1]) * f, h: p[2] + dh * f };
}
