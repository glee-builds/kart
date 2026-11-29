// The road and everything attached to it: kerbs, deck, barrier, start line,
// arch, boost pads and lamp posts. Built once per track from the sampled centre line.
import * as THREE from 'three';
import { PHYS } from '../config.js';
import { pointAt } from '../sim/track.js';
import * as tex from './textures.js';

const STEP = 2; // use every 2nd centre-line sample: plenty for a smooth ribbon
const KERB_W = 1.1;
const DECK_W = 5; // how far the rooftop deck reaches past the barrier

// A flat strip between lateral offsets latA..latB (left positive) at height y.
function ribbon(track, latA, latB, y, uv) {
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
    if (i < m) {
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
function wall(track, lat, y0, y1, colBottom, colTop) {
  const { n, px, pz, tx, tz } = track;
  const m = Math.ceil(n / STEP);
  const pos = new Float32Array((m + 1) * 6), col = new Float32Array((m + 1) * 6), idx = [];
  for (let i = 0; i <= m; i++) {
    const j = Math.min(i * STEP, n) % n;
    const x = px[j] + tz[j] * lat, z = pz[j] - tx[j] * lat;
    pos.set([x, y0, z, x, y1, z], i * 6);
    col.set([colBottom.r, colBottom.g, colBottom.b, colTop.r, colTop.g, colTop.b], i * 6);
    if (i < m) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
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

const basic = (o) => new THREE.MeshBasicMaterial(o);

export function buildTrackMesh(track) {
  const T = track.def.theme, half = track.half, L = track.length;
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
  add(kerb(track, half, half + KERB_W, 0.02, kA, kB), kerbMat);
  add(kerb(track, -half - KERB_W, -half, 0.02, kA, kB), kerbMat);

  // Rooftop deck out to past the barrier, and a dark skirt dropping to the city.
  const deckMat = basic({ map: tex.deckTexture(T) });
  const deckEdge = wallLat + DECK_W;
  const deckUV = (lat, d) => [lat / 6, d / 6];
  add(ribbon(track, half + KERB_W, deckEdge, -0.1, deckUV), deckMat);
  add(ribbon(track, -deckEdge, -half - KERB_W, -0.1, deckUV), deckMat);
  const skirtTop = new THREE.Color(T.ground).multiplyScalar(0.8), skirtBot = new THREE.Color(T.skyTop).multiplyScalar(0.4);
  const skirtMat = basic({ vertexColors: true, side: THREE.DoubleSide });
  add(wall(track, deckEdge, -0.1, -14, skirtTop, skirtBot), skirtMat);
  add(wall(track, -deckEdge, -0.1, -14, skirtTop, skirtBot), skirtMat);

  // Glowing barrier: a gradient wall plus a bright top rail.
  const bar = (lat, c) => {
    const base = c.clone().multiplyScalar(0.12);
    add(wall(track, lat, 0, 1.1, base, c.clone().multiplyScalar(0.7)),
      basic({ vertexColors: true, side: THREE.DoubleSide }));
    add(ribbon(track, lat - 0.22, lat + 0.22, 1.12, () => [0, 0]), basic({ color: c.clone().lerp(new THREE.Color('#fff'), 0.35) }));
  };
  bar(wallLat, glowL);
  bar(-wallLat, glowR);

  // Start/finish line and arch at s = 0.
  const p0 = pointAt(track, 0, 0);
  const line = new THREE.Mesh(new THREE.PlaneGeometry(2 * half, 2).rotateX(-Math.PI / 2), basic({ map: tex.checkerTexture(), ...poly }));
  line.material.map.wrapS = THREE.RepeatWrapping;
  line.material.map.repeat.set(2, 1);
  line.position.set(p0.x, 0.03, p0.z);
  line.rotation.y = p0.h;
  group.add(line);
  const arch = new THREE.Group();
  if (track.def.scenery?.some((s) => s.type === 'arch')) {
    const at = track.def.scenery.find((s) => s.type === 'arch').at ?? 0;
    const pa = pointAt(track, at * L, 0);
    const span = 2 * (half + 2.2);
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
    arch.position.set(pa.x, 0, pa.z);
    arch.rotation.y = pa.h;
    group.add(arch);
  }

  // Boost pads: animated chevrons over a soft base.
  const chev = tex.chevronTexture('#ff9d00');
  chev.repeat.set(1, 1);
  const padMat = basic({ map: chev, color: '#ffe14d', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
  const baseMat = basic({ color: '#ff9d00', transparent: true, opacity: 0.28, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
  for (const b of track.def.boosts ?? []) {
    const p = pointAt(track, b.at * L, b.lane * half * 0.8);
    for (const [mat, w, l, y] of [[baseMat, 5.6, 8, 0.035], [padMat, 4.8, 7, 0.045]]) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l).rotateX(-Math.PI / 2), mat);
      m.position.set(p.x, y, p.z);
      m.rotation.y = p.h;
      m.renderOrder = 2;
      group.add(m);
    }
  }

  // Lamp posts along the outside of the barrier, with a glow pool on the deck.
  const spots = [];
  for (let s = 10; s < L - 5; s += 30) for (const side of [1, -1]) {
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
  group.add(post, head, pool);

  return {
    group,
    update(time) {
      chev.offset.y = (time * 1.4) % 1; // chevrons stream toward +z
      padMat.opacity = 0.8 + 0.2 * Math.sin(time * 6);
    },
    dispose() {
      group.traverse((m) => {
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const mt of [].concat(m.material)) (mt.map?.dispose(), mt.dispose());
      });
    },
  };
}
