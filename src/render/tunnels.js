// Tunnels: a covered stretch of road (track.tunnels = [{ s0, s1, style }], lap distances in metres).
// Four looks, chosen by each tunnel's `style` in the track data (see savanna-loop.js): a rocky
// kopje with grass on top ('rock'), a mossy cliff the waterfall pours down in front of ('falls'),
// a sandstone cave with glowing crystals and lanterns ('cave'), and a snowy mound over a blue-white
// ice cave with icicles ('ice'). Everything is swept along the centre line and merged: about five
// draw calls and a few thousand triangles per tunnel. Inside is dark by vertex colour only, no lights.
import * as THREE from 'three';
import { PHYS } from '../config.js';
import { pointAt } from '../sim/track.js';
import { look, mergeParts, xf } from './scenery.js';
import * as tex from './textures.js';

const M = 12; // segments across a profile
const HI = 10.5; // inside height at the middle: the chase camera (up to ~8 m in portrait) never reaches the roof

const STYLES = {
  rock: { // savanna kopje
    inner: '#7a4a2a', rib: '#e08a3a', hill: '#d9873c', top: '#86c22a', boulders: ['#d08a4a', '#e0a060', '#b87440', '#c89258'],
    Wo: 27, Ho: 16, lamp: '#ffd27a', lampGlow: 1, cap: '#6fc22a', ribGap: 14,
  },
  falls: { // jungle cliff and waterfall
    inner: '#2a5a40', rib: '#6ab05a', hill: '#5a8a6a', top: '#2fc040', boulders: ['#6a8a70', '#587a62', '#7a9a78', '#4e6e58'],
    Wo: 29, Ho: 25, lamp: '#ffe08a', lampGlow: 0.8, cap: '#3d9440', ribGap: 14,
  },
  cave: { // moonlit sandstone
    inner: '#4a3478', rib: '#c060e0', hill: '#7a52b8', top: '#a07ae0', boulders: ['#8a60c8', '#6a44a8', '#a078d8', '#5a3a98'],
    Wo: 27, Ho: 16, lamp: '#ffb347', lampGlow: 1.3, cap: '#a07ae0', ribGap: 13,
  },
  ice: { // snowy mound over an ice cave; `dim` keeps the inside pale
    inner: '#5f9fd8', rib: '#d4f4ff', hill: '#d6e8fa', top: '#ffffff', boulders: ['#e8f4ff', '#c4dcf4', '#ffffff', '#a8cbee'],
    Wo: 27, Ho: 16, lamp: '#ffe2a8', lampGlow: 0.8, cap: '#ffffff', ribGap: 13, dim: 0.82,
  },
};
const ICE = ['#bff4ff', '#8fd8ff', '#d8e8ff', '#9ff0e8'];
const CRYSTALS = ['#7de8ff', '#ff8ae8', '#b79bff', '#8affc0'];

const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Inside shape: a rounded box (superellipse), width Wi and height Hi. u runs 0..1 left to right over the top.
function inside(Wi, Hi, i) {
  const th = (Math.PI * i) / M, c = Math.cos(th), s = Math.sin(th);
  return [-Math.sign(c) * Wi * Math.sqrt(Math.abs(c)), Hi * Math.sqrt(s)];
}
// Outside shape: a steep, rounded hill.
function outside(Wo, Ho, i) {
  const th = (Math.PI * i) / M, c = Math.cos(th), s = Math.sin(th);
  return [-Wo * c, Ho * Math.pow(Math.max(0, s), 0.6)];
}

