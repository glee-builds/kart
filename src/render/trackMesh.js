// The road and everything attached to it: kerbs, verge or deck, barrier, start line,
// arch, boost pads and lamp posts. Built once per track from the sampled centre line.
// Day tracks get a grass verge, a wooden fence and a wooden gate; night tracks keep
// the rooftop deck, neon barrier and lamps.
import * as THREE from 'three';
import { PHYS, RAMP } from '../config.js';
import { pointAt, lapDelta } from '../sim/track.js';
import * as tex from './textures.js';
import { look, mergeParts, xf, pathDistance } from './scenery.js';

// Joins geometries that share a material into one, so they cost one draw call.
function join(geos) {
  const names = Object.keys(geos[0].attributes), out = new THREE.BufferGeometry();
  let verts = 0;
  for (const g of geos) verts += g.attributes.position.count;
  for (const n of names) {
    const size = geos[0].attributes[n].itemSize, a = new Float32Array(verts * size);
    let at = 0;
    for (const g of geos) (a.set(g.attributes[n].array, at), (at += g.attributes[n].array.length));
    out.setAttribute(n, new THREE.BufferAttribute(a, size));
  }
  const idx = [];
  let base = 0;
  for (const g of geos) {
    const c = g.attributes.position.count;
    if (g.index) for (const k of g.index.array) idx.push(base + k);
    else for (let i = 0; i < c; i++) idx.push(base + i);
    base += c;
    g.dispose();
  }
  out.setIndex(idx);
  return out;
}
// Adds a vertex colour to a geometry that has none.
function tint(g, c) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

const STEP = 2; // use every 2nd centre-line sample: plenty for a smooth ribbon
const KERB_W = 1.1;
const DECK_W = 5; // how far the rooftop deck reaches past the barrier

