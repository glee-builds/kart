// More scenery per track, so no stretch looks empty: full horizon silhouettes (mountain ranges, tree
// lines, spires), water holes, flowers and a few extra landmarks. All instanced or merged.
import * as THREE from 'three';
import * as tex from './textures.js';
import { mergeParts, xf } from './scenery.js';

const lam = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const flat = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const dome = (w = 8, h = 5) => new THREE.SphereGeometry(1, w, h);
const cyl = (a, b, h, n = 6, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open);

// A full ring of silhouettes around the camera. Not fogged, so they stay readable; colours are
// pre-mixed toward the haze colour per layer, far layers hazier. `shape` makes one silhouette part.
function ring(rand, layers, hazeCol, shape) {
  const parts = [], haze = new THREE.Color(hazeCol);
  for (const { n, r0, r1, mix, tint, tintHi } of layers) {
    const lo = new THREE.Color(tint).lerp(haze, mix), hi = new THREE.Color(tintHi ?? tint).lerp(haze, mix * 0.7);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.15, r = r0 + rand() * (r1 - r0);
      for (const part of shape(a, r, rand, lo, hi)) parts.push(part);
    }
  }
  const m = new THREE.Mesh(mergeParts(parts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  m.frustumCulled = false;
  return m;
}

const cone = new THREE.ConeGeometry(1, 1, 7);
const round = new THREE.SphereGeometry(1, 10, 5);
const hump = (a, r, rand, lo, hi, w0, h0, h1) => {
  const w = w0 * (1.1 + rand() * 1.2), h = h0 + rand() * (h1 - h0), x = Math.sin(a) * r, z = Math.cos(a) * r;
  return [[round, lo, xf(x, -6, z, w, h, w * 0.7, 0, rand() * 3, 0)], [round, hi, xf(x + w * 0.1, h * 0.28 - 6, z, w * 0.5, h * 0.8, w * 0.4, 0, rand() * 3, 0)]];
};
const peak = (a, r, rand, lo, hi, w0, h0, h1) => {
  const w = w0 * (0.7 + rand() * 0.9), h = h0 + rand() * (h1 - h0);
  return [[cone, lo, xf(Math.sin(a) * r, h / 2 - 6, Math.cos(a) * r, w, h, w * 0.7, 0, rand() * 3, 0)], [cone, hi, xf(Math.sin(a) * r, h * 0.62 - 6 + h * 0.1, Math.cos(a) * r, w * 0.5, h * 0.55, w * 0.36, 0, rand() * 3, 0)]];
};

// Ground type: 'savanna' | 'jungle' | 'dunes' | 'coast' | 'snow' | 'canyon'
export function horizon(kind, T, L, rand) {
  const haze = T.skyBottom;
  if (kind === 'coast') {
    // low green islands out at sea, and a few white sails nearer in
    const isles = ring(rand, [
      { n: 9, r0: 870, r1: 940, mix: 0.5, tint: '#3a7aa0', tintHi: '#6ab0b8' },
      { n: 7, r0: 730, r1: 800, mix: 0.25, tint: '#3a8a5a', tintHi: '#78c070' },
    ], haze, (a, r, rand2, lo, hi) => hump(a, r, rand2, lo, hi, 55, 25, 70));
    const sails = ring(rand, [{ n: 11, r0: 560, r1: 680, mix: 0.1, tint: '#ffffff', tintHi: '#ff8a70' }], haze, (a, r, rand2, lo, hi) => {
      const s = 0.8 + rand2() * 0.6, x = Math.sin(a) * r, z = Math.cos(a) * r;
      return [[cyl(1, 0.6, 1, 6), '#8a4a32', xf(x, 2 * s, z, 9 * s, 4 * s, 4 * s)], [cone, rand2() < 0.5 ? lo : hi, xf(x, 15 * s, z, 7 * s, 22 * s, 1.5 * s, 0, a, 0)]];
    });
    const out = new THREE.Group();
    out.add(isles, sails);
    return out;
  }
  if (kind === 'snow') {
    // blue ranges with white summits, then a line of dark pines
    const g = ring(rand, [
      { n: 18, r0: 890, r1: 950, mix: 0.5, tint: '#6a80c0', tintHi: '#ffffff' },
      { n: 20, r0: 800, r1: 860, mix: 0.28, tint: '#7a98cc', tintHi: '#ffffff' },
    ], haze, (a, r, rand2, lo, hi) => peak(a, r, rand2, lo, hi, 130, 90, 190));
    const pines = ring(rand, [{ n: 90, r0: 690, r1: 780, mix: 0.2, tint: '#2a5a5a', tintHi: '#ffffff' }], haze, (a, r, rand2, lo, hi) => {
      const s = 0.7 + rand2() * 0.9, x = Math.sin(a) * r, z = Math.cos(a) * r;
      return [[cone, lo, xf(x, 15 * s, z, 9 * s, 34 * s, 9 * s)], [cone, hi, xf(x, 27 * s, z, 3.4 * s, 11 * s, 3.4 * s)]];
    });
    const out = new THREE.Group();
    out.add(g, pines);
    return out;
  }
  if (kind === 'canyon') {
    // two rings of banded mesas and needles
    const g = ring(rand, [
      { n: 20, r0: 880, r1: 950, mix: 0.48, tint: '#8a3a6a', tintHi: '#c06a70' },
      { n: 24, r0: 740, r1: 830, mix: 0.22, tint: '#b04a2a', tintHi: '#f09a5a' },
    ], haze, (a, r, rand2, lo, hi) => {
      const x = Math.sin(a) * r, z = Math.cos(a) * r, needle = rand2() < 0.25, w = needle ? 12 + rand2() * 14 : 45 + rand2() * 70, h = needle ? 70 + rand2() * 80 : 45 + rand2() * 90;
      return [[cyl(0.8, 1, 1, 8), lo, xf(x, h / 2 - 6, z, w, h, w * 0.8)], [cyl(0.83, 0.85, 1, 8), hi, xf(x, h * 0.62 - 6, z, w, h * 0.13, w * 0.8)], [cyl(0.86, 0.79, 1, 8), hi, xf(x, h - 6, z, w, h * 0.1, w * 0.8)]];
    });
    const out = new THREE.Group();
    out.add(g);
    return out;
  }
  if (kind === 'savanna') {
    // blue-violet ranges, then a low line of flat-topped acacia silhouettes in warm green
    const g = ring(rand, [
      { n: 16, r0: 880, r1: 940, mix: 0.5, tint: '#7a6fc0', tintHi: '#a99be0' },
      { n: 22, r0: 800, r1: 860, mix: 0.3, tint: '#7a8a5a', tintHi: '#a8b070' },
    ], haze, (a, r, rand2, lo, hi) => hump(a, r, rand2, lo, hi, 150, 60, 120));
    const trees = ring(rand, [{ n: 70, r0: 700, r1: 780, mix: 0.18, tint: '#4a7a2a', tintHi: '#6a9a38' }], haze, (a, r, rand2, lo) => {
      const s = 0.8 + rand2() * 0.9, x = Math.sin(a) * r, z = Math.cos(a) * r;
      return [[cyl(1, 1.6, 16 * s, 5), '#5a3a22', xf(x, 8 * s, z)], [dome(6, 3), lo, xf(x, 18 * s, z, 15 * s, 3.2 * s, 15 * s)]];
    });
    const out = new THREE.Group();
    out.add(g, trees);
    return out;
  }
  if (kind === 'jungle') {
    const g = ring(rand, [
      { n: 18, r0: 900, r1: 960, mix: 0.55, tint: '#2a7a8a', tintHi: '#5ab0b0' },
      { n: 26, r0: 780, r1: 850, mix: 0.32, tint: '#1f7a46', tintHi: '#48b060' },
    ], haze, (a, r, rand2, lo, hi) => hump(a, r, rand2, lo, hi, 120, 70, 140));
    const canopy = ring(rand, [{ n: 80, r0: 620, r1: 760, mix: 0.15, tint: '#1a6a30', tintHi: '#3a9a44' }], haze, (a, r, rand2, lo, hi) => {
      const s = 0.7 + rand2() * 0.9, x = Math.sin(a) * r, z = Math.cos(a) * r;
      return [[cyl(1.4, 2, 30 * s, 5), '#4a3a28', xf(x, 15 * s, z)], [dome(7, 4), rand2() < 0.5 ? lo : hi, xf(x, 34 * s, z, 20 * s, 15 * s, 20 * s)]];
    });
    const out = new THREE.Group();
    out.add(g, canopy);
    return out;
  }
  // dunes (night): dark violet mesa and spire silhouettes with a few warm campfire glows, plus rings of dune hills elsewhere
  const g = ring(rand, [
    { n: 18, r0: 900, r1: 960, mix: 0.5, tint: '#4a2a8a', tintHi: '#7a4ab0' },
    { n: 24, r0: 780, r1: 850, mix: 0.3, tint: '#3a2a6a', tintHi: '#6a4a98' },
  ], haze, (a, r, rand2, lo, hi) => {
    const x = Math.sin(a) * r, z = Math.cos(a) * r, w = 40 + rand2() * 70, h = 50 + rand2() * 110;
    return rand2() < 0.5 ? peak(a, r, rand2, lo, hi, 90, 60, 150)
      : [[cyl(0.7, 1, 1, 7), lo, xf(x, h / 2 - 6, z, w, h, w * 0.8)], [cyl(1.05, 0.8, 1, 7), hi, xf(x, h - 6, z, w, 14, w * 0.8)]];
  });
  const out = new THREE.Group();
  out.add(g);
  const pos = [], col = [];
  for (let i = 0; i < 40; i++) { // far lights: tiny warm dots low on the horizon, and a few big colourful sky lanterns
    const a = rand() * Math.PI * 2, r = 700 + rand() * 150, hi2 = rand() < 0.3;
    pos.push(Math.sin(a) * r, hi2 ? 90 + rand() * 120 : 6 + rand() * 18, Math.cos(a) * r);
    const c = new THREE.Color(['#ffb347', '#ff7ad9', '#7ad9ff', '#ffe27a'][(rand() * 4) | 0]);
    col.push(c.r, c.g, c.b);
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  lg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const lights = new THREE.Points(lg, new THREE.PointsMaterial({ map: tex.glowTexture(), size: 16, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  lights.frustumCulled = false;
  out.add(lights);
  return out;
}

// Extra ground scenery for a type. `S` is the scatter helper from scenery.js.
export function extras(kind, S, T, L, rand) {
  const { place, inst } = S;
  const waterTex = tex.poolTexture();
  waterTex.repeat.set(2, 2);
  const water = (tintDay) => new THREE.MeshBasicMaterial({ map: waterTex, color: tintDay, transparent: true, opacity: 0.96, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const pond = (list, rim, reed, color) => {
    const disc = new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2).translate(0, 0.02, 0);
    list.forEach((p) => (p.y = -0.08, (p.lean = 0)));
    inst(disc, list, water(color), 'mid');
    const parts = [];
    for (let i = 0; i < 14; i++) { // a ring of rocks and reeds around the water
      const a = (i / 14) * 6.283, r = 1.05 + (i % 3) * 0.04;
      parts.push([new THREE.IcosahedronGeometry(1, 0), rim[i % rim.length], xf(Math.sin(a) * r, 0.1, Math.cos(a) * r, 0.18 + (i % 4) * 0.05, 0.14, 0.2, 0, i, 0)]);
      if (i % 2) parts.push([cone, reed, xf(Math.sin(a) * (r + 0.1), 0.35, Math.cos(a) * (r + 0.1), 0.05, 0.7, 0.05)]);
    }
    inst(mergeParts(parts), list, flat(), 'mid');
  };
  const flowers = (cols, n, o) => {
    cols.forEach((c, k) => {
      const f = mergeParts([[cyl(0.025, 0.025, 0.5, 3, true), '#3a8a2a', xf(0, 0.25, 0)], [new THREE.OctahedronGeometry(1, 0), c, xf(0, 0.56, 0, 0.17, 0.12, 0.17)]]);
      inst(f, place(Math.round(n / cols.length), o), lam(), 'small');
    });
  };

  if (kind === 'coast') {
    // rock pools, and bright beach flowers near the fence
    pond(place(9, { s0: 4, s1: 9, r: 1.2, min: 28, max: 90, big: true, near: 0.8, fixed: true }), ['#b09c88', '#c4b29c'], '#4a9a5a', '#d8ffff');
    flowers(['#ff5ad2', '#ffe033', '#ffffff'], 200, { s0: 0.8, s1: 1.4, r: 0.3, min: 14.8, max: 34, pow: 1.4 });
  } else if (kind === 'snow') {
    waterTex.dispose(); // no open water here
    const ice = (color) => new THREE.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    // frozen ponds
    const frozen = place(9, { s0: 6, s1: 13, r: 1.2, min: 32, max: 120, big: true, near: 0.7, fixed: true });
    frozen.forEach((p) => (p.y = -0.07, (p.lean = 0)));
    inst(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2), frozen, ice(L.day ? '#a8dcff' : '#5a78b8'), 'mid');
    // igloos: a dome of snow with a low doorway
    const igloo = mergeParts([
      [new THREE.SphereGeometry(3, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#f2f8ff', null],
      [new THREE.TorusGeometry(2.62, 0.09, 5, 24).rotateX(Math.PI / 2), '#b8d4f0', xf(0, 1.45, 0)],
      [new THREE.TorusGeometry(1.8, 0.09, 5, 20).rotateX(Math.PI / 2), '#b8d4f0', xf(0, 2.4, 0)],
      [cyl(1.3, 1.3, 1.8, 10), '#e4f0fc', xf(0, 0.1, 3.1, 1, 1, 1, Math.PI / 2, 0, 0)],
      [new THREE.CircleGeometry(0.85, 10), '#2a3a62', xf(0, 0.55, 4.02)],
    ]);
    inst(igloo, place(12, { s0: 0.8, s1: 1.4, r: 3.6, min: 24, max: 90, big: true, near: 0.8 }), flat(), 'big');
    // clusters of ice crystals
    const cr = [];
    for (let i = 0; i < 5; i++) cr.push([new THREE.OctahedronGeometry(1, 0), ['#bff4ff', '#8fd8ff', '#d8e8ff'][i % 3], xf(Math.sin(i * 1.9) * 0.6, 0.8 + (i % 3) * 0.4, Math.cos(i * 1.9) * 0.6, 0.24, 0.8 + (i % 3) * 0.4, 0.24, 0, i, 0.15 * (i - 2))]);
    inst(mergeParts(cr), place(46, { s0: 0.8, s1: 1.6, r: 0.9, min: 15.5, max: 80 }), lam(), 'mid');
  } else if (kind === 'canyon') {
    pond(place(5, { s0: 5, s1: 10, r: 1.2, min: 36, max: 120, big: true, near: 0.7, fixed: true }), ['#c4603a', '#d4764a'], '#7a9a3a', '#ffffff');
    flowers(['#ff8a1f', '#ffe033', '#c05aff'], 180, { s0: 0.8, s1: 1.4, r: 0.3, min: 14.8, max: 36, pow: 1.4 });
    // natural rock arches, a landmark here and there
    const arch = [];
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      arch.push([new THREE.IcosahedronGeometry(1, 0), i % 2 ? '#c4603a' : '#e08a56', xf(Math.cos(a) * 6, 0.8 + Math.sin(a) * 7, 0, 1.9 - Math.sin(a) * 0.5, 2 - Math.sin(a) * 0.6, 1.8, i, i * 2, 0)]);
    }
    inst(mergeParts(arch), place(9, { s0: 0.9, s1: 1.7, r: 8, min: 34, max: 130, big: true, near: 0.7 }), flat(), 'big');
  } else if (kind === 'savanna') {
    pond(place(9, { s0: 6, s1: 14, r: 1.2, min: 34, max: 130, big: true, near: 0.7, fixed: true }), ['#a89c88', '#c2b49a'], '#6a8a2a', '#ffffff');
    flowers(['#ff4f9a', '#ffe033', '#ffffff', '#ff8a1f'], 340, { s0: 0.8, s1: 1.4, r: 0.3, min: 14.8, max: 40, pow: 1.4 });
    // a second, smaller kind of acacia, so the silhouette is not all one tree
    const thorn = mergeParts([[cyl(0.14, 0.26, 3.4), '#6e4a2c', xf(0, 1.7, 0)], [dome(9, 5), '#58a032', xf(0, 3.8, 0, 2.6, 1.0, 2.6)], [dome(8, 4), '#78c040', xf(0.3, 4.3, 0, 1.6, 0.55, 1.6)]]);
    inst(thorn, place(70, { s0: 0.7, s1: 1.3, r: 2.6, min: 16, max: 70, big: true, near: 0.7 }), lam(), 'mid');
    // kopje: a pile of golden boulders, to break up the horizon line
    const pile = [];
    for (let i = 0; i < 9; i++) pile.push([new THREE.IcosahedronGeometry(1, 0), ['#b89a70', '#c8aa80', '#a08860'][i % 3], xf(Math.sin(i * 2.4) * (3 - i * 0.2), 0.6 + (i % 4) * 1.4, Math.cos(i * 2.4) * (3 - i * 0.2), 1.9 - i * 0.1, 1.3, 1.7 - i * 0.08, 0, i, 0)]);
    inst(mergeParts(pile), place(12, { s0: 1.4, s1: 3.2, r: 3, min: 40, max: 170, big: true, near: 0.5 }), flat());
  } else if (kind === 'jungle') {
    pond(place(10, { s0: 6, s1: 12, r: 1.2, min: 30, max: 110, big: true, near: 0.7, fixed: true }), ['#7d786a', '#58704a'], '#2a7a2a', '#d8fff0');
    flowers(['#ff3b8a', '#ff8a1f', '#ffe033', '#c05aff'], 340, { s0: 0.9, s1: 1.6, r: 0.3, min: 14.8, max: 36, pow: 1.4 });
    // bamboo clumps
    const bam = [];
    for (let i = 0; i < 7; i++) bam.push([cyl(0.12, 0.14, 7 + (i % 3), 6), i % 2 ? '#9acb3a' : '#7ab62a', xf(Math.sin(i * 1.7) * 0.55, 3.8, Math.cos(i * 1.7) * 0.55, 1, 1, 1, Math.sin(i) * 0.06, 0, Math.cos(i) * 0.06)], [dome(5, 3), '#4a9a2a', xf(Math.sin(i * 1.7) * 0.55, 7.6 + (i % 3), Math.cos(i * 1.7) * 0.55, 0.9, 0.5, 0.9)]);
    inst(mergeParts(bam), place(60, { s0: 0.9, s1: 1.4, r: 1.1, min: 16, max: 60, big: true, near: 0.8 }), lam(), 'mid');
    // big hibiscus bushes: bright blooms on green mounds
    const hib = [[dome(7, 4), '#2f9a3a', xf(0, 0.5, 0, 1.4, 0.9, 1.4)]];
    for (let i = 0; i < 6; i++) hib.push([dome(6, 4), ['#ff3b8a', '#ff7a2a', '#ffd23f'][i % 3], xf(Math.sin(i * 1.1) * 0.9, 1.0 + (i % 2) * 0.3, Math.cos(i * 1.1) * 0.9, 0.34, 0.26, 0.34)]);
    inst(mergeParts(hib), place(90, { s0: 0.9, s1: 1.6, r: 1.4, min: 15.5, max: 65 }), lam(), 'mid');
  } else {
    // dunes: oasis pools, glowing crystals, palms and dry bushes
    pond(place(8, { s0: 7, s1: 13, r: 1.2, min: 34, max: 130, big: true, near: 0.7, fixed: true }), ['#b49ac8', '#8a76a8'], '#58b09a', '#9ad8ff');
    const palm = [];
    let px = 0, py = 0;
    for (let i = 0; i < 5; i++) (palm.push([cyl(0.22 - i * 0.02, 0.28 - i * 0.02, 1.4, 6), i % 2 ? '#8a6a5a' : '#7a5a4a', xf(px, py + 0.7, 0, 1, 1, 1, 0, 0, -0.08 * i)]), (px += 0.17 + i * 0.05), (py += 1.35));
    const leaf = new THREE.CylinderGeometry(0.42, 0.01, 3.8, 4, 1, true).translate(0, 1.9, 0).scale(1, 1, 0.22).rotateX(Math.PI / 2 + 0.55);
    for (let i = 0; i < 8; i++) palm.push([leaf, i % 2 ? '#3a9a6a' : '#2a8a5a', xf(px, py + 0.2, 0, 1, 1, 1, 0, i * 0.785, 0)]);
    inst(mergeParts(palm), place(60, { s0: 0.9, s1: 1.5, r: 2.2, min: 16, max: 90, big: true, near: 0.7 }), lam());
    // glowing crystals, unlit so they shine in the dark; each cluster has a halo
    const crystalCols = ['#7de8ff', '#ff8ae8', '#b79bff', '#ffe27a'];
    const cr = [];
    for (let i = 0; i < 5; i++) cr.push([new THREE.OctahedronGeometry(1, 0), crystalCols[i % 4], xf(Math.sin(i * 1.9) * 0.7, 0.9 + (i % 3) * 0.5, Math.cos(i * 1.9) * 0.7, 0.28 + (i % 2) * 0.12, 0.9 + (i % 3) * 0.4, 0.28 + (i % 2) * 0.12, 0, i, 0.15 * (i - 2))]);
    const list = place(46, { s0: 0.9, s1: 1.8, r: 1, min: 16, max: 100, near: 0.7 });
    inst(mergeParts(cr), list, new THREE.MeshBasicMaterial({ vertexColors: true }), 'mid');
    const hp = [], hc = [], cc = new THREE.Color();
    list.forEach((p, i) => { hp.push(p.x, 1.4 * p.sc, p.z); cc.set(crystalCols[i % 4]); hc.push(cc.r, cc.g, cc.b); });
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
    hg.setAttribute('color', new THREE.Float32BufferAttribute(hc, 3));
    const halo = new THREE.Points(hg, new THREE.PointsMaterial({ map: tex.glowTexture(), size: 40, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.7 }));
    halo.frustumCulled = false;
    S.group.add(halo);
    S.lowHide.push(halo);
    // night flowers glow faintly
    flowers(['#ff7ad9', '#7ad9ff', '#ffe27a'], 160, { s0: 0.9, s1: 1.4, r: 0.3, min: 14.8, max: 34, pow: 1.4 });
  }
}
