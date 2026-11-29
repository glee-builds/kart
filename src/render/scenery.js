// Sky, sun, clouds, savanna, moon, stars and the distant city. Everything is
// merged or instanced into a few meshes. Unknown scenery types are ignored.
import * as THREE from 'three';
import { PHYS } from '../config.js';
import { pointAt } from '../sim/track.js';
import * as tex from './textures.js';

// Everything that differs between a day and a night track, with defaults.
// Tracks override any of it from their theme.
export function look(T) {
  const day = T.mood === 'day', barrier = T.barrier ?? (day ? 'wood' : 'neon');
  return {
    day,
    barrier,
    verge: T.verge ?? (day || barrier === 'wood' ? T.ground : null), // null: rooftop deck
    wood: T.wood ?? '#a8672f',
    fog: new THREE.Color(T.fog ?? new THREE.Color(T.skyBottom).lerp(new THREE.Color(T.skyTop), 0.15)),
    fogNear: T.fogNear ?? (day ? 140 : 90),
    fogFar: T.fogFar ?? (day ? 1000 : 700),
    skyLight: T.skyLight ?? (day ? '#cfe6ff' : '#a7b4ff'),
    groundLight: T.groundLight ?? (day ? '#e8c070' : '#4a2f78'),
    skyI: day ? 0.8 : 1.5,
    sunColor: T.sunColor ?? (day ? '#fff0cc' : '#cfd9ff'),
    sunI: day ? 1.25 : 2.1,
    fillColor: day ? '#ffc890' : '#ff7ad9',
    fillI: day ? 0.3 : 0.9,
    fillPos: day ? [50, 30, -60] : [50, 20, -60],
    sunDir: new THREE.Vector3(...(T.sunDir ?? (day ? [-0.5, 0.62, 0.6] : [-40, 80, 50]))).normalize(),
    stars: !day,
    horizonGlow: day ? 0 : 0.22,
  };
}

// Joins [geometry, colour, matrix] parts into one vertex-coloured geometry.
export function mergeParts(parts) {
  const pos = [], nor = [], col = [], idx = [];
  for (const [g0, color, mat] of parts) {
    const g = g0.clone(), c = new THREE.Color(color), base = pos.length / 3;
    if (mat) g.applyMatrix4(mat);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i)), nor.push(n.getX(i), n.getY(i), n.getZ(i)), col.push(c.r, c.g, c.b);
    if (g.index) for (const k of g.index.array) idx.push(base + k);
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

const _o = new THREE.Object3D();
// Matrix from position, scale and euler rotation.
export function xf(x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) {
  _o.position.set(x, y, z);
  _o.scale.set(sx, sy, sz);
  _o.rotation.set(rx, ry, rz);
  _o.updateMatrix();
  return _o.matrix.clone();
}


const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0; // mulberry32: same city every time
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Collects boxes into one geometry. `walls` get window UVs, roofs a dark texel.
class BoxBatch {
  constructor() { this.pos = []; this.col = []; this.uv = []; this.idx = []; }
  add(cx, cz, w, d, y0, y1, c, uvMeters = true, roof = true) {
    const hw = w / 2, hd = d / 2, h = y1 - y0, base = this.pos.length / 3;
    const faces = [ // 4 walls (+z, -z, +x, -x) then the roof
      [[-hw, y0, hd], [hw, y0, hd], [hw, y1, hd], [-hw, y1, hd], w],
      [[hw, y0, -hd], [-hw, y0, -hd], [-hw, y1, -hd], [hw, y1, -hd], w],
      [[hw, y0, hd], [hw, y0, -hd], [hw, y1, -hd], [hw, y1, hd], d],
      [[-hw, y0, -hd], [-hw, y0, hd], [-hw, y1, hd], [-hw, y1, -hd], d],
      [[-hw, y1, hd], [hw, y1, hd], [hw, y1, -hd], [-hw, y1, -hd], 0],
    ];
    faces.forEach(([a, b, cc, e, span], f) => {
      const k = this.pos.length / 3;
      for (const p of [a, b, cc, e]) this.pos.push(cx + p[0], p[1], cz + p[2]), this.col.push(c.r, c.g, c.b);
      if (!f || f < 4) {
        const us = uvMeters ? span / 12 : 1, vs = uvMeters ? h / 12 : 1;
        this.uv.push(0, 0, us, 0, us, vs, 0, vs);
      } else this.uv.push(0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01);
      if (f < 4 || roof) this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    });
    return base;
  }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return new THREE.Mesh(g, material);
  }
}

function skyDome(T, L, sun) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(T.skyTop) }, bottom: { value: new THREE.Color(T.skyBottom) }, glow: { value: new THREE.Color(T.glow) },
      horizon: { value: L.horizonGlow }, sunDir: { value: L.sunDir }, sunAmt: { value: sun ? 1 : 0 },
    },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, bottom, glow, sunDir; uniform float horizon, sunAmt; varying vec3 d;
      void main(){
        float h = max(d.y, 0.0);
        vec3 c = mix(bottom, top, pow(h, 0.5));
        c += glow * horizon * exp(-abs(d.y) * 9.0);
        float s = max(dot(d, sunDir), 0.0);
        c += vec3(1.0, 0.82, 0.5) * sunAmt * (0.3 * pow(s, 6.0) + 0.45 * pow(s, 60.0));
        c = mix(c, vec3(1.0, 0.98, 0.9), sunAmt * smoothstep(0.9962, 0.9972, s));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 12), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