// A flat strip between lateral offsets latA..latB (left positive) at height y.
function ribbon(track, latA, latB, y, uv, skip) {
  const { n, px, pz, tx, tz, dist, length } = track;
  const m = Math.ceil(n / STEP);
  const pos = new Float32Array((m + 1) * 6), uvs = new Float32Array((m + 1) * 4);
  const idx = [];
  for (let i = 0; i <= m; i++) {
    const k = Math.min(i * STEP, n), j = k % n;
    const d = k === n ? length : dist[j];
    [latA, latB].forEach((lat, c) => {
      const o = i * 6 + c * 3;
      pos[o] = px[j] + tz[j] * lat;
      pos[o + 1] = y;
      pos[o + 2] = pz[j] - tx[j] * lat;
      const [u, v] = uv(lat, d);
      uvs[i * 4 + c * 2] = u;
      uvs[i * 4 + c * 2 + 1] = v;
    });
    if (i < m && !(skip && (skip(j) || skip(Math.min((i + 1) * STEP, n) % n)))) {
      const a = i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

// A vertical wall at lateral offset lat, from y0 up to y1, with a colour per edge.
function wall(track, lat, y0, y1, colBottom, colTop, skip) {
  const { n, px, pz, tx, tz } = track;
  const m = Math.ceil(n / STEP);
  const pos = new Float32Array((m + 1) * 6), col = new Float32Array((m + 1) * 6), idx = [];
  for (let i = 0; i <= m; i++) {
    const j = Math.min(i * STEP, n) % n;
    const x = px[j] + tz[j] * lat, z = pz[j] - tx[j] * lat;
    pos.set([x, y0, z, x, y1, z], i * 6);
    col.set([colBottom.r, colBottom.g, colBottom.b, colTop.r, colTop.g, colTop.b], i * 6);
    if (i < m && !(skip && (skip(j) || skip(Math.min((i + 1) * STEP, n) % n)))) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  return g;
}

// Alternating red/white blocks along the road edge (vertex colours, not a texture).
function kerb(track, latA, latB, y, c1, c2) {
  const { n, px, pz, tx, tz } = track;
  const m = Math.ceil(n / STEP);
  const pos = [], col = [];
  for (let i = 0; i < m; i++) {
    const j0 = (i * STEP) % n, j1 = ((i + 1) * STEP) % n, c = i % 2 ? c1 : c2;
    const P = (j, lat) => [px[j] + tz[j] * lat, y, pz[j] - tx[j] * lat];
    const a = P(j0, latA), b = P(j0, latB), a1 = P(j1, latA), b1 = P(j1, latB);
    for (const v of [a, a1, b, b, a1, b1]) pos.push(...v), col.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

// Where the barrier is left open for a secret path: within 7 m (along the road) of
// either end of a path on that side, or wherever the path itself crosses the barrier line.
// Returns skip(side)(sampleIndex) for the ribbons and open(side, s, x, z) for posts.
function gaps(track, wallLat) {
  const cuts = track.cuts ?? [];
  const open = (side, s, x, z) => {
    let any = false;
    for (const c of cuts) if (c.side === side) {
      any = true;
      if (Math.abs(lapDelta(track, s, c.from)) < 7 || Math.abs(lapDelta(track, s, c.to)) < 7) return true;
    }
    return any && pathDistance(track, x, z) < 4;
  };
  const skip = (side) => cuts.some((c) => c.side === side)
    ? (j) => open(side, track.dist[j], track.px[j] + track.tz[j] * side * wallLat, track.pz[j] - track.tx[j] * side * wallLat)
    : null;
  return { open, skip };
}

// Friendly wooden fence: two rails and chunky posts on both sides.
function woodFence(track, wallLat, wood, night, add, group) {
  const k = night ? 0.62 : 1, tone = (c) => (night ? c.multiplyScalar(k).lerp(new THREE.Color('#5a64a0'), 0.18) : c);
  const c = new THREE.Color(wood), dark = tone(c.clone().multiplyScalar(0.7)), lite = tone(c.clone().multiplyScalar(1.1)), cap = tone(c.clone().lerp(new THREE.Color('#fff'), 0.25));
  const railMat = basic({ vertexColors: true, side: THREE.DoubleSide });
  const gap = gaps(track, wallLat), rails = [], caps = [];
  for (const lat of [wallLat, -wallLat]) for (const [y0, y1] of [[0.5, 0.82], [0.98, 1.3]]) {
    const skip = gap.skip(Math.sign(lat));
    rails.push(wall(track, lat, y0, y1, dark, lite, skip));
    caps.push(tint(ribbon(track, lat - 0.17, lat + 0.17, y1, () => [0, 0], skip), cap));
  }
  add(join(rails), railMat); // four rails, one draw call
  for (const g of caps) g.deleteAttribute('uv'); // the caps are plain colour
  add(join(caps), basic({ vertexColors: true }));
  const spots = [];
  for (let s = 0; s < track.length - 1; s += 3) for (const side of [1, -1]) {
    const p = pointAt(track, s, side * wallLat);
    if (!gap.open(side, s, p.x, p.z)) spots.push(p);
  }
  const geo = mergeParts([[new THREE.BoxGeometry(0.34, 1.5, 0.34), '#8a5226', xf(0, 0.75, 0)], [new THREE.BoxGeometry(0.42, 0.12, 0.42), '#c58a4c', xf(0, 1.54, 0)]]);
  const posts = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }), Math.max(1, spots.length));
  posts.count = spots.length;
  const o = new THREE.Object3D();
  spots.forEach((p, i) => {
    o.position.set(p.x, 0, p.z);
    o.rotation.y = p.h;
    o.updateMatrix();
    posts.setMatrixAt(i, o.matrix);
  });
  group.add(posts);
}

// The old night gate: dark posts with neon strips and a glowing banner.
function neonArch(half, T) {
  const arch = new THREE.Group(), span = 2 * (half + 2.2);
  const dark = new THREE.MeshLambertMaterial({ color: '#1a2150' });
  const neon = basic({ color: T.glow });
  for (const sx of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9, 1.1), dark);
    post.position.set(sx * (span / 2), 4.5, 0);
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.2, 9, 0.2), neon);
    strip.position.set(sx * (span / 2) - sx * 0.62, 4.5, 0);
    arch.add(post, strip);
  }
  const bn = new THREE.MeshBasicMaterial({ map: tex.bannerTexture('COMET KART', T.glow) });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(span + 1.1, 2.2, 1), [dark, dark, dark, dark, bn, bn]);
  beam.position.y = 9.6;
  const rail = new THREE.Mesh(new THREE.BoxGeometry(span + 1.1, 0.18, 1.1), neon);
  rail.position.y = 8.45;
  arch.add(beam, rail);
  return arch;
}

