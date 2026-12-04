// Rides: a tree-to-tree branch with hanging vines over a vine ride's lane, and a fallen log with earth
// ramps for a log ride (track.rides = [{ s, lane, lat, len, kind }]). Each kind is one merged mesh.
// Also the vine a riding kart hangs from. The kart's own lift is in rideMath.js and renderer.js.
import * as THREE from 'three';
import { pointAt } from '../sim/track.js';
import { mergeParts, xf } from './scenery.js';
import { RAMP_LEN, BEAM_Y, rideHeight, ridePosts } from './rideMath.js';

const UP = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion(), _d = new THREE.Vector3(), _m = new THREE.Matrix4(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
const VINE = '#3f9a48', LEAF = ['#4fb04e', '#6cc65a', '#3d8f45'], BARK = ['#7b4b29', '#8a5a33'], BARK_D = '#5e381d', PALE = '#ecd4a0', EARTH = ['#8a5e3a', '#9a6e44'];

// A tapered cylinder from point a to point b (a, b are {x, y, z}): [geometry, colour, matrix] for mergeParts.
function between(a, b, r0, r1, color, seg = 7) {
  _d.set(b.x - a.x, b.y - a.y, b.z - a.z);
  const len = _d.length() || 1e-3;
  _q.setFromUnitVectors(UP, _d.normalize());
  _m.compose(_p.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2), _q, _s.set(1, len, 1));
  return [new THREE.CylinderGeometry(r1, r0, 1, seg), color, _m.clone()];
}
const blob = (x, y, z, r, color, sy = 0.75) => [new THREE.IcosahedronGeometry(1, 0), color, xf(x, y, z, r, r * sy, r)];
const at = (track, s, lat, y = 0) => { const p = pointAt(track, s, lat); return { x: p.x, y, z: p.z, h: p.h }; };

// A trunk with a flared foot and a leafy crown, standing at p.
function tree(parts, p, top, seed) {
  parts.push(between({ x: p.x, y: -0.2, z: p.z }, { x: p.x, y: top, z: p.z }, 0.85, 0.5, BARK[seed & 1], 8));
  parts.push([new THREE.ConeGeometry(1.5, 1.1, 8), BARK_D, xf(p.x, 0.3, p.z, 1, 1, 1)]);
  for (let i = 0; i < 4; i++) {
    const a = seed + i * 1.7;
    parts.push(blob(p.x + Math.cos(a) * 2.2, top - 0.8 + (i % 2) * 1.2, p.z + Math.sin(a) * 2.2, 2.6 - (i % 2) * 0.5, LEAF[i % 3]));
  }
  parts.push(blob(p.x, top + 1.6, p.z, 3.0, LEAF[seed % 3]));
}

function vineRide(track, ride, parts, small) {
  const [t0, t1] = ridePosts(track, ride), top = BEAM_Y - 0.4;
  tree(parts, t0, top + 0.4, 1);
  tree(parts, t1, top + 0.4, 2);
  // The branch: from the first trunk across to the lane, along the lane, and across to the second trunk.
  const pts = [{ x: t0.x, y: top, z: t0.z }];
  for (let d = 1; d <= ride.len - 1 + 1e-6; d += 4) pts.push(at(track, ride.s + d, ride.lat, BEAM_Y));
  pts.push(at(track, ride.s + ride.len - 1, ride.lat, BEAM_Y), { x: t1.x, y: top, z: t1.z });
  for (let i = 1; i < pts.length; i++) parts.push(between(pts[i - 1], pts[i], i === 1 ? 0.5 : 0.3, i === pts.length - 1 ? 0.5 : 0.3, BARK[i & 1], 7));
  for (let i = 1; i < pts.length - 1; i++) parts.push(blob(pts[i].x, pts[i].y + 0.35, pts[i].z, 0.9, LEAF[i % 3], 0.6)); // leaf tufts on the branch
  // Hanging vines to look at; they stop well above any kart.
  const n = small ? 2 : 5;
  for (let i = 0; i < n; i++) {
    const d = ride.len * (i + 0.5) / n, p = at(track, ride.s + d, ride.lat + (i % 2 ? 1.1 : -1.1), BEAM_Y), len = 2 + (i % 3) * 0.5;
    parts.push(between(p, { x: p.x, y: BEAM_Y - len, z: p.z }, 0.06, 0.05, VINE, 4), blob(p.x, BEAM_Y - len, p.z, 0.32, LEAF[i % 3], 1.3));
  }
}