function stars(rand) {
  const n = 450, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, y = Math.pow(rand(), 0.7) * 0.95 + 0.04, r = Math.sqrt(1 - y * y), b = 0.4 + rand() * 0.6;
    pos.set([Math.cos(a) * r * 950, y * 950, Math.sin(a) * r * 950], i * 3);
    col.set([b, b, Math.min(1, b + 0.15)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
  p.frustumCulled = false;
  return p;
}

// A ring of puffy clouds: one mesh of upright quads that all face the middle (the sky follows the
// camera, so they read like sprites), sharing one material and one draw call.
function clouds(rand) {
  const pos = [], uv = [], idx = [], o = new THREE.Object3D(), q = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < 12; i++) {
    const az = (i / 12) * Math.PI * 2 + rand() * 0.4, el = 0.1 + rand() * 0.38, sc = 120 + rand() * 150;
    o.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(880);
    o.scale.set(sc * 2, sc, 1);
    o.up.set(0, 1, 0);
    o.lookAt(0, 0, 0);
    o.updateMatrix();
    const g = q.clone().applyMatrix4(o.matrix), base = i * 4;
    pos.push(...g.attributes.position.array);
    uv.push(...g.attributes.uv.array);
    for (const k of g.index.array) idx.push(base + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex.cloudTexture(), fog: false, depthWrite: false, transparent: true, side: THREE.DoubleSide }));
  m.frustumCulled = false;
  return m;
}

// Low rolling hills and a few flat-topped mesas, merged into one mesh.
// They sit far out and are mostly hidden by haze, so they read as soft shapes.
function hills(rand, L, hillCols = ['#a9a85a', '#b8a35a', '#9aa862', '#c2a964'], mesaCol = '#c9895a') {
  const parts = [], dome = new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), mesa = new THREE.CylinderGeometry(0.72, 1, 1, 9);
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2 + rand() * 0.1, r = 650 + rand() * 120, w = 90 + rand() * 150;
    const big = rand() < 0.2;
    parts.push([big ? mesa : dome, big ? mesaCol : hillCols[(rand() * 4) | 0],
      xf(Math.sin(a) * r, big ? 14 : -2, Math.cos(a) * r, w * (big ? 0.55 : 1), big ? 30 + rand() * 26 : 20 + rand() * 40, w * (big ? 0.55 : 0.8), 0, rand() * 3, 0)]);
  }
  return new THREE.Mesh(mergeParts(parts), new THREE.MeshBasicMaterial({ vertexColors: true }));
}

// Distance from (x, z) to the nearest secret path (the straight part and the short
// leads to the road), or Infinity when the track has none.
export function pathDistance(track, x, z) {
  let best = Infinity;
  for (const c of track.cuts ?? []) {
    const e0 = pointAt(track, c.from, c.side * (track.half + 0.5)), e1 = pointAt(track, c.to, c.side * (track.half + 0.5));
    for (const [ax, az, bx, bz] of [[e0.x, e0.z, c.ax, c.az], [c.ax, c.az, c.bx, c.bz], [c.bx, c.bz, e1.x, e1.z]]) {
      const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
  }
  return best;
}

// Where scenery must stay away from every tunnel: discs along the road, wider than the hill.
export function tunnelKeepOut(track) {
  const out = [];
  for (const u of track.tunnels ?? []) for (let s = u.s0 - 12; s <= u.s1 + 12; s += 9) {
    const p = pointAt(track, s, 0);
    out.push({ x: p.x, z: p.z, r: 36 });
  }
  return out;
}

// Scatter helpers shared by every ground scenery type: where things may stand
// (never on the road, inside the fence, or on a secret path) and how to draw them
// as instanced meshes. Placement uses the seeded random so it is the same every time.
function makeScatter(track, rand, group) {
  const wallLat = track.half + PHYS.wallMargin, Y = -0.1, S = { density: 1 };
  const step = Math.max(1, Math.round(5 / (track.length / track.n))), cx = [], cz = [];
  for (let i = 0; i < track.n; i += step) cx.push(track.px[i]), cz.push(track.pz[i]);
  const away = (x, z) => {
    let d = 1e9;
    for (let i = 0; i < cx.length; i++) d = Math.min(d, (x - cx[i]) ** 2 + (z - cz[i]) ** 2);
    return Math.sqrt(d);
  };
  let mx = 0, mz = 0;
  for (let i = 0; i < cx.length; i++) (mx += cx[i]), (mz += cz[i]);
  mx /= cx.length;
  mz /= cz.length;

  const big = [], block = []; // big: trees, boulders, mounds keep apart; block: areas nothing may use
  // Where to try: beside the road (offset grows with rand^pow, so it is dense near the fence) or out in the open.
  const spot = (near, offMin, offMax, pow, far) => {
    if (rand() < near) {
      const p = pointAt(track, rand() * track.length, (rand() < 0.5 ? -1 : 1) * (offMin + Math.pow(rand(), pow) * (offMax - offMin)));
      return [p.x, p.z];
    }
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * far;
    return [mx + Math.sin(a) * r, mz + Math.cos(a) * r];
  };
  const cuts = (track.cuts ?? []).length > 0;
  // Sight lines to each secret-path mouth: a clear disc at the kerb point and a clear lane from the
  // road 55 m back up to the arch, so trees and rocks never hide the arch from the approaching road.
  const sight = [];
  for (const c of track.cuts ?? []) for (const [s0, ex, ez, dx, dz] of [[c.from, c.ax, c.az, Math.sin(c.h), Math.cos(c.h)], [c.to, c.bx, c.bz, -Math.sin(c.h), -Math.cos(c.h)]]) {
    const kerb = pointAt(track, s0, c.side * (track.half + 0.5)), far = pointAt(track, s0 - 55, c.side * (track.half + 1));
    sight.push({ kx: kerb.x, kz: kerb.z, fx: far.x, fz: far.z, ax: ex + dx * 6.5, az: ez + dz * 6.5 });
  }
  const sightBlocked = (x, z, r) => sight.some((m) => {
    if (Math.hypot(x - m.kx, z - m.kz) < 10 + r) return true;
    const sx = m.ax - m.fx, sz = m.az - m.fz, l2 = sx * sx + sz * sz || 1, t = Math.max(0, Math.min(1, ((x - m.fx) * sx + (z - m.fz) * sz) / l2));
    return Math.hypot(x - m.fx - sx * t, z - m.fz - sz * t) < 7 + r;
  });
  const place = (count, o) => {
    const out = [];
    for (let tries = 0, n = Math.round(count * (o.fixed ? 1 : S.density)); out.length < n && tries < n * 12; tries++) {
      const sc = o.s0 + rand() * (o.s1 - o.s0), r = o.r * sc, [x, z] = spot(o.near ?? 1, o.min, o.max, o.pow ?? 1.5, o.far ?? 450);
      if (away(x, z) < wallLat + 1 + r) continue;
      if (cuts && pathDistance(track, x, z) < 6 + r + (o.pad ?? 0) * sc) continue; // keep the secret way clear
      if (cuts && sightBlocked(x, z, r)) continue; // and in sight from the road
      if (block.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + r) ** 2)) continue; // set-pieces such as the waterfall
      if (o.big && big.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + r) ** 2)) continue;
      if (o.big) big.push({ x, z, r });
      out.push({ x, z, sc, yaw: rand() * 6.28, tint: 0.88 + rand() * 0.24, lean: (rand() - 0.5) * 0.12 });
    }
    return out;
  };
  // Instances are grouped into square cells, one InstancedMesh per cell, so the camera can skip
  // the cells it cannot see (one big InstancedMesh is always inside the view). `kind` says how far
  // and how thickly the governor may thin it: 'small' (tufts, ferns, pebbles), 'mid' or 'big'.
  const chunks = [], CELLS = { big: 200, mid: 300, small: 380 };
  const inst = (geo, list, mat, kind = 'big') => {
    const cells = new Map(), c = new THREE.Color(), cell = CELLS[kind];
    for (const p of list) {
      const key = Math.floor(p.x / cell) + ',' + Math.floor(p.z / cell);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(p);
    }
    const out = [];
    for (const items of cells.values()) {
      const m = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((p, i) => {
        _o.position.set(p.x, p.y ?? Y, p.z);
        _o.rotation.set(p.lean, p.yaw, 0);
        _o.scale.setScalar(p.sc);
        _o.updateMatrix();
        m.setMatrixAt(i, _o.matrix);
        m.setColorAt(i, c.setScalar(p.tint));
      });
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere(); // over every instance, before any thinning lowers the count
      let cx0 = 0, cz0 = 0;
      for (const p of items) (cx0 += p.x), (cz0 += p.z);
      cx0 /= items.length;
      cz0 /= items.length;
      let rad = 0;
      for (const p of items) rad = Math.max(rad, Math.hypot(p.x - cx0, p.z - cz0) + 8 * p.sc);
      chunks.push({ mesh: m, full: items.length, kind, x: cx0, z: cz0, r: rad, shown: -1 });
      group.add(m);
      out.push(m);
    }
    return out;
  };
  return Object.assign(S, { chunks, lowHide: [], wallLat, away, place, inst, big, block, mx, mz, Y, track, rand, group });
}