// Safari gate: rope-lashed log posts, a crossbeam, bunting and a painted sign with the track name.
function woodGate(half, T, name, wood) {
  const arch = new THREE.Group(), span = 2 * (half + 2.2), log = new THREE.Color(wood).multiplyScalar(0.8);
  const parts = [], cyl = (a, b, h, n = 8) => new THREE.CylinderGeometry(a, b, h, n);
  for (const sx of [-1, 1]) {
    const x = sx * span / 2;
    parts.push([cyl(0.55, 0.7, 9.4), log, xf(x, 4.7, 0)], [new THREE.SphereGeometry(0.62, 8, 6), '#c58a4c', xf(x, 9.5, 0)]);
    for (const y of [1.6, 7.2]) parts.push([cyl(0.76, 0.76, 0.3), '#efe0b0', xf(x, y, 0)]);
  }
  parts.push([new THREE.BoxGeometry(span + 2, 0.9, 0.9), log, xf(0, 8.4, 0)]);
  for (const sx of [-1, 1]) parts.push([new THREE.BoxGeometry(0.4, 0.4, 1.1), '#efe0b0', xf(sx * span / 2, 8.4, 0)]);
  arch.add(new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true })));
  const face = new THREE.MeshBasicMaterial({ map: tex.signTexture((name ?? '').toUpperCase(), wood, '#fff2c8') });
  const edge = new THREE.MeshLambertMaterial({ color: '#7a4a22' });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(13, 2.8, 0.4), [edge, edge, edge, edge, face, face]);
  sign.position.y = 10.5;
  arch.add(sign);
  // Bunting under the beam: little double-sided flags.
  const cols = ['#e8553d', '#ffd23f', '#3fa9f5', '#7bc043'], n = Math.floor(span * 1.1);
  const pos = [], col = [];
  for (let i = 0; i < n; i++) {
    const x = -span / 2 + (i + 0.5) * (span / n), c = new THREE.Color(cols[i % 4]), w = 0.55, y = 7.95;
    for (const v of [[x - w, y, 0.1], [x + w, y, 0.1], [x, y - 1.1, 0.1]]) pos.push(...v), col.push(c.r, c.g, c.b);
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  arch.add(new THREE.Mesh(fg, basic({ vertexColors: true, side: THREE.DoubleSide })));
  return arch;
}

const basic = (o) => new THREE.MeshBasicMaterial(o);