// An earth ramp: a smooth rise from the road to the log's top over RAMP_LEN metres. dir 1 rises along the ride, -1 falls.
function ramp(track, ride, d0, dir, parts) {
  const N = 5, W = 1.25, pos = [], idx = [], base = (i) => i * 4;
  for (let i = 0; i <= N; i++) {
    const t = (i / N) * RAMP_LEN, hh = rideHeight({ kind: 'log', len: 2 * RAMP_LEN + 1 }, dir > 0 ? t : 2 * RAMP_LEN + 1 - t) * 0.92 + 0.02;
    const s = ride.s + (dir > 0 ? d0 + t : d0 - t);
    for (const [lat, y] of [[-W, -0.15], [W, -0.15], [-W * (1 - 0.35 * i / N), hh], [W * (1 - 0.35 * i / N), hh]]) { const p = at(track, s, ride.lat + lat); pos.push(p.x, y, p.z); }
  }
  for (let i = 0; i < N; i++) {
    const a = base(i), b = base(i + 1);
    idx.push(a + 2, b + 2, a + 3, a + 3, b + 2, b + 3); // top
    idx.push(a, a + 2, b, b, a + 2, b + 2, a + 1, b + 1, a + 3, a + 3, b + 1, b + 3); // sides
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  parts.push([g, EARTH[0], null]);
  for (const sd of [-1, 1]) { const p = at(track, ride.s + (dir > 0 ? d0 + 0.5 : d0 - 0.5), ride.lat + sd * (W + 0.1)); parts.push([new THREE.IcosahedronGeometry(1, 0), '#8f8a80', xf(p.x, 0.1, p.z, 0.32, 0.22, 0.32)]); } // a stone at each foot
}

function logRide(track, ride, parts, small) {
  const R = 0.95, y0 = 0.05, a = ride.s + RAMP_LEN, b = ride.s + ride.len - RAMP_LEN, step = 3; // the log starts where the kart has finished rising
  const lane = (s, y) => at(track, s, ride.lat, y);
  for (let s = a, i = 0; s < b - 1e-6; s += step, i++) {
    const e = Math.min(b, s + step + 0.15);
    parts.push(between(lane(s, y0), lane(e, y0), R, R, BARK[i & 1], 10));
    if (i % 3 === 1) parts.push(between(lane(s + 1, y0), lane(s + 1.4, y0), R * 1.04, R * 1.04, BARK_D, 10)); // a darker band of bark
  }
  for (const [s, dir] of [[a, -1], [b, 1]]) { // pale cut ends, a little proud of the log
    const p = lane(s, y0), q = lane(s + dir * 0.12, y0);
    parts.push(between(p, q, R * 0.98, R * 0.98, PALE, 10));
  }
  ramp(track, ride, 0, 1, parts);
  ramp(track, ride, ride.len, -1, parts);
  for (let d = 6, i = 0; d < ride.len - 6; d += small ? 14 : 8, i++) { // knots, a moss patch and a leafy twig on the sides, never on top
    const sd = i % 2 ? -1 : 1, p = at(track, ride.s + d, ride.lat + sd * (R + 0.05), 0.35);
    parts.push([new THREE.ConeGeometry(0.2, 0.5, 5), BARK_D, xf(p.x, 0.35, p.z, 1, 1, 1, 0, 0, -sd * 1.3)]);
    parts.push(blob(p.x, 0.45, p.z, 0.24, LEAF[i % 3], 0.5));
  }
}

export function buildRides(track) {
  const group = new THREE.Group(), vines = [], logs = [];
  group.name = 'rides';
  for (const r of track.rides ?? []) (r.kind === 'log' ? logs : vines).push(r);
  const mk = (list, fn, small) => {
    const parts = [];
    for (const r of list) fn(track, r, parts, small);
    if (!parts.length) return null;
    const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.frustumCulled = false;
    group.add(m);
    return m;
  };
  mk(vines, vineRide, false);
  mk(logs, logRide, false);
  return {
    group,
    setQuality() {},
    dispose() { group.traverse((m) => { m.geometry?.dispose(); m.material?.dispose?.(); }); },
  };
}

// The vine a riding kart hangs from: from the branch, ahead of the kart at the start and behind it at the
// end (a swing), to the kart's hands. One thin cylinder per riding kart, from a small pool.
export function makeVineLines(scene) {
  const geo = new THREE.CylinderGeometry(0.06, 0.06, 1, 5), mat = new THREE.MeshLambertMaterial({ color: VINE, flatShading: true });
  const pool = [], tuft = new THREE.IcosahedronGeometry(0.34, 0);
  const get = (i) => {
    if (!pool[i]) {
      const g = new THREE.Group(), line = new THREE.Mesh(geo, mat), knot = new THREE.Mesh(tuft, mat);
      g.add(line, knot);
      g.userData = { line, knot };
      g.visible = false;
      scene.add(g);
      pool[i] = g;
    }
    return pool[i];
  };
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  return {
    // karts: the view's karts (x, z, ride, rideT). Hides the lines nobody is using.
    update(track, karts) {
      let n = 0;
      for (const k of karts) {
        const r = k.ride >= 0 ? track.rides?.[k.ride] : null;
        if (!r || r.kind !== 'vine') continue;
        const t = Math.min(1, Math.max(0, (k.rideT || 0) / r.len)), p = pointAt(track, r.s + (k.rideT || 0) + 3 * Math.cos(Math.PI * t), r.lat);
        a.set(p.x, BEAM_Y, p.z);
        b.set(k.x, rideHeight(r, k.rideT || 0) + 1.5, k.z);
        const g = get(n++), len = a.distanceTo(b) || 1;
        _q.setFromUnitVectors(UP, _d.copy(b).sub(a).normalize());
        g.position.copy(a).add(b).multiplyScalar(0.5);
        g.quaternion.copy(_q);
        g.userData.line.scale.set(1, len, 1);
        g.userData.knot.position.set(0, -len / 2, 0);
        g.visible = true;
      }
      for (let i = n; i < pool.length; i++) pool[i].visible = false;
    },
    dispose() { for (const g of pool) g && scene.remove(g); geo.dispose(); tuft.dispose(); mat.dispose(); },
  };
}