const lambert = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const flatLambert = () => new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
const cylG = (a, b, h, n = 6, open = false) => new THREE.CylinderGeometry(a, b, h, n, 1, open); // open: thin blades and vines need no end caps
const domeG = (w = 10, h = 6) => new THREE.SphereGeometry(1, w, h);

// Savanna: acacias, baobabs, rocks, grass, bushes and termite mounds.
function savanna(S, hint) {
  const { place, inst } = S;
  S.density = hint.density ?? 1;
  const lit = lambert(), litFlat = flatLambert();

  // Flat-topped acacia: a bent trunk and two layered, flat canopies.
  const dome = domeG(), cyl = cylG;
  const acacia = mergeParts([
    [cyl(0.2, 0.42, 4.4), '#6e4a2c', xf(0, 2.2, 0, 1, 1, 1, 0, 0, 0.1)],
    [cyl(0.14, 0.24, 2.6), '#6e4a2c', xf(1.1, 4.6, 0, 1, 1, 1, 0, 0, -0.75)],
    [dome, '#6fa43a', xf(0, 6, 0, 4.6, 0.85, 4.6)],
    [dome, '#86b940', xf(0.2, 6.5, 0.1, 3.3, 0.65, 3.3)],
    [dome, '#5f9634', xf(2.7, 5.2, 0.5, 1.8, 0.45, 1.8)],
  ]);
  inst(acacia, place(80, { s0: 0.9, s1: 1.5, r: 4.4, min: 17, max: 120, big: true, near: 0.6 }), lit, 'big');

  // Baobab: a fat bottle trunk, stubby branches and tufty crowns.
  const bao = [[cyl(1.6, 2.7, 9, 10), '#a58763', xf(0, 4.5, 0)], [cyl(2.1, 1.6, 2.5, 10), '#a58763', xf(0, 9.6, 0)]];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, tx = Math.sin(a) * 2.6, tz = Math.cos(a) * 2.6;
    bao.push([cyl(0.2, 0.45, 3.4), '#97795a', xf(tx * 0.5, 11.2, tz * 0.5, 1, 1, 1, Math.cos(a) * 0.85, 0, -Math.sin(a) * 0.85)]);
    bao.push([dome, '#79ab42', xf(tx * 1.5, 12.7, tz * 1.5, 1.9, 0.9, 1.9)]);
  }
  inst(mergeParts(bao), place(16, { s0: 0.9, s1: 1.5, r: 4.4, min: 28, max: 150, big: true, near: 0.6 }), lit, 'big');

  // Rocks and bigger boulders, in warm greys.
  const rockGeo = mergeParts([[new THREE.IcosahedronGeometry(1, 0), '#a89c88', xf(0, 0.45, 0, 1, 0.7, 0.85)]]);
  inst(rockGeo, place(110, { s0: 0.5, s1: 1.5, r: 1.1, min: 15, max: 90 }), litFlat, 'small');
  inst(rockGeo, place(20, { s0: 2.4, s1: 4.4, r: 1.1, min: 20, max: 130, big: true, near: 0.7 }), litFlat);

  // Termite mounds: two stacked, lumpy cones.
  const mound = mergeParts([[dome, '#b86f45', xf(0, 0, 0, 1.4, 1.7, 1.4)], [dome, '#c47a4e', xf(0.15, 1.5, 0, 0.7, 0.9, 0.7)], [dome, '#b0653c', xf(-1.4, 0, 0.5, 0.6, 0.6, 0.6)]]);
  inst(mound, place(12, { s0: 0.6, s1: 1.1, r: 1.5, min: 17, max: 70, big: true }), litFlat, 'mid');

  // Bushes: squashed green blobs.
  const bush = mergeParts([[dome, '#6a9a38', xf(0, 0.45, 0, 1.1, 0.7, 1.1)], [dome, '#7cae42', xf(0.8, 0.35, 0.3, 0.7, 0.5, 0.7)]]);
  inst(bush, place(90, { s0: 0.8, s1: 1.7, r: 1.1, min: 16, max: 80 }), lit, 'mid');

  // Tall grass tufts: a few thin blades fanned out. Many near the fence, bigger ones further out.
  const blade = new THREE.ConeGeometry(0.06, 1, 3, 1, true).translate(0, 0.5, 0), tuft = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.3, lean = 0.12 + (i % 3) * 0.12, h = 0.6 + (i % 2) * 0.35;
    tuft.push([blade, i % 2 ? '#d4b252' : '#bd9a3e', xf(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12, 1, h, 1, Math.cos(a) * lean, 0, -Math.sin(a) * lean)]);
  }
  const tuftGeo = mergeParts(tuft), tuftMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  inst(tuftGeo, place(800, { s0: 0.8, s1: 1.5, r: 0.3, min: 14.5, max: 46, pow: 1.8 }), tuftMat, 'small');
  inst(tuftGeo, place(420, { s0: 1.5, s1: 2.5, r: 0.3, min: 30, max: 150, pow: 1, near: 0.5 }), tuftMat, 'small');
}