// A small seeded random for the arches, so a track always draws the same.
const seeded = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Launch ramps: a wide, low wedge across the whole road, chevrons pointing forward. All
// ramps of a track share two meshes (the striped surface, and the sides and lip).
function rampMeshes(track, T, L) {
  const ramps = track.ramps ?? [];
  if (!ramps.length) return [];
  const half = track.half, hl = RAMP.halfLen, H = 0.9, W = 0.3;
  const base = L.day ? '#124a7c' : '#16307a', glow = new THREE.Color(T.glow), side = new THREE.Color(T.kerbA), lip = glow.clone().lerp(new THREE.Color('#fff'), 0.6);
  const sp = [], su = [], sc = [], bp = [], bc = [];
  const tri = (a, b, c, col) => { for (const v of [a, b, c]) bp.push(...v); for (let i = 0; i < 3; i++) bc.push(col.r, col.g, col.b); };
  const quad = (a, b, c, d, col) => (tri(a, b, c, col), tri(a, c, d, col));
  for (const r of ramps) {
    const fx = Math.sin(r.h), fz = Math.cos(r.h), lx = fz, lz = -fx; // forward and left on the ground
    const P = (u, w, y) => [r.x + lx * u + fx * w, y, r.z + lz * u + fz * w];
    const a = P(-half, -hl, 0.012), b = P(half, -hl, 0.012), c = P(half, hl, H), d = P(-half, hl, H);
    const reps = Math.max(1, Math.round((2 * half) / 7));
    sp.push(...a, ...b, ...c, ...a, ...c, ...d);
    su.push(0, 0, reps, 0, reps, 2, 0, 0, reps, 2, 0, 2);
    for (const k of [0.62, 0.62, 1, 0.62, 1, 1]) sc.push(k, k, k); // darker at the foot, bright at the lip: reads as a slope
    for (const sx of [-1, 1]) { // sides: red wedge with a pale top rim
      const u = sx * half, lo = P(u, -hl, 0), hi = P(u, hl, 0), top = P(u, hl, H);
      tri(lo, hi, top, side);
      tri(P(u + sx * 0.35, -hl, 0), P(u + sx * 0.35, hl, 0), P(u + sx * 0.35, hl, H), side);
      quad(P(u, -hl, 0.02), P(u + sx * 0.35, -hl, 0.02), P(u + sx * 0.35, hl, H + 0.02), P(u, hl, H + 0.02), lip);
      // a small glowing post at the lip corner
      const px = u + sx * 0.18;
      quad(P(px - 0.14, hl - 0.2, H), P(px + 0.14, hl - 0.2, H), P(px + 0.14, hl - 0.2, H + 1.3), P(px - 0.14, hl - 0.2, H + 1.3), glow);
      quad(P(px - 0.14, hl - 0.2, H + 1.3), P(px + 0.14, hl - 0.2, H + 1.3), P(px + 0.14, hl - 0.2, H + 1.7), P(px - 0.14, hl - 0.2, H + 1.7), lip);
    }
    quad(P(-half, hl, 0), P(half, hl, 0), P(half, hl, H), P(-half, hl, H), side); // the drop behind the lip
    quad(P(-half, hl - W, H + 0.015), P(half, hl - W, H + 0.015), P(half, hl, H + 0.015), P(-half, hl, H + 0.015), lip); // bright lip edge
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sg.setAttribute('uv', new THREE.Float32BufferAttribute(su, 2));
  sg.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  const bg = new THREE.BufferGeometry();
  bg.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
  bg.setAttribute('color', new THREE.Float32BufferAttribute(bc, 3));
  const rt = tex.rampTexture(base, T.glow, L.day);
  const surface = new THREE.Mesh(sg, basic({ map: rt, vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const body = new THREE.Mesh(bg, basic({ vertexColors: true, side: THREE.DoubleSide }));
  surface.renderOrder = body.renderOrder = 2;
  return [surface, body];
}

// Secret paths: a dirt ribbon from the kerb to the entry point, straight to the exit point and
// back to the kerb, with a leafy (day) or rocky (night) arch over the mouth at each end.
function pathMeshes(track, T, L) {
  const cuts = track.cuts ?? [];
  if (!cuts.length) return [];
  const half = track.half, ww = 3, rows = [], arches = [];
  for (const [k, c] of cuts.entries()) {
    const e0 = pointAt(track, c.from, c.side * (half + 0.3)), e1 = pointAt(track, c.to, c.side * (half + 0.3));
    // A worn patch runs 4 m out over the road shoulder at each end, fading into the tarmac.
    const w0 = pointAt(track, c.from, c.side * (half - 3.7)), w1 = pointAt(track, c.to, c.side * (half - 3.7));
    const pts = [[w0.x, w0.z], [e0.x, e0.z], [c.ax, c.az], [c.bx, c.bz], [e1.x, e1.z], [w1.x, w1.z]], fade = [0, 1, 1, 1, 1, 0], wide = [0.8, 1, 1, 1, 1, 0.8];
    const dirs = pts.slice(1).map((q, i) => { const dx = q[0] - pts[i][0], dz = q[1] - pts[i][1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; });
    let dist = 0;
    pts.forEach((q, i) => {
      const n0 = dirs[Math.max(0, i - 1)], n1 = dirs[Math.min(dirs.length - 1, i)];
      let mx = -(n0[1] + n1[1]), mz = n0[0] + n1[0]; // left normal of the mean direction
      const ml = Math.hypot(mx, mz) || 1;
      mx /= ml;
      mz /= ml;
      const f = Math.min(2, 1 / Math.max(0.5, mx * -n1[1] + mz * n1[0])) * wide[i];
      if (i) dist += Math.hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]);
      rows.push([q[0] + mx * ww * f, q[1] + mz * ww * f, 0, dist / 8, fade[i]], [q[0] - mx * ww * f, q[1] - mz * ww * f, 1, dist / 8, fade[i]], i === pts.length - 1);
    });
    arches.push({ x: c.ax + Math.sin(c.h) * 6.5, z: c.az + Math.cos(c.h) * 6.5, h: c.h, k: k * 2 }, { x: c.bx - Math.sin(c.h) * 6.5, z: c.bz - Math.cos(c.h) * 6.5, h: c.h, k: k * 2 + 1 });
  }
  // rows holds [left, right, isLastOfCut] triples per point
  const pos = [], uv = [], idx = [], rgba = [];
  let vi = 0, first = true;
  for (let i = 0; i < rows.length; i += 3) {
    const [l, r] = [rows[i], rows[i + 1]];
    pos.push(l[0], 0.02, l[1], r[0], 0.02, r[1]);
    uv.push(l[2], l[3], r[2], r[3]);
    rgba.push(1, 1, 1, l[4], 1, 1, 1, r[4]);
    if (!first) idx.push(vi - 2, vi, vi - 1, vi - 1, vi, vi + 1);
    first = rows[i + 2]; // the next point starts a new cut
    vi += 2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
  g.setIndex(idx);
  // Pale sand, clearly lighter than the road and the grass, so the mouth shows from far down the road.
  const dirt = new THREE.Color(L.day ? '#dcb878' : '#bba78a');
  const ribbonMesh = new THREE.Mesh(g, basic({ map: tex.pathTexture('#' + dirt.getHexString(), L.day), vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, side: THREE.DoubleSide }));
  ribbonMesh.renderOrder = 1;

  // Arches, merged into one mesh. Local +z is the way through; the opening is about 6 m wide and 7 m high.
  const parts = [], glow = [], dome = new THREE.SphereGeometry(1, 8, 5), ico = new THREE.IcosahedronGeometry(1, 0), oct = new THREE.OctahedronGeometry(1, 0), cyl = (a, b, h) => new THREE.CylinderGeometry(a, b, h, 7);
  const greens = ['#3fa84a', '#58bd54', '#2f9440', '#72c85a'], blooms = ['#ff5c93', '#ffd23f', '#ff8a2a', '#ffb0d0'], crystals = ['#7ff3ff', '#ff9cf2', '#ffe27a'], rocks = L.day ? ['#9a8a76', '#8a7a68', '#a89a84', '#7d705f'] : ['#b4a39a', '#a39288', '#c2b3a8', '#94847c'];
  for (const a of arches) {
    const rnd = seeded(41 + a.k * 7), m = new THREE.Matrix4().makeRotationY(a.h).setPosition(a.x, 0, a.z), one = [], gl = [];
    if (L.day) {
      // A living arch: two straight trunks that bend over into a half-ellipse, with leaf clumps
      // along the curve (a tunnel of leaves about 3 m deep), vines and a few flowers.
      const curve = [];
      for (let i = 0; i <= 12; i++) {
        const t = (i / 12) * Math.PI; // 0 right foot .. PI left foot, over the top
        curve.push([Math.cos(t) * 3.9, 3.4 + Math.sin(t) * 4.3]);
      }
      curve.unshift([3.9, 0]);
      curve.push([-3.9, 0]);
      for (let i = 0; i < curve.length - 1; i++) {
        const [x0, y0] = curve[i], [x1, y1] = curve[i + 1], d = Math.hypot(x1 - x0, y1 - y0), th = Math.atan2(-(x1 - x0), y1 - y0);
        const f = 1 - Math.abs(i - 6.5) / 14; // thinner at the crown
        one.push([cyl(0.28 + f * 0.3, 0.3 + f * 0.3, d + 0.15), i % 3 ? '#e2c78f' : '#d4b57a', xf((x0 + x1) / 2, (y0 + y1) / 2, 0, 1, 1, 1, 0, 0, th)]);
      }
      for (let i = 1; i < curve.length - 1; i++) {
        const [x, y] = curve[i], out = Math.atan2(x, y - 3.4); // push the foliage outward from the middle
        for (let k = 0; k < 2; k++) one.push([dome, greens[(rnd() * 4) | 0], xf(x + Math.sin(out) * 0.55 * k, y + Math.cos(out) * 0.4 * k, (rnd() - 0.5) * 1.6, 1.05 + rnd() * 0.45, 1.0 + rnd() * 0.35, 1.7 + rnd() * 0.8)]);
      }
      for (let i = 0; i < 7; i++) one.push([cyl(0.045, 0.045, 1.2 + rnd() * 1.6), '#4f8a3a', xf(-2.8 + i * 0.93, 7.2 - 0.3 * Math.abs(i - 3), (rnd() - 0.5) * 2.4)]);
      // Big bright blossoms all round the arch (it is mostly seen side-on from the road), unlike the surrounding trees.
      for (let i = 0; i < 21; i++) {
        const [x, y] = curve[1 + ((i * 5) % 13)], nl = Math.hypot(x / 3.9, (y - 3.4) / 4.3) || 1, z = [-2.1, 0.2, 2.1][i % 3];
        one.push([oct, blooms[i % 4], xf(x + (x / 3.9 / nl) * 1.5, y + ((y - 3.4) / 4.3 / nl) * 1.5, z + (rnd() - 0.5) * 0.4, 0.6, 0.6, 0.6, rnd(), rnd() * 3, 0)]);
      }
    } else {
      for (const sx of [-1, 1]) {
        for (let i = 0; i < 4; i++) one.push([ico, rocks[(rnd() * 4) | 0], xf(sx * (4.2 + rnd() * 0.25), 1.1 + i * 1.8, (rnd() - 0.5) * 0.5, 2.0 - i * 0.08, 1.3, 2.0 + rnd() * 0.3, 0, rnd() * 3, 0)]);
        for (let i = 0; i < 3; i++) one.push([ico, rocks[(rnd() * 4) | 0], xf(sx * (5 + rnd() * 1.5), 0.4, (rnd() - 0.5) * 3.4, 0.5 + rnd() * 0.6, 0.45, 0.6, rnd(), rnd() * 3, 0)]);
      }
      one.push([new THREE.BoxGeometry(11.2, 1.6, 3.6), rocks[0], xf(0, 8.1, 0)], [ico, rocks[2], xf(-2.4, 9.2, 0, 2.4, 1.0, 1.7)], [ico, rocks[1], xf(2.8, 9.0, 0.2, 2.2, 0.9, 1.6)]);
      for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) gl.push([oct, crystals[(i + (sx > 0)) % 3], i < 3
        ? xf(sx * (6.9 + (i % 2) * 0.9), 1.1 + (i % 2) * 0.3, (i - 1) * 1.6, 0.6, 1.7 + (i % 2) * 0.7, 0.6, 0, i, 0.15 * sx)
        : xf(sx * 4.3, 2.4 + (i - 3) * 3.1, (i % 2 ? 3 : -3), 0.5, 1.4, 0.5, 0, i, 0.1 * sx)]);
      gl.push([oct, crystals[0], xf(0, 10.3, 1.4, 0.6, 1.5, 0.6)], [oct, crystals[1], xf(-3, 10.2, -1.2, 0.5, 1.2, 0.5)], [oct, crystals[2], xf(3, 10.2, 1.2, 0.5, 1.2, 0.5)]);
      for (let i = 0; i < 5; i++) one.push([dome, L.day ? greens[0] : '#3a6a5a', xf(-4 + i * 2, 9.6 + rnd() * 0.2, (rnd() - 0.5), 0.9 + rnd() * 0.5, 0.35, 0.9)]);
    }
    for (const [g0, col, mat] of one) parts.push([g0, col, mat.clone().premultiply(m)]);
    for (const [g0, col, mat] of gl) glow.push([g0, col, mat.clone().premultiply(m)]);
  }
  // Marker posts flanking each mouth beside the kerb, and a wooden arrow sign at the entry.
  // Day posts are chunky orange and white bands; night posts carry a glowing lantern (unlit, so it shows in the dark).
  const pole = (r, h, open = true) => new THREE.CylinderGeometry(r, r, h, 6, 1, open), box = new THREE.BoxGeometry(1, 1, 1), cone = new THREE.ConeGeometry(1, 1, 3);
  const mark = (x, z, yaw, rise = 0) => {
    const m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, rise, z);
    const put = (list, g0, col, mat) => list.push([g0, col, mat.clone().premultiply(m)]);
    if (L.day) {
      [['#ff8a1f', 0], ['#ffffff', 1], ['#ff8a1f', 2]].forEach(([col, i]) => put(parts, pole(0.3, 0.55, false), col, xf(0, 0.28 + i * 0.53, 0)));
      put(parts, new THREE.IcosahedronGeometry(1, 0), '#ffffff', xf(0, 1.65, 0, 0.34));
    } else {
      put(parts, pole(0.26, 1.2, false), '#7a5634', xf(0, 0.6, 0));
      put(glow, box, '#ffc65a', xf(0, 1.5, 0, 0.62, 0.62, 0.62, 0, 0.5, 0));
      put(glow, new THREE.OctahedronGeometry(1, 0), '#fff1c4', xf(0, 2.0, 0, 0.3, 0.38, 0.3));
    }
  };
  for (const c of cuts) {
    for (const [s0, entry] of [[c.from, true], [c.to, false]]) {
      const lat = c.side * (half + 1.8), o = pointAt(track, s0, lat), t = pointAt(track, s0 + 1, lat);
      const fx = t.x - o.x, fz = t.z - o.z, fl = Math.hypot(fx, fz) || 1, ox = c.side * fz / fl, oz = -c.side * fx / fl; // along the road, and out toward the path
      for (const d of [-3.8, 3.8]) mark(o.x + (fx / fl) * d, o.z + (fz / fl) * d, 0);
      if (!entry) continue;
      const yaw = Math.atan2(ox, oz), px = o.x - (fx / fl) * 6.6, pz = o.z - (fz / fl) * 6.6, m = new THREE.Matrix4().makeRotationY(yaw).setPosition(px, 0, pz);
      const put = (g0, col, mat) => parts.push([g0, col, mat.clone().premultiply(m)]);
      // Local +z points out along the path; the board faces the oncoming road.
      put(pole(0.12, 2.2, false), '#6b4a2c', xf(0, 1.1, 0));
      put(box, '#c98a4a', xf(0, 2.15, 0.1, 0.12, 0.55, 1.5));
      put(cone, '#ff8a1f', xf(0, 2.15, 1.15, 0.16, 0.7, 0.5, Math.PI / 2, 0, 0));
    }
  }
  const out = [ribbonMesh, new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: !L.day }))];
  if (glow.length) out.push(new THREE.Mesh(mergeParts(glow), basic({ vertexColors: true })));
  return out;
}