// Sweeps a profile along the road. rings: [{ s, k, tone }], pts(ring, i) -> [lat, y] , col(ring, i, lat, y) -> Color.
function sweep(track, rings, pts, col, closeEnds = null) {
  const pos = [], cols = [], idx = [], P = [];
  rings.forEach((r, ri) => {
    for (let i = 0; i <= M; i++) {
      const [lat, y] = pts(r, i), p = pointAt(track, r.s, lat), c = col(r, i, lat, y, p);
      pos.push(p.x, y, p.z);
      cols.push(c.r, c.g, c.b);
      P.push(p);
    }
    if (ri) for (let i = 0; i < M; i++) {
      const a = (ri - 1) * (M + 1) + i, b = ri * (M + 1) + i;
      idx.push(a, a + 1, b + 1, a, b + 1, b);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  g.setIndex(idx);
  return { g, pos, cols, idx };
}

function curtainTexture() {
  return tex.canvasTexture(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(70,200,255,0.2)';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const x = Math.random() * w, y = Math.random() * h, l = 40 + Math.random() * 110;
      g.strokeStyle = Math.random() < 0.7 ? 'rgba(255,255,255,0.55)' : 'rgba(60,150,220,0.4)';
      g.lineWidth = 2 + Math.random() * 6;
      for (const dy of [-h, 0, h]) { g.beginPath(); g.moveTo(x, y + dy); g.lineTo(x + (Math.random() - 0.5) * 3, y + dy + l); g.stroke(); }
    }
  }, { repeat: true });
}

// Older track data has no `style` on its tunnels: guess it from the track (a waterfall by day is
// 'falls', any other day is 'rock', night is 'cave').
function guessStyle(track, L) {
  if (L.day && (track.def.scenery ?? []).some((h) => h.type === 'waterfall')) return 'falls';
  return L.day ? 'rock' : 'cave';
}

function buildOne(track, u, group, anims, lowHide, id) {
  const T = track.def.theme, L = look(T), rand = rng(31 + id * 17);
  const style = STYLES[u.style] ? u.style : guessStyle(track, L), st = STYLES[style];
  const night = !L.day, wallLat = track.half + PHYS.wallMargin, Wi = wallLat + 3.5, len = u.s1 - u.s0;
  const dim = st.dim ?? (night ? 0.8 : 0.62), C = (h) => new THREE.Color(h);
  const tmp = new THREE.Color();

  // Lamps: warm lanterns high on the walls, alternating sides. Crystals low on the walls (night cave only).
  const lamps = [];
  const nLamp = Math.max(2, Math.round(len / 15));
  for (let i = 0; i < nLamp; i++) {
    const s = u.s0 + ((i + 0.5) / nLamp) * len, side = i % 2 ? 1 : -1, p = pointAt(track, s, side * (Wi - 0.9));
    lamps.push({ x: p.x, y: 5.6, z: p.z, c: C(st.lamp), k: st.lampGlow });
  }
  const crystals = [];
  if (style === 'cave' || style === 'ice') {
    const cols = style === 'ice' ? ICE : CRYSTALS;
    const n = Math.max(4, Math.round(len / 7));
    for (let i = 0; i < n; i++) {
      const s = u.s0 + 3 + ((i + rand() * 0.6) / n) * (len - 6), side = i % 2 ? 1 : -1, p = pointAt(track, s, side * (Wi - 1.4));
      crystals.push({ x: p.x, z: p.z, c: C(cols[i % cols.length]), side });
    }
    for (const c of crystals) lamps.push({ x: c.x, y: 1.4, z: c.z, c: c.c, k: 0.7 });
  }

  // ---- inside: dark rock, a rib every so often, warm light baked into the colours
  const rings = [];
  const ribs = [];
  for (let s = u.s0 + st.ribGap * 0.5; s < u.s1 - 2; s += st.ribGap) ribs.push(s);
  const base = [];
  for (let s = u.s0; s < u.s1; s += 5) base.push(s);
  base.push(u.s1);
  for (const s of base) rings.push({ s, k: 1, rib: 0 });
  for (const r of ribs) rings.push({ s: r - 0.8, k: 1, rib: 0, o: 1 }, { s: r - 0.8, k: 0.94, rib: 1, o: 2 }, { s: r + 0.8, k: 0.94, rib: 1, o: 3 }, { s: r + 0.8, k: 1, rib: 0, o: 4 });
  rings.sort((a, b) => a.s - b.s || (a.o ?? 0) - (b.o ?? 0));
  const inner = C(st.inner), rib = C(st.rib);
  const jit = rng(5 + id);
  const ringJ = rings.map(() => Array.from({ length: M + 1 }, () => jit()));
  const sw = sweep(track, rings,
    (r, i) => { const [x, y] = inside(Wi, HI, i); return [x * r.k, y * r.k - (i > 3 && i < M - 3 && !r.rib ? ringJ[rings.indexOf(r)][i] * 0.5 : 0)]; },
    (r, i, lat, y, p) => {
      const j = ringJ[rings.indexOf(r)][i];
      tmp.copy(r.rib ? rib : inner).multiplyScalar((0.8 + j * 0.35) * (0.78 + 0.22 * (1 - y / HI)) * dim);
      for (const l of lamps) {
        const d2 = (p.x - l.x) ** 2 + (y - l.y) ** 2 + (p.z - l.z) ** 2;
        const f = (l.k * 1.1) / (1 + d2 / 10);
        tmp.r += l.c.r * f; tmp.g += l.c.g * f; tmp.b += l.c.b * f;
      }
      return tmp;
    });
  const innerMesh = new THREE.Mesh(sw.g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  group.add(innerMesh);

  // ---- outside: the hill (or cliff), with a rocky face at each end
  const hillRings = [];
  const hs = [];
  for (let s = u.s0; s < u.s1; s += 6) hs.push(s);
  hs.push(u.s1);
  for (const s of hs) hillRings.push({ s });
  const Hs = (s) => st.Ho * (0.94 + 0.06 * Math.sin((s - u.s0) * 0.16 + id));
  const hillCol = C(st.hill), topCol = C(st.top);
  const hill = sweep(track, hillRings, (r, i) => outside(st.Wo, Hs(r.s), i), (r, i, lat, y) => {
    const f = Math.min(1, Math.max(0, (y / Hs(r.s) - 0.55) / 0.35));
    tmp.copy(hillCol).multiplyScalar(0.82 + rand() * 0.3).lerp(topCol, f * (night ? 0.5 : 1));
    return tmp;
  });
  // The two faces: from the mouth out to the edge of the hill.
  const face = [];
  for (const [s, ring0] of [[u.s0, 0], [u.s1, hillRings.length - 1]]) {
    for (let i = 1; i < M - 1; i++) {
      const [la, ya] = inside(Wi, HI, i), [lb, yb] = outside(st.Wo, Hs(s), i), [la2, ya2] = inside(Wi, HI, i + 1), [lb2, yb2] = outside(st.Wo, Hs(s), i + 1);
      face.push([la, ya, lb, yb, la2, ya2, lb2, yb2, s]);
    }
  }
  {
    const pos = hill.pos, cols = hill.cols, idx = hill.idx;
    const lip = C(st.rib).lerp(C('#ffffff'), 0.1).multiplyScalar(night ? 0.8 : 1);
    for (const f of face) {
      const s = f[8], n = pos.length / 3;
      const pa = pointAt(track, s, f[0]), pb = pointAt(track, s, f[2]), pa2 = pointAt(track, s, f[4]), pb2 = pointAt(track, s, f[6]);
      pos.push(pa.x, f[1], pa.z, pb.x, f[3], pb.z, pb2.x, f[7], pb2.z, pa2.x, f[5], pa2.z);
      for (const c of [lip, hillCol, hillCol, lip]) cols.push(c.r * 0.9, c.g * 0.9, c.b * 0.9);
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    hill.g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    hill.g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    hill.g.setIndex(idx);
    hill.g.computeVertexNormals();
  }
  group.add(new THREE.Mesh(hill.g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide })));

  // ---- boulders, grass tufts and a tree on the hill; lanterns and crystals inside
  const ico = new THREE.IcosahedronGeometry(1, 0), dome = new THREE.SphereGeometry(1, 8, 5), parts = [], at = (s, lat, y) => { const p = pointAt(track, s, lat); return [p.x, y, p.z]; };
  const surf = (s, i) => { const [lat, y] = outside(st.Wo, Hs(s), i); return [lat, y]; };
  const nB = Math.round(len * 0.5);
  for (let n = 0; n < nB; n++) {
    const s = u.s0 + rand() * len, i = 1 + Math.floor(rand() * (M - 1)), [lat, y] = surf(s, i), sc = 2.2 + rand() * 2.6;
    const [x, , z] = at(s, lat, 0);
    parts.push([ico, st.boulders[(rand() * 4) | 0], xf(x, Math.max(0, y) + sc * 0.05, z, sc * 1.2, sc * 0.9, sc, rand(), rand() * 6, rand())]);
    if (i > 3 && i < M - 3 && rand() < 0.6 && (!night || style === 'ice')) parts.push([dome, st.cap, xf(x, y + sc * 0.45, z, sc * 0.9, sc * 0.28, sc * 0.8)]);
  }
  // A painted portal: bold blocks in the kerb colours around each mouth, and a string of lights along it.
  const kc = [C(T.kerbA), C(T.kerbB)], portal = [];
  for (const s of [u.s0, u.s1]) for (let i = 1; i < M; i++) {
    const [lat, y] = inside(Wi, HI, i), q = pointAt(track, s + (s === u.s0 ? -0.5 : 0.5), lat * 1.04);
    portal.push([new THREE.BoxGeometry(1.5, 1.5, 1.2), kc[i % 2], xf(q.x, y * 1.02 + 0.2, q.z, 1, 1, 1, 0, q.h, 0)]);
  }
  for (const s of [u.s0, u.s1]) { // a stone lip around the mouth, and rocks on the face
    for (let i = 1; i < M; i++) {
      const [lat, y] = inside(Wi, HI, i), p = pointAt(track, s + (s === u.s0 ? -0.2 : 0.2), lat), out = s === u.s0 ? -0.9 : 0.9;
      const q = pointAt(track, s + out, lat);
      parts.push([ico, st.boulders[i % 4], xf(q.x, y + 0.3, q.z, 1.7, 1.5, 1.7, i, i * 2, 0)]);
      void p;
    }
    for (let n = 0; n < (style === 'falls' ? 22 : 9); n++) {
      const i = 1 + Math.floor(rand() * (M - 1)), [lat, y] = outside(st.Wo, Hs(s), i), [li, yi] = inside(Wi, HI, i);
      const k = 0.35 + rand() * 0.5, la = li + (lat - li) * k, ya = yi + (y - yi) * k, sc = 1.8 + rand() * 2.2, q = pointAt(track, s + (s === u.s0 ? -0.8 : 0.8), la);
      parts.push([ico, st.boulders[(rand() * 4) | 0], xf(q.x, ya, q.z, sc * 1.1, sc * 0.9, sc, rand() * 3, rand() * 3, rand())]);
    }
  }
  if (style === 'rock') { // an acacia on top: a trunk and a flat green crown
    const s = u.s0 + len * 0.45, [x, y0, z] = at(s, 1.5, Hs(s) - 0.4);
    parts.push([new THREE.CylinderGeometry(0.3, 0.5, 4.2, 6), '#6b4a2c', xf(x, y0 + 2, z, 1, 1, 1, 0, 0, 0.08)], [dome, '#5f8e2e', xf(x + 0.3, y0 + 4.6, z, 4.6, 1.1, 4.2)], [dome, '#76a63a', xf(x - 0.4, y0 + 5.2, z + 0.4, 3, 0.8, 2.8)]);
  }
  if (style === 'ice') { // two snow-capped pines on top of the mound
    for (const [f, lat, k] of [[0.35, -3, 1], [0.62, 4, 0.75]]) {
      const [x, y0, z] = at(u.s0 + len * f, lat, Hs(u.s0 + len * f) - 1);
      parts.push([new THREE.CylinderGeometry(0.3 * k, 0.45 * k, 2 * k, 6), '#6b4a2c', xf(x, y0 + k, z)]);
      for (let t = 0; t < 3; t++) {
        const r = (3 - t * 0.7) * k, y = y0 + (2.6 + t * 1.7) * k;
        parts.push([new THREE.ConeGeometry(r, 2.4 * k, 8), '#2f6e58', xf(x, y, z)], [new THREE.ConeGeometry(r * 0.55, 1.3 * k, 8), '#ffffff', xf(x, y + 0.62 * k, z)]);
      }
    }
  }
  if (style === 'falls') { // hanging vines and fern clumps over the cliff face
    for (let n = 0; n < 8; n++) {
      const i = 2 + Math.floor(rand() * (M - 3)), [lat, y] = outside(st.Wo, Hs(u.s0), i), q = pointAt(track, u.s0 - 1.6, lat * 0.9), l = 4 + rand() * 7;
      parts.push([new THREE.CylinderGeometry(0.07, 0.07, l, 4), '#4a8f3a', xf(q.x, Math.min(y, Hs(u.s0)) - l / 2 - 1.5, q.z)]);
    }
  }
  parts.push(...portal);
  group.add(new THREE.Mesh(mergeParts(parts), new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
  const bulbs = [], bulbCols = ['#ffe27a', '#ff7ad9', '#7ae8ff', '#8aff7a'];
  for (const s of [u.s0, u.s1]) for (let i = 1; i < M; i++) {
    const [lat, y] = inside(Wi, HI, i), q = pointAt(track, s + (s === u.s0 ? -1.3 : 1.3), lat * 0.98);
    bulbs.push([new THREE.SphereGeometry(0.26, 6, 4), bulbCols[i % 4], xf(q.x, y - 0.5, q.z)]);
  }
  group.add(new THREE.Mesh(mergeParts(bulbs), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // Lanterns (and crystals): bright, unlit, merged into one mesh.
  const glow = [];
  for (const l of lamps.slice(0, nLamp)) {
    glow.push([new THREE.SphereGeometry(0.5, 8, 6), l.c.clone().lerp(C('#ffffff'), 0.4), xf(l.x, l.y, l.z)]);
    glow.push([new THREE.BoxGeometry(0.16, 1.1, 0.16), '#3a2a1c', xf(l.x, l.y + 0.9, l.z)]);
  }
  for (const c of crystals) for (let n = 0; n < 3; n++) {
    const a = rand() * 6, h = 1 + rand() * 1.3 + (n === 0 ? 0.8 : 0), ox = Math.sin(a) * 0.5 * n, oz = Math.cos(a) * 0.5 * n;
    glow.push([new THREE.OctahedronGeometry(1, 0), c.c.clone().lerp(C('#ffffff'), 0.25 + rand() * 0.2), xf(c.x + ox - c.side * 0.2, h * 0.7, c.z + oz, 0.38 + 0.1 * rand(), h, 0.38 + 0.1 * rand(), (rand() - 0.5) * 0.4, rand() * 3, (rand() - 0.5) * 0.4)]);
  }
  if (style === 'ice') {
    // Icicles, tips down: high on the walls beyond the fence, and along the top of each mouth.
    const icicle = (s, i, l, r, out = 0) => {
      const [lat, y] = inside(Wi, HI, i), q = pointAt(track, s + out, lat * 0.97);
      glow.push([new THREE.ConeGeometry(r, l, 5), ICE[(rand() * 4) | 0], xf(q.x, y - 0.3 - l / 2, q.z, 1, 1, 1, Math.PI, 0, 0)]);
    };
    const n = Math.max(6, Math.round(len / 3));
    for (let k = 0; k < n; k++) icicle(u.s0 + 2 + ((k + rand()) / n) * (len - 4), k % 2 ? 2 + (k % 3 === 0) : M - 2 - (k % 3 === 0), 0.9 + rand() * 1.2, 0.22 + rand() * 0.14);
    for (const [s, out] of [[u.s0, -0.9], [u.s1, 0.9]]) for (let i = 2; i < M - 1; i++) icicle(s, i, 0.8 + rand() * 0.8, 0.24, out);
  }
  if (glow.length) group.add(new THREE.Mesh(mergeParts(glow), new THREE.MeshBasicMaterial({ vertexColors: true })));

  // ---- the waterfall: a veil pouring over the mouth, the karts drive through it
  if (style === 'falls') {
    const wt = curtainTexture();
    wt.repeat.set(4, 3);
    const H = Hs(u.s0) + 1, W = Wi * 1.9, pa = pointAt(track, u.s0 - 1.5, 0), mat = new THREE.MeshBasicMaterial({ map: wt, transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: 0.6 });
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(W, H), mat);
    veil.position.set(pa.x, H / 2 - 0.1, pa.z);
    veil.rotation.y = pa.h + Math.PI;
    veil.renderOrder = 5;
    group.add(veil);
    // Side streams where the hill is wider than the mouth, and mist at the foot.
    const mist = new THREE.SpriteMaterial({ map: tex.glowTexture(), color: '#ffffff', transparent: true, opacity: 0.45, depthWrite: false });
    for (const [lat, sc] of [[-8, 13], [0, 16], [8, 13]]) {
      const p = pointAt(track, u.s0 - 2.5, lat), m = new THREE.Sprite(mist);
      m.position.set(p.x, 1.6, p.z);
      m.scale.setScalar(sc);
      group.add(m);
      if (lat !== 0) lowHide.push(m);
    }
    anims.push((time) => { wt.offset.y = (time * 0.9) % 1; wt.offset.x = 0; });
  }
}

// buildTunnels(track): { group, update(time), setQuality(level), dispose() }
export function buildTunnels(track) {
  const group = new THREE.Group(), anims = [], lowHide = [];
  group.name = 'tunnels';
  (track.tunnels ?? []).forEach((u, i) => u.s1 > u.s0 && buildOne(track, u, group, anims, lowHide, i));
  return {
    group,
    update(time) { for (const f of anims) f(time); },
    setQuality(level) { for (const m of lowHide) m.visible = level !== 'low'; },
    dispose() {
      group.traverse((m) => {
        m.geometry?.dispose();
        for (const mt of [].concat(m.material ?? [])) (mt.map?.dispose(), mt.dispose());
      });
    },
  };
}