// Like mergeParts, but each part is [geometry, matrix, colourLow, colourHigh]: the
// colour fades with height, so a dune is pale on its crest and deeper at its foot.
function mergeShaded(parts) {
  const pos = [], nor = [], col = [], idx = [], lo = new THREE.Color(), hi = new THREE.Color(), c = new THREE.Color();
  for (const [g0, mat, cLow, cHigh] of parts) {
    const g = g0.clone().applyMatrix4(mat), base = pos.length / 3, p = g.attributes.position, n = g.attributes.normal;
    lo.set(cLow);
    hi.set(cHigh);
    let top = 1e-6;
    for (let i = 0; i < p.count; i++) top = Math.max(top, p.getY(i));
    for (let i = 0; i < p.count; i++) {
      c.copy(lo).lerp(hi, Math.min(1, Math.max(0, p.getY(i) / top)) ** 0.8);
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(c.r, c.g, c.b);
    }
    if (g.index) for (const k of g.index.array) idx.push(base + k);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.setIndex(idx);
  return out;
}

// Jungle: broadleaf trees, palms, ferns and big-leaf bushes, denser and greener than the savanna.
function jungle(S, hint) {
  const { place, inst } = S;
  S.density = hint.density ?? 1;
  const lit = lambert(), litFlat = flatLambert(), dome = domeG(9, 6), cyl = cylG;
  const greens = ['#2d7a35', '#3d9440', '#256b30', '#58a94c', '#1f5e2c'];

  // Broadleaf tree: a flared trunk, buttress fins, a layered crown and hanging vines.
  const tree = [[cyl(0.55, 1.05, 2.4, 7), '#6a4a30', xf(0, 1.2, 0)], [cyl(0.42, 0.62, 9, 7), '#7a5636', xf(0, 6, 0)]];
  for (let i = 0; i < 3; i++) tree.push([new THREE.BoxGeometry(0.22, 2.4, 1.5), '#684630', xf(Math.sin(i * 2.1) * 0.7, 1.1, Math.cos(i * 2.1) * 0.7, 1, 1, 1, 0, i * 2.1, 0)]);
  tree.push([dome, greens[0], xf(0, 10.6, 0, 5.4, 3.3, 5.4)], [dome, greens[1], xf(2.8, 9.3, 1, 3.8, 2.5, 3.8)],
    [dome, greens[2], xf(-2.6, 9.7, -1.3, 4, 2.5, 4)], [dome, greens[3], xf(0.3, 13.3, 0.2, 3.4, 2.1, 3.4)], [dome, greens[4], xf(-0.5, 8.6, 2.8, 3, 2, 3)]);
  for (const [x, z, l] of [[2.6, 2.2, 3.6], [-2.2, 2.9, 2.8], [1.4, -3.3, 3.2]]) tree.push([cyl(0.05, 0.05, l, 4, true), '#4f8a3a', xf(x, 8.4 - l / 2 + 0.6, z)]);
  inst(mergeParts(tree), place(150, { s0: 0.85, s1: 1.45, r: 3.6, min: 15.5, max: 95, big: true, near: 0.8, pad: 3 }), lit, 'big');

  // Palm: a curved trunk and a crown of drooping fronds, with a bunch of nuts.
  const leaf = (len) => cylG(0.5, 0.01, len, 4, true).translate(0, len / 2, 0).scale(1, 1, 0.22).rotateX(Math.PI / 2 + 0.55);
  const palm = [];
  let px = 0, py = 0;
  for (let i = 0; i < 5; i++) {
    palm.push([cyl(0.3 - i * 0.025, 0.36 - i * 0.025, 1.7, 6), i % 2 ? '#8a6a44' : '#7c5d3b', xf(px, py + 0.85, 0, 1, 1, 1, 0, 0, -0.07 * i)]);
    px += 0.2 + i * 0.06;
    py += 1.65;
  }
  for (let i = 0; i < 9; i++) palm.push([leaf(4.6), i % 2 ? '#3f9a3f' : '#2f8638', xf(px, py + 0.2, 0, 1, 1, 1, 0, i * 0.698, 0)]);
  for (const [dx, dz] of [[0.25, 0.2], [-0.25, 0.1], [0, -0.3]]) palm.push([domeG(6, 4), '#6a4a24', xf(px + dx, py - 0.2, dz, 0.28)]);
  inst(mergeParts(palm), place(80, { s0: 0.85, s1: 1.35, r: 2.4, min: 15.5, max: 60, big: true, near: 0.8, pad: 2 }), lit, 'big');

  // Ferns: arching blades in a rosette.
  const fern = [];
  for (let i = 0; i < 8; i++) fern.push([cylG(0.17, 0.01, 1.9, 4, true).translate(0, 0.95, 0).scale(1, 1, 0.3).rotateX(Math.PI / 2 + 0.75 + (i % 2) * 0.35), i % 2 ? '#47a248' : '#3a8c3c', xf(0, 0.1, 0, 1, 1, 1, 0, i * 0.785, 0)]);
  inst(mergeParts(fern), place(520, { s0: 0.8, s1: 1.7, r: 1, min: 14.5, max: 40, pow: 1.5 }), lit, 'small');
  inst(mergeParts(fern), place(260, { s0: 1.5, s1: 2.6, r: 1, min: 25, max: 130, pow: 1, near: 0.5 }), lit, 'small');

  // Big-leaf bushes (elephant ears) with a few red flowers.
  const bush = [];
  for (let i = 0; i < 6; i++) {
    const g = domeG(7, 4).scale(0.75, 0.07, 1.05).translate(0, 0, 0.95).rotateX(-0.45 - (i % 2) * 0.35);
    bush.push([g, i % 2 ? '#2f8a3a' : '#43a448', xf(0, 0.3 + (i % 2) * 0.35, 0, 1, 1, 1, 0, i * 1.05, 0)]);
  }
  for (const [x, z] of [[0.2, 0.1], [-0.3, 0.2]]) bush.push([domeG(6, 4), '#ff5a6a', xf(x, 1.05, z, 0.2, 0.2, 0.2)]);
  inst(mergeParts(bush), place(150, { s0: 0.9, s1: 1.9, r: 1.4, min: 15, max: 70 }), lit, 'mid');

  // Mossy boulders.
  const rock = mergeParts([[new THREE.IcosahedronGeometry(1, 0), '#7d786a', xf(0, 0.45, 0, 1, 0.7, 0.85)], [dome, '#4a8f3e', xf(0, 0.9, 0, 0.8, 0.2, 0.7)]]);
  inst(rock, place(40, { s0: 0.7, s1: 2.2, r: 1.1, min: 16, max: 90 }), litFlat, 'mid');
}

// One tall mossy cliff with a falling sheet of water and a pool, well outside the fence.
// Returns the things that must move each frame.
function waterfall(S, hint, group) {
  const { track, away, wallLat, rand } = S, anims = [];
  // Pick the spot beside lap fraction `at`: a side and a distance from the fence with
  // plenty of room, nearest first.
  let best = null;
  for (const off of [44, 56, 70, 90]) for (const side of [1, -1]) {
    const p = pointAt(track, (hint.at ?? 0.5) * track.length, side * (wallLat + off));
    const room = away(p.x, p.z);
    if (room > wallLat + 26 && (!best || off < best.off)) best = { p, side, off };
    if (best && best.off === off) break;
  }
  if (!best) { const p = pointAt(track, (hint.at ?? 0.5) * track.length, wallLat + 70); best = { p, side: 1, off: 70 }; }
  const { p, side } = best;
  const road = pointAt(track, (hint.at ?? 0.5) * track.length, 0);
  const nx = road.x - p.x, nz = road.z - p.z, yaw = Math.atan2(nx, nz); // local +z faces the road
  const g = new THREE.Group();
  if (typeof window !== 'undefined') window.__wf = { x: p.x, z: p.z, yaw }; // test hook for dev/render.html
  g.position.set(p.x, -0.1, p.z);
  g.rotation.y = yaw;

  const parts = [], ico = new THREE.IcosahedronGeometry(1, 1), dome = domeG(8, 5), H = 40;
  const rocks = ['#7d776a', '#6c675c', '#8a8372', '#625d54'];
  parts.push([new THREE.BoxGeometry(36, H, 10), '#6f6a5e', xf(0, H / 2, 0)]);
  for (let i = 0; i < 26; i++) { // chunky outcrops on the face, leaving the water lane free
    const x = (rand() - 0.5) * 38, y = 2 + rand() * (H - 6), sc = 2.4 + rand() * 3.4;
    if (Math.abs(x) < 4.6 + sc * 0.4 && y > 4) continue;
    parts.push([ico, rocks[(rand() * 4) | 0], xf(x, y, 5 + sc * 0.15, sc * 1.2, sc * 0.9, sc * 0.8, rand(), rand() * 3, 0)]);
    if (rand() < 0.5) parts.push([dome, '#3f8a3a', xf(x, y + sc * 0.75, 5 + sc * 0.15, sc * 0.9, sc * 0.3, sc * 0.7)]);
  }
  parts.push([ico, '#7d776a', xf(0, H - 1, 4, 9, 3, 6)], [ico, '#6c675c', xf(-13, H - 4, 2, 7, 5, 6)], [ico, '#6c675c', xf(14, H - 6, 1, 8, 6, 6)]);
  for (let i = 0; i < 9; i++) parts.push([dome, i % 2 ? '#3d9440' : '#2d7a35', xf((rand() - 0.5) * 34, H + 0.5 + rand() * 2, (rand() - 0.5) * 6, 4 + rand() * 3, 1.8 + rand(), 3.6 + rand() * 2)]);
  for (let i = 0; i < 14; i++) { // hanging vines
    const x = (rand() - 0.5) * 32;
    if (Math.abs(x) < 4.4) continue;
    const l = 5 + rand() * 12;
    parts.push([cylG(0.07, 0.07, l, 4, true), '#4a8f3a', xf(x, H - l / 2 - 1, 5.3)]);
  }
  for (let i = 0; i < 16; i++) { // rocks around the pool
    const a = -0.1 + (i / 15) * (Math.PI + 0.2), r = 12.5 + rand() * 1.5, sc = 0.9 + rand() * 1.1;
    parts.push([ico, rocks[(rand() * 4) | 0], xf(Math.cos(a) * -r * 1.15, sc * 0.3, 14 + Math.sin(a) * r, sc, sc * 0.7, sc)]);
  }
  const rockMesh = new THREE.Mesh(mergeParts(parts), flatLambert());
  g.add(rockMesh);

  const wtex = tex.waterfallTexture();
  wtex.repeat.set(1, 3);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(7.6, H - 2.6), new THREE.MeshBasicMaterial({ map: wtex, transparent: true, opacity: 0.93, depthWrite: false }));
  sheet.position.set(0, (H - 2.6) / 2 + 0.6, 5.6);
  g.add(sheet);
  const ptex = tex.poolTexture();
  ptex.repeat.set(3, 3);
  const pool = new THREE.Mesh(new THREE.CircleGeometry(12.5, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: ptex, transparent: true, opacity: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  pool.position.set(0, 0.06, 14);
  g.add(pool);
  const mistMat = new THREE.SpriteMaterial({ map: tex.glowTexture(), color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false });
  const mist = [];
  for (const [x, y, z, sc] of [[0, 2.2, 8, 17], [-4, 3.5, 10.5, 12], [4, 3.2, 10, 12], [0, 6, 7, 10]]) {
    const m = new THREE.Sprite(mistMat);
    m.position.set(x, y, z);
    m.scale.setScalar(sc);
    g.add(m);
    mist.push([m, sc]);
  }
  group.add(g);
  S.lowHide.push(mist[2][0], mist[3][0]); // big soft sprites: costly overdraw on the lowest level
  anims.push((time) => {
    wtex.offset.y = (time * 0.9) % 1;
    ptex.offset.set((time * 0.02) % 1, (time * 0.03) % 1);
    mist.forEach(([m, sc], i) => m.scale.setScalar(sc * (1 + 0.07 * Math.sin(time * 1.6 + i * 1.7))));
  });
  S.block.push({ x: p.x, z: p.z, r: 26 }, { x: p.x + Math.sin(yaw) * 20, z: p.z + Math.cos(yaw) * 20, r: 22 });
  return anims;
}

// Big soft dunes: a ring on the horizon (not fogged, so they stay readable) and a few
// close ones. Pale under moonlight.
function dunes(S, hint, rand, group, T, L) {
  const ground = new THREE.Color(T.ground), moon = L.day ? new THREE.Color('#ffffff') : new THREE.Color('#aab6ff');
  const crest = ground.clone().lerp(new THREE.Color('#ffffff'), 0.4).lerp(moon, L.day ? 0 : 0.25), foot = ground.clone().multiplyScalar(L.day ? 0.85 : 0.62).lerp(moon, L.day ? 0 : 0.2);
  const hill = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  // Horizon ring: two layers, the far one hazier.
  const far = new THREE.Group(), haze = new THREE.Color(T.skyBottom);
  for (const [n, r0, r1, h0, h1, mix] of [[26, 760, 900, 55, 110, 0.55], [22, 540, 680, 30, 70, 0.28]]) {
    const parts = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand() * 0.2, r = r0 + rand() * (r1 - r0), w = 150 + rand() * 170, h = h0 + rand() * (h1 - h0);
      parts.push([hill, xf(Math.sin(a) * r, -4, Math.cos(a) * r, w, h, w * (0.4 + rand() * 0.3), 0, a + rand() * 0.6 - 0.3, 0), foot.clone().lerp(haze, mix), crest.clone().lerp(haze, mix * 0.8)]);
    }
    const m = new THREE.Mesh(mergeShaded(parts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    far.add(m);
  }
  // Close dunes, lit, low and wide.
  S.density = hint.density ?? 1;
  const geo = mergeShaded([[hill.clone().scale(1, 0.26, 0.75), new THREE.Matrix4(), foot, crest]]);
  const list = S.place(22, { s0: 14, s1: 30, r: 0.95, min: 26, max: 150, big: true, near: 0.7 });
  list.forEach((d) => (d.y = -0.25, d.lean = 0));
  S.inst(geo, list, new THREE.MeshBasicMaterial({ vertexColors: true, color: L.day ? '#ffffff' : '#dcdcf0' })); // unlit, like the floor it sits on
  return far;
}

// Cacti and desert rocks, with lantern posts beside the road for warm light.
function cactus(S, hint, rand, group, L) {
  const { place, inst, track, wallLat } = S;
  S.density = hint.density ?? 1;
  const lit = lambert(), litFlat = flatLambert(), cyl = cylG, dome = domeG(8, 5);
  const G = L.day ? ['#4f8a4a', '#62a35a'] : ['#477f58', '#5a9a68'];
  const arm = (x, y, dir, len, up, c) => [[cyl(0.26, 0.26, len, 7), c, xf(x + dir * len / 2, y, 0, 1, 1, 1, 0, 0, Math.PI / 2)], [cyl(0.26, 0.26, up, 7), c, xf(x + dir * len, y + up / 2, 0)], [dome, c, xf(x + dir * len, y + up, 0, 0.26)]];
  const sag = [[cyl(0.42, 0.5, 5.6, 8), G[0], xf(0, 2.8, 0)], [dome, G[0], xf(0, 5.6, 0, 0.42)],
    ...arm(0, 2.4, 1, 1.2, 1.8, G[1]), ...arm(0, 3.4, -1, 1.1, 1.4, G[1])];
  inst(mergeParts(sag), place(70, { s0: 0.8, s1: 1.5, r: 1.6, min: 15, max: 90, big: true, near: 0.7 }), lit);
  const barrel = mergeParts([[dome, G[0], xf(0, 0, 0, 0.7, 0.8, 0.7)], [dome, G[1], xf(0, 0.55, 0, 0.45, 0.35, 0.45)], [dome, '#ff7ab0', xf(0, 0.95, 0, 0.17)]]);
  inst(barrel, place(70, { s0: 0.8, s1: 1.6, r: 0.8, min: 15, max: 60 }), lit, 'mid');
  const pear = [];
  for (const [x, y, z, a] of [[0, 0.7, 0, 0], [0.5, 1.5, 0, 0.5], [-0.5, 1.4, 0.2, -0.5], [0.9, 2.2, 0, 0.3]]) pear.push([dome, G[(x > 0) | 0], xf(x, y, z, 0.62, 0.8, 0.12, 0, 0, a)]);
  pear.push([dome, '#e0507a', xf(0.5, 2.1, 0.15, 0.14)], [dome, '#e0507a', xf(-0.5, 1.95, 0.3, 0.14)]);
  inst(mergeParts(pear), place(60, { s0: 0.8, s1: 1.5, r: 1.2, min: 15, max: 70, big: true }), lit, 'mid');
  // Desert rocks: sandstone boulders and flat-topped stacks.
  const rock = mergeParts([[new THREE.IcosahedronGeometry(1, 0), '#b08460', xf(0, 0.45, 0, 1, 0.7, 0.85)]]);
  inst(rock, place(90, { s0: 0.5, s1: 1.6, r: 1.1, min: 15, max: 90 }), litFlat, 'small');
  const stack = mergeParts([[cyl(1.5, 2.0, 2.4, 9), '#a97c58', xf(0, 1.2, 0)], [cyl(1.1, 1.5, 2.2, 9), '#bd8e66', xf(0.2, 3.4, 0)], [cyl(1.3, 1.1, 0.6, 9), '#c99a70', xf(0.2, 4.7, 0)]]);
  inst(stack, place(16, { s0: 1, s1: 2.2, r: 2.2, min: 24, max: 130, big: true, near: 0.7 }), litFlat);
  const shrub = mergeParts([[dome, '#7b8a5a', xf(0, 0.3, 0, 0.9, 0.5, 0.9)], [dome, '#8d9a64', xf(0.5, 0.25, 0.2, 0.55, 0.35, 0.55)]]);
  inst(shrub, place(100, { s0: 0.8, s1: 1.6, r: 1, min: 14.5, max: 60 }), lit, 'mid');

  // Lantern posts beside the fence, every ~55 m, alternating sides; none at a gap in the fence.
  const spots = [];
  for (let d = 18, k = 0; d < track.length - 8; d += 55, k++) {
    const side = k % 2 ? -1 : 1, q = pointAt(track, d, side * (wallLat + 1.8));
    if (pathDistance(track, q.x, q.z) < 12) continue;
    spots.push({ x: q.x, z: q.z, yaw: q.h + (side > 0 ? 0 : Math.PI) });
  }
  const post = mergeParts([[cyl(0.11, 0.16, 3.6, 6), '#4a3320', xf(0, 1.8, 0)], [new THREE.BoxGeometry(0.1, 0.1, 1.1), '#4a3320', xf(0, 3.5, 0.5)], [cyl(0.02, 0.02, 0.4, 4), '#2a1c10', xf(0, 3.3, 1)],
    [new THREE.ConeGeometry(0.38, 0.28, 4), '#2a1c10', xf(0, 3.0, 1, 1, 1, 1, 0, 0.78, 0)]]);
  const lamp = new THREE.InstancedMesh(new THREE.BoxGeometry(0.46, 0.6, 0.46).translate(0, 2.55, 1), new THREE.MeshBasicMaterial({ color: '#ffc562' }), Math.max(1, spots.length));
  const meshPost = new THREE.InstancedMesh(post, lit, Math.max(1, spots.length));
  const pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2).translate(0, 0.1, 1.6),
    new THREE.MeshBasicMaterial({ map: tex.glowTexture(), color: '#ffa63a', transparent: true, opacity: L.day ? 0.25 : 0.6, depthWrite: false, blending: L.day ? THREE.NormalBlending : THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), Math.max(1, spots.length));
  const o = new THREE.Object3D(), glowPos = [];
  spots.forEach((q, i) => {
    o.position.set(q.x, -0.1, q.z);
    o.rotation.set(0, q.yaw, 0);
    o.updateMatrix();
    meshPost.setMatrixAt(i, o.matrix);
    lamp.setMatrixAt(i, o.matrix);
    pool.setMatrixAt(i, o.matrix);
    glowPos.push(q.x + Math.sin(q.yaw) * 1, 2.45, q.z + Math.cos(q.yaw) * 1);
  });
  for (const m of [meshPost, lamp, pool]) (m.count = spots.length, (m.instanceMatrix.needsUpdate = true));
  let halo = null;
  if (spots.length) {
    S.group.add(meshPost, lamp, pool);
    S.lowHide.push(pool);
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(glowPos, 3));
    halo = new THREE.PointsMaterial({ map: tex.glowTexture(), color: '#ffb347', size: 46, sizeAttenuation: false, transparent: true, depthWrite: false, blending: L.day ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: L.day ? 0.3 : 0.85 });
    S.group.add(new THREE.Points(hg, halo));
  }
  return (time) => halo && (halo.opacity = (L.day ? 0.3 : 0.8) + 0.12 * Math.sin(time * 5.3) * Math.sin(time * 2.1));
}


const SCENERY_Q = {
  high: { small: [1, 320], mid: [1, Infinity], big: [1, Infinity] },
  medium: { small: [0.5, 260], mid: [1, 700], big: [1, Infinity] },
  low: { small: [0, 0], mid: [0.5, 260], big: [0.75, 380] },
};

export function buildScenery(track) {
  const T = track.def.theme, hints = track.def.scenery ?? [], L = look(T);
  const rand = rng(7);
  const group = new THREE.Group(), sky = new THREE.Group(), far = new THREE.Group();
  const has = (t) => hints.some((h) => h.type === t);
  const fogColor = L.fog;
  let q = SCENERY_Q.high;

  sky.add(skyDome(T, L, has('sun')));
  if (L.stars) sky.add(stars(rand));
  let cloudRing = null;
  if (has('sun')) sky.add((cloudRing = clouds(rand)));
  if (has('moon')) {
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.moonTexture(), fog: false, depthWrite: false }));
    moon.position.set(-420, 330, 760).normalize().multiplyScalar(900);
    moon.scale.setScalar(330);
    sky.add(moon);
  }
  group.add(sky, far);

  // Far ground, so gaps between scenery are never empty. By day it is the savanna floor;
  // jungle and desert get their own.
  let floor, snap = 0;
  const ground = has('savanna') || has('jungle') || has('dunes') || has('cactus');
  if (ground) {
    const t = has('dunes') || has('cactus') ? tex.sandTexture(T.ground)
      : has('jungle') ? tex.groundTexture(T.ground, { lit: '170,235,120', dark: '8,50,22', bladeA: 'rgba(170,240,120,0.22)', bladeB: 'rgba(10,60,25,0.25)' }) : tex.groundTexture(T.ground), tile = 32;
    t.repeat.set(6144 / tile, 6144 / tile);
    snap = tile;
    // The floor is unlit, so a night floor is tinted to moonlight by hand.
    floor = new THREE.Mesh(new THREE.PlaneGeometry(6144, 6144).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, color: L.day ? '#ffffff' : '#dcdcf0' }));
    floor.position.y = -0.12;
    if (has('savanna')) far.add(hills(rand, L));
    else if (has('jungle')) far.add(hills(rand, L, ['#2f7a3a', '#3b8a40', '#2a6a35', '#46964a'], '#4d7a4a'));
  } else {
    floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.skyTop).multiplyScalar(0.5) }));
    floor.position.y = -70;
  }
  group.add(floor);
  const anims = [];
  let S = null;
  if (ground) {
    S = makeScatter(track, rand, group);
    const hint = (t) => hints.find((h) => h.type === t);
    S.block.push(...tunnelKeepOut(track));
    // A track with a tunnel pours its waterfall over the tunnel mouth instead (tunnels.js).
    if (hint('waterfall') && !(track.tunnels ?? []).length) anims.push(...waterfall(S, hint('waterfall'), group)); // first, so it reserves its ground
    if (hint('savanna')) savanna(S, hint('savanna'));
    if (hint('jungle')) jungle(S, hint('jungle'));
    if (hint('dunes')) far.add(dunes(S, hint('dunes'), rand, group, T, L));
    if (hint('cactus')) anims.push(cactus(S, hint('cactus'), rand, group, L));
  }

  let blink = null;
  const city = hints.find((h) => h.type === 'city');
  if (city) {
    const density = city.density ?? 1;
    const walls = new BoxBatch(), neon = new BoxBatch(), tips = [];
    const near = [];
    for (let i = 0; i < track.n; i += 3) near.push(track.px[i], track.pz[i]);
    let cx = 0, cz = 0;
    for (let i = 0; i < near.length; i += 2) (cx += near[i]), (cz += near[i + 1]);
    cx /= near.length / 2;
    cz /= near.length / 2;
    const tints = ['#a9b8ff', '#ffffff', '#ffc2ea', '#a6f3ff', '#c9b0ff'].map((c) => new THREE.Color(c));
    const accents = [T.glow, T.kerbA, '#ffd23a', '#7cff9b'].map((c) => new THREE.Color(c));
    const CELL = 34, R = 540;
    for (let gx = -R; gx < R; gx += CELL) for (let gz = -R; gz < R; gz += CELL) {
      if (rand() > 0.82 * density) continue;
      const x = cx + gx + (rand() - 0.5) * 8, z = cz + gz + (rand() - 0.5) * 8;
      let d2 = Infinity;
      for (let i = 0; i < near.length; i += 2) d2 = Math.min(d2, (x - near[i]) ** 2 + (z - near[i + 1]) ** 2);
      const d = Math.sqrt(d2);
      if (d < 30) continue;
      const w = 12 + rand() * 14, dp = 12 + rand() * 14, r = rand();
      // Close buildings stay below the deck; far ones tower for a skyline.
      const top = d < 90 ? -3 - r * 12 : -3 + r * r * Math.min(120, (d - 60) * 0.3);
      const c = tints[(rand() * tints.length) | 0].clone().multiplyScalar(0.7 + rand() * 0.5);
      walls.add(x, z, w, dp, -70, top, c);
      if (top > -8 && rand() < 0.5) neon.add(x, z, w + 0.6, dp + 0.6, top - 0.2, top + 0.45, accents[(rand() * accents.length) | 0], false, false);
      if (top > 28 && rand() < 0.7) tips.push(x, top + 6, z), neon.add(x, z, 0.5, 0.5, top, top + 6, new THREE.Color('#3a3f6a'), false);
    }
    const wm = new THREE.MeshBasicMaterial({ map: tex.windowTexture(), vertexColors: true });
    group.add(walls.mesh(wm), neon.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));
    if (tips.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(tips, 3));
      blink = new THREE.PointsMaterial({ color: '#ff3b4d', size: 6, sizeAttenuation: false, transparent: true, fog: false, map: tex.glowTexture(), depthWrite: false });
      group.add(new THREE.Points(g, blink));
    }
  }

  return {
    group, fogColor, fogNear: L.fogNear, fogFar: L.fogFar,
    // What each quality level keeps: [share of instances, draw distance in metres] per kind.
    setQuality(level) {
      q = SCENERY_Q[level] ?? SCENERY_Q.high;
      for (const m of S?.lowHide ?? []) m.visible = level !== 'low';
      cloudRing?.geometry.setDrawRange(0, level === 'low' ? 6 * 6 : Infinity); // half the clouds: less sky overdraw
      for (const c of S?.chunks ?? []) c.shown = -1;
    },
    update(camPos, time) {
      sky.position.copy(camPos);
      if (S) for (const c of S.chunks) {
        const [frac, R] = q[c.kind], dx = c.x - camPos.x, dz = c.z - camPos.z, lim = R + c.r;
        const n = frac > 0 && dx * dx + dz * dz < lim * lim ? Math.ceil(c.full * frac) : 0;
        if (n !== c.shown) (c.shown = n), (c.mesh.count = n), (c.mesh.visible = n > 0);
      }
      far.position.set(camPos.x, 0, camPos.z);
      floor.position.x = snap ? Math.round(camPos.x / snap) * snap : camPos.x;
      floor.position.z = snap ? Math.round(camPos.z / snap) * snap : camPos.z;
      if (cloudRing) cloudRing.rotation.y = time * 0.004;
      if (blink) blink.opacity = 0.55 + 0.45 * Math.sin(time * 3);
      for (const f of anims) f(time);
    },
    dispose() {
      group.traverse((m) => {
        m.geometry?.dispose();
        if (m.isInstancedMesh) m.dispose();
        for (const mt of [].concat(m.material ?? [])) (mt.map?.dispose(), mt.dispose());
      });
    },
  };
}