export function buildTrackMesh(track) {
  const T = track.def.theme, half = track.half, L0 = track.length, L = look(T);
  const wallLat = half + PHYS.wallMargin;
  const glowL = new THREE.Color(T.glow), glowR = new THREE.Color(T.kerbA);
  const group = new THREE.Group();
  const add = (geo, mat, order = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.renderOrder = order;
    group.add(m);
    return m;
  };
  const poly = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };

  // Road: u across, v along (one texture repeat = 8 m).
  add(ribbon(track, -half, half, 0, (lat, d) => [(lat + half) / (2 * half), d / 8]),
    basic({ map: tex.roadTexture(T), ...poly }));

  // Kerbs on both edges.
  const kerbMat = basic({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const kA = new THREE.Color(T.kerbA), kB = new THREE.Color(T.kerbB);
  add(join([kerb(track, half, half + KERB_W, 0.02, kA, kB), kerb(track, -half - KERB_W, -half, 0.02, kA, kB)]), kerbMat);

  const edge = wallLat + DECK_W; // how far the verge or deck reaches
  if (L.verge) {
    // Grass between the kerb and the fence, a hair above the far ground.
    const vm = basic({ map: tex.vergeTexture(L.verge), color: L.day ? '#ffffff' : '#dcdcf0', polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const vUV = (lat, d) => [lat / 6, d / 6];
    add(join([ribbon(track, half + KERB_W, edge, -0.03, vUV), ribbon(track, -edge, -half - KERB_W, -0.03, vUV)]), vm);
  } else {
    // Rooftop deck out to past the barrier, and a dark skirt dropping to the city.
    const deckMat = basic({ map: tex.deckTexture(T) });
    const deckUV = (lat, d) => [lat / 6, d / 6];
    add(join([ribbon(track, half + KERB_W, edge, -0.1, deckUV), ribbon(track, -edge, -half - KERB_W, -0.1, deckUV)]), deckMat);
    const skirtTop = new THREE.Color(T.ground).multiplyScalar(0.8), skirtBot = new THREE.Color(T.skyTop).multiplyScalar(0.4);
    const skirtMat = basic({ vertexColors: true, side: THREE.DoubleSide });
    add(join([wall(track, edge, -0.1, -14, skirtTop, skirtBot), wall(track, -edge, -0.1, -14, skirtTop, skirtBot)]), skirtMat);
  }

  if (L.barrier === 'wood') woodFence(track, wallLat, L.wood, !L.day, add, group);
  else {
    // Glowing barrier: a gradient wall plus a bright top rail.
    const gap = gaps(track, wallLat);
    const walls = [], tops = [];
    const bar = (lat, c) => {
      const base = c.clone().multiplyScalar(0.12), skip = gap.skip(Math.sign(lat));
      walls.push(wall(track, lat, 0, 1.1, base, c.clone().multiplyScalar(0.7), skip));
      const g = tint(ribbon(track, lat - 0.22, lat + 0.22, 1.12, () => [0, 0], skip), c.clone().lerp(new THREE.Color('#fff'), 0.35));
      g.deleteAttribute('uv');
      tops.push(g);
    };
    bar(wallLat, glowL);
    bar(-wallLat, glowR);
    add(join(walls), basic({ vertexColors: true, side: THREE.DoubleSide }));
    add(join(tops), basic({ vertexColors: true }));
  }

  // Start/finish line and arch at s = 0.
  const p0 = pointAt(track, 0, 0);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 2).rotateX(-Math.PI / 2), basic({ map: tex.checkerTexture(), ...poly }));
  line.material.map.wrapS = THREE.RepeatWrapping;
  line.material.map.repeat.set(2, 1);
  line.position.set(p0.x, 0.03, p0.z);
  line.rotation.y = p0.h;
  group.add(line);
  const archHint = track.def.scenery?.find((s) => s.type === 'arch');
  if (archHint) {
    const pa = pointAt(track, (archHint.at ?? 0) * L0, 0);
    const arch = L.barrier === 'wood' ? woodGate(half, T, track.def.name, L.wood) : neonArch(half, T);
    arch.position.set(pa.x, 0, pa.z);
    arch.rotation.y = pa.h;
    group.add(arch);
  }

  // Boost pads: animated chevrons over a soft base.
  // By day the pad gets a dark base and outlined chevrons so it stands out on a light road.
  const chev = tex.chevronTexture('#ff9d00', L.day);
  chev.repeat.set(1, 1);
  const padMat = basic({ map: chev, color: L.day ? '#ffd21f' : '#ffe14d', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const baseMat = basic({ color: L.day ? '#3a1c5c' : '#ff9d00', transparent: true, opacity: L.day ? 0.82 : 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  const padGeos = [[], []]; // base discs, then chevrons: every pad of a track shares two meshes
  for (const b of track.def.boosts ?? []) {
    const p = pointAt(track, b.at * L0, b.lane * half * 0.8);
    [[5.6, 8, 0.035], [4.8, 7, 0.045]].forEach(([w, l, y], i) => {
      const g = new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2).rotateY(p.h).translate(p.x, y, p.z);
      padGeos[i].push(g);
    });
  }
  [baseMat, padMat].forEach((mat, i) => {
    if (!padGeos[i].length) return;
    const m = new THREE.Mesh(join(padGeos[i]), mat);
    m.renderOrder = 2;
    group.add(m);
  });

  for (const m of [...rampMeshes(track, T, L), ...pathMeshes(track, T, L)]) group.add(m);

  // Lamp posts along the outside of the barrier, with a glow pool on the deck.
  const spots = [];
  for (let s = 10; !L.day && L.barrier !== 'wood' && s < L0 - 5; s += 30) for (const side of [1, -1]) {
    const p = pointAt(track, s, side * (wallLat + 2));
    spots.push({ x: p.x, z: p.z, c: side > 0 ? glowL : glowR });
  }
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 5, 6).translate(0, 2.5, 0), new THREE.MeshLambertMaterial({ color: '#2a3170' }), spots.length);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 6).translate(0, 5.1, 0), basic({}), spots.length);
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(0, -0.05, 0),
    basic({ map: tex.glowTexture(), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }), spots.length);
  const o = new THREE.Object3D();
  spots.forEach((p, i) => {
    o.position.set(p.x, 0, p.z);
    o.updateMatrix();
    post.setMatrixAt(i, o.matrix);
    head.setMatrixAt(i, o.matrix);
    pool.setMatrixAt(i, o.matrix);
    head.setColorAt(i, p.c.clone().lerp(new THREE.Color('#fff'), 0.4));
    pool.setColorAt(i, p.c);
  });
  if (spots.length) group.add(post, head, pool);

  return {
    group,
    update(time) {
      chev.offset.y = (time * 1.4) % 1; // chevrons stream toward +z
      padMat.opacity = L.day ? 1 : 0.8 + 0.2 * Math.sin(time * 6);
    },
    dispose() {
      group.traverse((m) => {
        if (!m.isMesh) return;
        m.geometry.dispose();
        if (m.isInstancedMesh) m.dispose();
        for (const mt of [].concat(m.material)) (mt.map?.dispose(), mt.dispose());
      });
    },
  };
}
