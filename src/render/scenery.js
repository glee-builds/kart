// Sky, sun, clouds, the ground of each kind of course, moon, stars and distant scenery. Everything is
// merged or instanced into a few meshes. Unknown scenery types are ignored.
import * as THREE from 'three';
import { PHYS } from '../config.js';
import { pointAt } from '../sim/track.js';
import * as tex from './textures.js';
import { horizon, extras } from './worldscape.js';
import { rideKeepOut } from './rideMath.js';

const SKY_TINT = { sunset: '#ffd6ae', rain: '#aab8c4' }, CLOUD_TINT = { sunset: '#ffc4a4', rain: '#8a96a4' };

// Everything that differs between a day and a night track, with defaults.
// Tracks override any of it from their theme.
export function look(T) {
  const day = T.mood === 'day';
  return {
    day,
    verge: T.verge ?? T.ground,
    wood: T.wood ?? '#a8672f',
    fog: new THREE.Color(T.fog ?? new THREE.Color(T.skyBottom).lerp(new THREE.Color(T.skyTop), 0.15)),
    fogNear: T.fogNear ?? (day ? 140 : 90),
    fogFar: T.fogFar ?? (day ? 1000 : 700),
    skyLight: T.skyLight ?? (day ? '#cfe6ff' : '#a7b4ff'),
    groundLight: T.groundLight ?? (day ? '#e8c070' : '#4a2f78'),
    skyI: T.skyI ?? (day ? 0.8 : 1.5),
    sunColor: T.sunColor ?? (day ? '#fff0cc' : '#cfd9ff'),
    sunI: T.sunI ?? (day ? 1.25 : 2.1),
    fillColor: T.fillColor ?? (day ? '#ffc890' : '#ff7ad9'),
    fillI: T.fillI ?? (day ? 0.4 : 0.9),
    fillPos: day ? [50, 30, -60] : [50, 20, -60],
    sunDir: new THREE.Vector3(...(T.sunDir ?? (day ? [-0.5, 0.62, 0.6] : [-40, 80, 50]))).normalize(),
    stars: !day,
    horizonGlow: day ? 0 : 0.22,
  };
}

// Joins [geometry, colour, matrix] parts into one vertex-coloured geometry.
const SHADE_LOW = 0.7, SHADE_HIGH = 1.12;
export function mergeParts(parts) {
  const pos = [], nor = [], col = [], idx = [];
  for (const [g0, color, mat] of parts) {
    const g = g0.clone(), c = new THREE.Color(color), base = pos.length / 3;
    if (mat) g.applyMatrix4(mat);
    const p = g.attributes.position, n = g.attributes.normal;
    // Baked shading: each part is a little darker at its foot and lighter at its top, as if lit from the sky and
    // shaded by the ground. It gives flat-coloured shapes some depth at no cost per frame.
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const tall = y1 - y0;
    for (let i = 0; i < p.count; i++) {
      const f = tall > 0.25 ? SHADE_LOW + (SHADE_HIGH - SHADE_LOW) * ((p.getY(i) - y0) / tall) : 1;
      pos.push(p.getX(i), p.getY(i), p.getZ(i)), nor.push(n.getX(i), n.getY(i), n.getZ(i)), col.push(c.r * f, c.g * f, c.b * f);
    }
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

// Push each corner of a shape in or out a little, so a ball becomes a lumpy stone. Corners that share a
// place move together (the amount comes from the place itself), so no cracks open. Same result every time.
export function lumpy(geo, amt, seed = 1) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = Math.sin(Math.round(x * 50) * 12.9898 + Math.round(y * 50) * 78.233 + Math.round(z * 50) * 37.719 + seed * 4.1) * 43758.5453;
    const k = 1 + (n - Math.floor(n) - 0.5) * 2 * amt;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  geo.computeVertexNormals();
  return geo;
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
  seed = (seed + 0x6d2b79f5) | 0; // mulberry32: same scenery every time
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

function skyDome(T, L, sun) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(T.skyTop) }, bottom: { value: new THREE.Color(T.skyBottom) }, glow: { value: new THREE.Color(T.glow) },
      horizon: { value: L.horizonGlow }, sunDir: { value: L.sunDir }, sunAmt: { value: sun ? 1 : 0 }, paleAmt: { value: L.day ? 0.45 : 0.08 },
    },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, bottom, glow, sunDir; uniform float horizon, sunAmt, paleAmt; varying vec3 d;
      void main(){
        float h = max(d.y, 0.0);
        // Three stops, not two: the horizon colour gives way quickly to a pale tint of the sky colour, which then
        // deepens overhead. A straight blend of two unlike colours (warm horizon, blue sky) goes grey in the middle.
        vec3 pale = mix(top, vec3(1.0), paleAmt);
        vec3 c = mix(mix(bottom, pale, smoothstep(0.0, 0.2, h)), top, smoothstep(0.08, 0.75, h));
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
function clouds(rand, color = '#ffffff') {
  const pos = [], uv = [], idx = [], o = new THREE.Object3D(), q = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < 16; i++) {
    const az = (i / 16) * Math.PI * 2 + rand() * 0.4, el = 0.08 + rand() * 0.42, sc = 150 + rand() * 190;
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
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex.cloudTexture(), color, fog: false, depthWrite: false, transparent: true, side: THREE.DoubleSide }));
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
  // A second, taller ridge far behind the hills. The haze turns it pale, so the land reads as layers fading
  // into the distance in place of one line of hills against the sky.
  // Its own number sequence, so nothing placed after the hills moves.
  let seed = 7;
  const far = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2 + far() * 0.15, r = 860 + far() * 70, w = 150 + far() * 170;
    parts.push([dome, hillCols[(far() * 4) | 0], xf(Math.sin(a) * r, -4, Math.cos(a) * r, w, 70 + far() * 90, w * 0.7, 0, far() * 3, 0)]);
  }
  return new THREE.Mesh(mergeParts(parts), new THREE.MeshBasicMaterial({ vertexColors: true }));
}

// Distance from (x, z) to the nearest secret path (the short lead from the road, the
// straight part and the curve back onto the road), or Infinity when the track has none.
export function pathDistance(track, x, z) {
  let best = Infinity;
  for (const c of track.cuts ?? []) {
    const e0 = pointAt(track, c.from, c.side * (track.half + 0.5)), pts = [[e0.x, e0.z], [c.ax, c.az], ...c.bend.filter((p, i) => i % 4 === 0 || i === c.bend.length - 1)];
    for (let k = 1; k < pts.length; k++) {
      const [ax, az] = pts[k - 1], [bx, bz] = pts[k];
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
  for (const c of track.cuts ?? []) for (const [s0, ex, ez, dx, dz] of [[c.from, c.ax, c.az, Math.sin(c.h), Math.cos(c.h)], [c.join, c.bx, c.bz, -Math.sin(c.h), -Math.cos(c.h)]]) {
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
      if (S.shore && !S.shore(x, z, r)) continue; // nothing stands in the sea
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
// `models` (the ?look=rich test) swaps in Blender-made geometry. Placement is the same either way: the
// seeded random numbers are used by place() only, in the same order.
function savanna(S, hint, models) {
  const { place, inst } = S;
  S.density = hint.density ?? 1;
  const lit = lambert(), litFlat = models ? lambert() : flatLambert(); // the models are smooth

  // Flat-topped acacia: a flared, bent trunk that forks into three boughs, each holding a stack of flat
  // leaf pads, with a few small pads hanging lower.
  const dome = domeG(), cyl = cylG, BARK = '#6e4a2c', BARK2 = '#7c5533';
  const ac = [
    [cyl(0.42, 0.75, 0.7, 8), BARK, xf(0, 0.35, 0)],
    [cyl(0.26, 0.42, 2.4, 8), BARK, xf(0.1, 1.85, 0, 1, 1, 1, 0, 0, 0.08)],
    [cyl(0.2, 0.27, 1.6, 7), BARK2, xf(0.32, 3.7, 0, 1, 1, 1, 0, 0, 0.2)],
  ];
  for (const [a, tilt, len, px, py, pz, r] of [[0.3, 0.85, 3.0, 1.9, 5.5, 0.6, 3.4], [2.5, 0.8, 2.8, -1.5, 5.7, 1.1, 3.0], [4.4, 0.7, 2.6, -0.3, 5.9, -1.8, 3.1]]) {
    ac.push([cyl(0.09, 0.19, len, 6), BARK2, xf(0.45 + Math.sin(a) * 0.9, 4.9, Math.cos(a) * 0.9, 1, 1, 1, Math.cos(a) * tilt, 0, -Math.sin(a) * tilt)]);
    ac.push([dome, '#5f9634', xf(px, py, pz, r, 0.5, r)], [dome, '#79ad3c', xf(px + 0.3, py + 0.32, pz - 0.2, r * 0.74, 0.42, r * 0.74)], [dome, '#93c447', xf(px - 0.2, py + 0.6, pz + 0.3, r * 0.44, 0.32, r * 0.44)]);
  }
  ac.push([dome, '#86b940', xf(0.2, 6.5, 0, 2.6, 0.55, 2.6)], [dome, '#557f2e', xf(3.6, 4.7, 1.6, 1.3, 0.34, 1.3)], [dome, '#557f2e', xf(-3.0, 4.9, -1.0, 1.1, 0.3, 1.1)]);
  inst(models?.acacia ?? mergeParts(ac), place(80, { s0: 0.9, s1: 1.5, r: 4.4, min: 17, max: 120, big: true, near: 0.6 }), lit, 'big');

  // Baobab: a fat, bulging bottle trunk with root buttresses, knots, forked branches and tufty crowns.
  const BAO = '#a58763', BAO2 = '#97795a', BAO3 = '#b39670';
  const bao = [[cyl(2.5, 3.1, 2.2, 12), BAO2, xf(0, 1.1, 0)], [cyl(2.2, 2.5, 3.2, 12), BAO, xf(0, 3.8, 0)], [cyl(1.75, 2.2, 3.2, 12), BAO, xf(0, 7.0, 0)],
    [cyl(2.0, 1.75, 1.6, 12), BAO3, xf(0, 9.4, 0)], [dome, BAO3, xf(0, 10.1, 0, 2.0, 0.9, 2.0)], [dome, BAO2, xf(1.9, 4.6, 0.9, 0.55, 0.7, 0.4)], [dome, BAO2, xf(-1.6, 6.4, -1.1, 0.45, 0.6, 0.4)]];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + 0.4;
    bao.push([cyl(0.5, 1.0, 2.4, 6), BAO2, xf(Math.sin(a) * 2.6, 0.9, Math.cos(a) * 2.6, 1, 1, 1, Math.cos(a) * -0.5, 0, Math.sin(a) * 0.5)]);
  }
  for (let i = 0; i < 7; i++) {
    const a = i * 0.898, t = 0.75 + (i % 3) * 0.12, len = 3.2 + (i % 2) * 0.9, sx = Math.sin(a), cz = Math.cos(a), ex = sx * (1.1 + len * 0.62), ez = cz * (1.1 + len * 0.62), ey = 10.4 + len * 0.62;
    bao.push([cyl(0.16, 0.5, len, 6), BAO2, xf(sx * (1.1 + len * 0.31), 10.4 + len * 0.31, cz * (1.1 + len * 0.31), 1, 1, 1, cz * t, 0, -sx * t)]);
    bao.push([cyl(0.07, 0.16, 1.5, 5), BAO2, xf(ex + cz * 0.4, ey + 0.4, ez - sx * 0.4, 1, 1, 1, cz * t - sx * 0.7, 0, -sx * t - cz * 0.7)]);
    bao.push([dome, '#6a9a3a', xf(ex, ey + 0.5, ez, 1.7, 0.8, 1.7)], [dome, '#86b94a', xf(ex + 0.3, ey + 0.95, ez + 0.2, 1.1, 0.6, 1.1)]);
  }
  inst(models?.baobab ?? mergeParts(bao), place(16, { s0: 0.9, s1: 1.5, r: 4.4, min: 28, max: 150, big: true, near: 0.6 }), lit, 'big');

  // Rocks: a lumpy main stone with a smaller one leaning on it and a pebble. Boulders add a flat cap and moss.
  const stone = (seed) => lumpy(new THREE.IcosahedronGeometry(1, 1), 0.2, seed);
  const pebble = (seed) => lumpy(new THREE.IcosahedronGeometry(1, 0), 0.2, seed); // the small ones need fewer faces
  const rockGeo = mergeParts([[stone(1), '#a89c88', xf(0, 0.45, 0, 1, 0.7, 0.85)], [pebble(2), '#978a76', xf(0.85, 0.28, 0.35, 0.5, 0.42, 0.55, 0, 0.8, 0.2)], [pebble(3), '#b5a994', xf(-0.6, 0.14, 0.7, 0.26, 0.2, 0.3)]]);
  const boulder = mergeParts([[stone(4), '#a39783', xf(0, 0.5, 0, 1, 0.8, 0.9)], [stone(5), '#b3a791', xf(0.15, 1.05, -0.1, 0.72, 0.42, 0.68, 0, 1.1, 0.12)], [stone(6), '#8f8370', xf(-0.95, 0.3, 0.3, 0.5, 0.45, 0.5)],
    [stone(7), '#9a8e7a', xf(0.8, 0.22, 0.75, 0.36, 0.3, 0.4)], [dome, '#7f9a46', xf(0.1, 1.28, -0.1, 0.5, 0.16, 0.46)]]);
  inst(models?.rock_a ?? rockGeo, place(110, { s0: 0.5, s1: 1.5, r: 1.1, min: 15, max: 90 }), litFlat, 'small');
  inst(models?.rock_b ?? boulder, place(20, { s0: 2.4, s1: 4.4, r: 1.1, min: 20, max: 130, big: true, near: 0.7 }), litFlat);

  // Termite mounds: a lumpy main spire, side spires and a skirt of loose earth.
  const mound = mergeParts([[lumpy(domeG(9, 6), 0.14, 8), '#b86f45', xf(0, 0, 0, 1.3, 2.1, 1.3)], [lumpy(domeG(8, 5), 0.16, 9), '#c47a4e', xf(0.2, 1.7, 0.05, 0.62, 1.15, 0.62)],
    [lumpy(domeG(8, 5), 0.16, 10), '#b0653c', xf(-1.25, 0, 0.45, 0.62, 1.0, 0.62)], [lumpy(domeG(8, 5), 0.16, 11), '#bd7448', xf(0.9, 0, -0.9, 0.5, 0.75, 0.5)], [dome, '#a86038', xf(0, -0.05, 0, 2.2, 0.22, 2.2)]]);
  inst(models?.mound ?? mound, place(12, { s0: 0.6, s1: 1.1, r: 1.5, min: 17, max: 70, big: true }), litFlat, 'mid');

  // Bushes: a clump of leafy blobs in three greens, with a few small blossoms.
  const bushP = [[dome, '#5f8f34', xf(0, 0.4, 0, 1.1, 0.75, 1.1)], [dome, '#7cae42', xf(0.8, 0.32, 0.3, 0.72, 0.55, 0.72)], [dome, '#6a9a38', xf(-0.7, 0.3, 0.45, 0.66, 0.5, 0.66)],
    [dome, '#8cbd4a', xf(0.1, 0.72, -0.15, 0.68, 0.5, 0.68)], [dome, '#567f2e', xf(-0.2, 0.25, -0.85, 0.6, 0.42, 0.6)]];
  for (const [x, y, z, c] of [[0.5, 1.0, 0.2, '#ffd65a'], [-0.35, 1.08, -0.3, '#ff8f6a'], [0.95, 0.72, 0.55, '#ffd65a'], [-0.85, 0.68, 0.6, '#fff1c2'], [0.1, 0.62, 0.95, '#ff8f6a']]) bushP.push([domeG(6, 4), c, xf(x, y, z, 0.13)]);
  inst(models?.bush ?? mergeParts(bushP), place(90, { s0: 0.8, s1: 1.7, r: 1.1, min: 16, max: 80 }), lit, 'mid');

  // Tall grass tufts: a few thin blades fanned out. Many near the fence, bigger ones further out.
  const blade = new THREE.ConeGeometry(0.06, 1, 3, 1, true).translate(0, 0.5, 0), tuft = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.3, lean = 0.12 + (i % 3) * 0.12, h = 0.6 + (i % 2) * 0.35;
    tuft.push([blade, i % 2 ? '#d4b252' : '#bd9a3e', xf(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12, 1, h, 1, Math.cos(a) * lean, 0, -Math.sin(a) * lean)]);
  }
  const tuftGeo = models?.tuft ?? mergeParts(tuft), tuftMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: models ? THREE.DoubleSide : THREE.FrontSide });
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

// A palm: a curved trunk and a crown of drooping fronds, with a bunch of nuts.
function palmGeo() {
  const cyl = cylG;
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
  return mergeParts(palm);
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
  inst(palmGeo(), place(80, { s0: 0.85, s1: 1.35, r: 2.4, min: 15.5, max: 60, big: true, near: 0.8, pad: 2 }), lit, 'big');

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
  const crest = ground.clone().lerp(new THREE.Color('#ffffff'), L.day ? 0.4 : 0.15).lerp(moon, L.day ? 0 : 0.2), foot = ground.clone().multiplyScalar(L.day ? 0.85 : 0.62).lerp(moon, L.day ? 0 : 0.2);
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
  S.inst(geo, list, new THREE.MeshBasicMaterial({ vertexColors: true, color: L.day ? '#ffffff' : '#a4a2d2' })); // unlit, like the floor it sits on
  return far;
}

// A tall two-armed cactus in the two greens of G.
function saguaroGeo(G) {
  const cyl = cylG, dome = domeG(8, 5);
  const arm = (x, y, dir, len, up, c) => [[cyl(0.26, 0.26, len, 7), c, xf(x + dir * len / 2, y, 0, 1, 1, 1, 0, 0, Math.PI / 2)], [cyl(0.26, 0.26, up, 7), c, xf(x + dir * len, y + up / 2, 0)], [dome, c, xf(x + dir * len, y + up, 0, 0.26)]];
  const sag = [[cyl(0.42, 0.5, 5.6, 8), G[0], xf(0, 2.8, 0)], [dome, G[0], xf(0, 5.6, 0, 0.42)],
    ...arm(0, 2.4, 1, 1.2, 1.8, G[1]), ...arm(0, 3.4, -1, 1.1, 1.4, G[1])];
  return mergeParts(sag);
}

// Cacti and desert rocks, with lantern posts beside the road for warm light.
function cactus(S, hint, rand, group, L) {
  const { place, inst, track, wallLat } = S;
  S.density = hint.density ?? 1;
  const lit = lambert(), litFlat = flatLambert(), cyl = cylG, dome = domeG(8, 5);
  const G = L.day ? ['#4f8a4a', '#62a35a'] : ['#477f58', '#5a9a68'];
  inst(saguaroGeo(G), place(70, { s0: 0.8, s1: 1.5, r: 1.6, min: 15, max: 90, big: true, near: 0.7 }), lit);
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


// Turns things that have a face toward the nearest bit of road.
function faceRoad(track, list) {
  for (const p of list) {
    let best = Infinity;
    for (let i = 0; i < track.n; i += 4) {
      const d = (track.px[i] - p.x) ** 2 + (track.pz[i] - p.z) ** 2;
      if (d < best) (best = d, (p.yaw = Math.atan2(track.px[i] - p.x, track.pz[i] - p.z)));
    }
    p.lean = 0;
  }
  return list;
}

// Coast: palms, beach umbrellas, shells and starfish, sandcastles, beach balls and dune grass.
function coast(S, hint) {
  const { place, inst, track } = S;
  S.density = hint.density ?? 1;
  const lit = lambert(), litFlat = flatLambert(), dome = domeG(8, 5), cyl = cylG, ico = new THREE.IcosahedronGeometry(1, 0);
  inst(palmGeo(), place(130, { s0: 0.85, s1: 1.4, r: 2.4, min: 15.5, max: 85, big: true, near: 0.85, pad: 2 }), lit, 'big');

  // Beach umbrellas: a pole, a striped canopy and a towel beside it. Two-sided: the canopy is seen from below too.
  const cloth = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  for (const stripe of ['#ff5a5f', '#2fa8ff']) {
    const u = [[cyl(0.08, 0.08, 3.2, 5), '#f4ecd8', xf(0, 1.6, 0)], [dome, '#ffd23f', xf(0, 3.55, 0, 0.14)], [new THREE.BoxGeometry(1.5, 0.08, 2.6), stripe, xf(1.5, 0.12, 0.3, 1, 1, 1, 0, 0.35, 0)], [new THREE.BoxGeometry(1.52, 0.09, 0.4), '#ffffff', xf(1.5, 0.12, 0.3, 1, 1, 1, 0, 0.35, 0)]];
    for (let i = 0; i < 8; i++) u.push([new THREE.ConeGeometry(2.1, 0.9, 1, 1, true, (i * Math.PI) / 4, Math.PI / 4), i % 2 ? '#ffffff' : stripe, xf(0, 3.05, 0)]);
    inst(mergeParts(u), place(24, { s0: 0.85, s1: 1.25, r: 2.4, min: 16, max: 55, big: true }), cloth, 'big');
  }

  // Shells (a fan of ridges) and starfish.
  const shell = [];
  for (let i = 0; i < 5; i++) {
    const a = (i - 2) * 0.42;
    shell.push([dome, i % 2 ? '#ffd9c4' : '#ffb8a0', xf(Math.sin(a) * 0.42, 0.14, Math.cos(a) * 0.42, 0.15, 0.13, 0.46, 0, a, 0)]);
  }
  inst(mergeParts(shell), place(90, { s0: 0.8, s1: 1.7, r: 0.7, min: 14.5, max: 40 }), lit, 'small');
  const star = [[dome, '#ff8a3a', xf(0, 0.14, 0, 0.26, 0.16, 0.26)]];
  for (let i = 0; i < 5; i++) {
    const a = i * 1.2566;
    star.push([new THREE.ConeGeometry(0.18, 0.7, 5), '#ff8a3a', xf(Math.sin(a) * 0.42, 0.14, Math.cos(a) * 0.42, 1, 1, 0.55, Math.PI / 2, 0, -a)]);
  }
  inst(mergeParts(star), place(70, { s0: 0.8, s1: 1.6, r: 0.8, min: 14.5, max: 42 }), lit, 'small');

  // Sandcastles with little flags.
  const castle = [[new THREE.BoxGeometry(2.2, 0.9, 2.2), '#e8c27c', xf(0, 0.45, 0)]];
  for (const [x, z] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1], [0, 0]]) {
    const h = x || z ? 1.6 : 2.4;
    castle.push([cyl(0.42, 0.5, h, 8), '#f0cc88', xf(x, h / 2, z)], [new THREE.ConeGeometry(0.55, 0.7, 8), '#dba860', xf(x, h + 0.35, z)]);
  }
  castle.push([cyl(0.03, 0.03, 0.9, 4), '#7a5a3a', xf(0, 3.5, 0)], [new THREE.BoxGeometry(0.6, 0.36, 0.04), '#ff4f6a', xf(0.3, 3.75, 0)]);
  inst(mergeParts(castle), place(14, { s0: 0.7, s1: 1.3, r: 1.7, min: 16, max: 55, big: true }), litFlat, 'mid');

  // Beach balls.
  const ball = [];
  for (let i = 0; i < 6; i++) ball.push([new THREE.SphereGeometry(0.6, 3, 6, (i * Math.PI) / 3, Math.PI / 3), ['#ff4f4f', '#ffffff', '#2fa8ff', '#ffffff', '#ffd23f', '#ffffff'][i], xf(0, 0.6, 0)]);
  inst(mergeParts(ball), place(26, { s0: 0.8, s1: 1.4, r: 0.6, min: 15, max: 40 }), lit, 'small');

  // Smooth shore rocks and tufts of dune grass.
  const rock = mergeParts([[ico, '#b09c88', xf(0, 0.4, 0, 1, 0.65, 0.85)], [ico, '#c4b29c', xf(0.9, 0.2, 0.3, 0.5, 0.35, 0.5)]]);
  inst(rock, faceRoad(track, place(60, { s0: 0.6, s1: 2.2, r: 1.3, min: 16, max: 100, big: true, near: 0.7 })), litFlat, 'mid');
  const blade = new THREE.ConeGeometry(0.06, 1, 3, 1, true).translate(0, 0.5, 0), tuft = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.3, lean = 0.14 + (i % 3) * 0.14;
    tuft.push([blade, i % 2 ? '#a8c25a' : '#7fa64a', xf(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12, 1, 0.6 + (i % 2) * 0.35, 1, Math.cos(a) * lean, 0, -Math.sin(a) * lean)]);
  }
  inst(mergeParts(tuft), place(520, { s0: 0.8, s1: 1.8, r: 0.3, min: 14.5, max: 60, pow: 1.6 }), lambert(), 'small');
}

// A snow-topped pine: a short trunk, three tiers of needles and a cap of snow on each.
function pineGeo() {
  const parts = [[cylG(0.35, 0.55, 2.4, 6), '#6b4a30', xf(0, 1.2, 0)]];
  for (const [r, y, h] of [[3.2, 3.6, 3.6], [2.5, 5.7, 3.2], [1.7, 7.7, 2.8]]) {
    parts.push([new THREE.ConeGeometry(r, h, 8), '#2f6e58', xf(0, y, 0)], [new THREE.ConeGeometry(r * 0.56, h * 0.56, 8), '#ffffff', xf(0, y + h * 0.235, 0)]);
  }
  return mergeParts(parts);
}

// Snow: pines, snow figures with scarves and hats, soft drifts, snowy rocks and berry bushes.
function snow(S, hint) {
  const { place, inst, track } = S;
  S.density = hint.density ?? 1;
  const lit = lambert(), litFlat = flatLambert(), dome = domeG(10, 6), cyl = cylG, ico = new THREE.IcosahedronGeometry(1, 0);
  const pine = pineGeo();
  inst(pine, place(170, { s0: 0.85, s1: 1.4, r: 2.8, min: 16, max: 95, big: true, near: 0.8, pad: 2 }), lit, 'big');
  inst(pine, place(120, { s0: 0.5, s1: 0.85, r: 2.8, min: 18, max: 140, big: true, near: 0.6 }), lit, 'mid');

  // Snow figures: three balls, a carrot nose, a scarf, a hat and stick arms; they look at the road.
  const man = [
    [dome, '#ffffff', xf(0, 0.9, 0, 1.15, 1.0, 1.15)], [dome, '#f6fbff', xf(0, 2.3, 0, 0.82)], [dome, '#ffffff', xf(0, 3.4, 0, 0.6)],
    [new THREE.TorusGeometry(0.56, 0.17, 6, 14).rotateX(Math.PI / 2), '#ff4f5e', xf(0, 2.95, 0)], [new THREE.BoxGeometry(0.3, 0.9, 0.12), '#ff4f5e', xf(0.3, 2.5, 0.74, 1, 1, 1, -0.2, 0, 0.12)],
    [new THREE.ConeGeometry(0.13, 0.6, 6), '#ff8a1f', xf(0, 3.38, 0.82, 1, 1, 1, Math.PI / 2)],
    [cyl(0.62, 0.62, 0.1, 10), '#3a4a7a', xf(0, 3.86, 0)], [cyl(0.4, 0.42, 0.7, 10), '#3a4a7a', xf(0, 4.22, 0)], [cyl(0.43, 0.43, 0.16, 10), '#ffd23f', xf(0, 4.0, 0)],
  ];
  for (const x of [-0.2, 0.2]) man.push([dome, '#1c1c24', xf(x, 3.56, 0.54, 0.09)]);
  for (const y of [2.05, 2.45]) man.push([dome, '#1c1c24', xf(0, y, 0.8, 0.09)]);
  for (const s of [-1, 1]) man.push([cyl(0.07, 0.09, 1.5, 5), '#6b4a30', xf(s * 1.25, 2.65, 0, 1, 1, 1, 0, 0, s * -1.0)]);
  inst(mergeParts(man), faceRoad(track, place(26, { s0: 0.8, s1: 1.25, r: 1.5, min: 15.5, max: 42, big: true })), lit, 'big');

  // Soft drifts.
  const drift = mergeParts([[dome, '#f4f9ff', xf(0, 0, 0, 1.7, 0.55, 1.1)], [dome, '#ffffff', xf(1.1, 0, 0.3, 1.0, 0.4, 0.8)], [dome, '#e4f0ff', xf(-1.2, 0, -0.2, 0.9, 0.3, 0.7)]]);
  inst(drift, place(190, { s0: 0.6, s1: 1.9, r: 1.6, min: 15, max: 80, pow: 1.4 }), lit, 'mid');

  // Grey rocks with snow on top.
  const rock = mergeParts([[ico, '#8a9ab0', xf(0, 0.5, 0, 1, 0.75, 0.85)], [dome, '#ffffff', xf(0, 0.98, 0, 0.82, 0.3, 0.7)]]);
  inst(rock, place(70, { s0: 0.7, s1: 2.6, r: 1.1, min: 16, max: 100, big: true, near: 0.7 }), litFlat, 'mid');

  // Little bushes with red berries, frosted on top.
  const small = domeG(7, 4), bush = [[small, '#3f7a62', xf(0, 0.4, 0, 0.9, 0.65, 0.9)], [small, '#ffffff', xf(0, 0.86, 0, 0.62, 0.24, 0.62)]];
  for (let i = 0; i < 5; i++) bush.push([ico, '#ff4a56', xf(Math.sin(i * 1.3) * 0.8, 0.5 + (i % 2) * 0.2, Math.cos(i * 1.3) * 0.8, 0.14)]);
  inst(mergeParts(bush), place(220, { s0: 0.7, s1: 1.4, r: 0.9, min: 14.5, max: 55, pow: 1.5 }), lit, 'small');
}

// Canyon: red mesas and spires, boulders, dry bushes, a few cacti and tufts of dry grass.
function canyon(S, hint, L) {
  const { place, inst } = S;
  S.density = hint.density ?? 1;
  const lit = lambert(), litFlat = flatLambert(), dome = domeG(8, 5), cyl = cylG, ico = new THREE.IcosahedronGeometry(1, 0);

  // Mesas: banded, flat-topped rock.
  const mesa = mergeParts([
    [cyl(5.2, 6.4, 3, 9), '#b8502c', xf(0, 1.5, 0)], [cyl(4.6, 5.2, 2.4, 9), '#e08048', xf(0, 4.2, 0)], [cyl(4.4, 4.6, 1.2, 9), '#f0a866', xf(0, 6.0, 0)],
    [cyl(3.8, 4.4, 3, 9), '#c25a32', xf(0, 8.1, 0)], [cyl(4.2, 3.8, 0.8, 9), '#e8915a', xf(0, 10.0, 0)],
  ]);
  inst(mesa, place(26, { s0: 0.8, s1: 2.2, r: 6, min: 30, max: 170, big: true, near: 0.65 }), litFlat, 'big');
  const spire = mergeParts([
    [cyl(1.2, 1.9, 3, 7), '#b44c2a', xf(0, 1.5, 0)], [cyl(0.8, 1.2, 2.8, 7), '#d97442', xf(0.15, 4.4, 0)], [cyl(0.55, 0.8, 2, 7), '#c25a32', xf(0.1, 6.8, 0)],
    [cyl(1.2, 0.9, 0.9, 7), '#eda062', xf(0.1, 8.2, 0)],
  ]);
  inst(spire, place(40, { s0: 0.7, s1: 1.6, r: 2, min: 19, max: 110, big: true, near: 0.8 }), litFlat, 'big');

  // Boulders, small and piled.
  const rock = mergeParts([[ico, '#c4603a', xf(0, 0.45, 0, 1, 0.75, 0.85)]]);
  inst(rock, place(150, { s0: 0.45, s1: 1.4, r: 1.1, min: 14.8, max: 85 }), litFlat, 'small');
  const pile = mergeParts([[ico, '#b4522e', xf(0, 0.9, 0, 1.6, 1.2, 1.4)], [ico, '#d4764a', xf(1.5, 0.5, 0.4, 0.9, 0.75, 0.9, 0, 1, 0)], [ico, '#e08a56', xf(0.2, 2.3, 0.1, 0.9, 0.7, 0.85, 0.3, 2, 0)]]);
  inst(pile, place(46, { s0: 0.8, s1: 2, r: 2.2, min: 18, max: 120, big: true, near: 0.7 }), litFlat, 'mid');

  // Dry bushes: bare forked twigs around a tan middle.
  const bush = [[dome, '#b08a4a', xf(0, 0.35, 0, 0.6, 0.45, 0.6)]];
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7, lean = 0.45 + (i % 3) * 0.25;
    bush.push([cyl(0.015, 0.05, 1.3, 4, true).translate(0, 0.65, 0), i % 2 ? '#8a6238' : '#a87c48', xf(0, 0.15, 0, 1, 1, 1, Math.cos(a) * lean, 0, -Math.sin(a) * lean)]);
  }
  inst(mergeParts(bush), place(190, { s0: 0.7, s1: 1.6, r: 0.9, min: 14.5, max: 60, pow: 1.5 }), lit, 'mid');

  // A few cacti.
  inst(saguaroGeo(L.day ? ['#4f8a4a', '#62a35a'] : ['#477f58', '#5a9a68']), place(36, { s0: 0.7, s1: 1.3, r: 1.6, min: 15.5, max: 75, big: true, near: 0.8 }), lit, 'big');

  const blade = new THREE.ConeGeometry(0.06, 1, 3, 1, true).translate(0, 0.5, 0), tuft = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.3, lean = 0.14 + (i % 3) * 0.14;
    tuft.push([blade, i % 2 ? '#d8a852' : '#b88038', xf(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12, 1, 0.5 + (i % 2) * 0.3, 1, Math.cos(a) * lean, 0, -Math.sin(a) * lean)]);
  }
  inst(mergeParts(tuft), place(440, { s0: 0.8, s1: 1.7, r: 0.3, min: 14.5, max: 55, pow: 1.6 }), lambert(), 'small');
}

// The sea around a coast track: an oval shore well outside the road, then water out to the horizon.
// Returns the mesh and a test for whether something of radius r at (x, z) stands on dry land.
function sea(track) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < track.n; i++) {
    x0 = Math.min(x0, track.px[i]); x1 = Math.max(x1, track.px[i]);
    z0 = Math.min(z0, track.pz[i]); z1 = Math.max(z1, track.pz[i]);
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ex = Math.max(1, (x1 - x0) / 2), ez = Math.max(1, (z1 - z0) / 2);
  let k = 0;
  for (let i = 0; i < track.n; i++) k = Math.max(k, Math.hypot((track.px[i] - cx) / ex, (track.pz[i] - cz) / ez));
  const A = ex * k + 75, B = ez * k + 75;
  const N = 96, bands = [[0, '#ffffff', 1], [5, '#e8fffa', 1], [6, '#6fe0d4', 1], [45, '#2cc0cc', 0.6], [180, '#1e96c8', 0], [2600, '#1a78b4', 0]];
  const pos = [], nor = [], col = [], idx = [], c = new THREE.Color();
  bands.forEach(([d, color, wavy], j) => {
    c.set(color);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI * 2, w = d + wavy * 5 * Math.sin(a * 11);
      pos.push(cx + Math.cos(a) * (A + w), 0, cz + Math.sin(a) * (B + w));
      nor.push(0, 1, 0);
      col.push(c.r, c.g, c.b);
    }
    if (j) for (let i = 0; i < N; i++) {
      const p = (j - 1) * (N + 1) + i, q = j * (N + 1) + i;
      idx.push(p, q + 1, q, p, p + 1, q + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  mesh.position.y = -0.07;
  mesh.frustumCulled = false;
  return { mesh, dry: (x, z, r) => Math.hypot((x - cx) / (A - r - 8), (z - cz) / (B - r - 8)) < 1 };
}

// Sand, snow and red earth for the floor of the newer kinds.
const FLOOR_PAL = {
  coast: undefined,
  snow: { lit: '255,255,255', dark: '150,180,230', rippleA: 'rgba(255,255,255,0.5)', rippleB: 'rgba(130,165,220,0.2)' },
  canyon: { lit: '255,200,140', dark: '120,40,20', rippleA: 'rgba(255,215,170,0.22)', rippleB: 'rgba(110,35,20,0.2)' },
};

const SCENERY_Q = {
  high: { small: [1, 320], mid: [1, Infinity], big: [1, Infinity] },
  medium: { small: [0.5, 260], mid: [1, 700], big: [1, Infinity] },
  low: { small: [0, 0], mid: [0.5, 260], big: [0.75, 380] },
};

export function buildScenery(track, lib) {
  const T = track.def.theme, hints = track.def.scenery ?? [], L = look(T);
  const rand = rng(7);
  const group = new THREE.Group(), sky = new THREE.Group(), far = new THREE.Group();
  const has = (t) => hints.some((h) => h.type === t);
  const fogColor = L.fog;
  let q = SCENERY_Q.high;

  sky.add(skyDome(T, L, has('sun')));
  if (L.stars) sky.add(stars(rand));
  let cloudRing = null;
  // A sky laid over the track (sunset, rain, night on a day track) tints what is unlit: clouds, floor, hills.
  const tint = SKY_TINT[track.def.sky] ? new THREE.Color(SKY_TINT[track.def.sky]) : null;
  if (has('sun')) sky.add((cloudRing = clouds(rand, !L.day ? '#6c72b4' : tint ? CLOUD_TINT[track.def.sky] : '#ffffff')));
  if (!L.day && (has('moon') || has('sun'))) { // night over a day track gets the moon too
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.moonTexture(), fog: false, depthWrite: false }));
    moon.position.set(-420, 330, 760).normalize().multiplyScalar(900);
    moon.scale.setScalar(330);
    sky.add(moon);
  }
  group.add(sky, far);

  // Far ground, so gaps between scenery are never empty. By day it is the savanna floor;
  // jungle and desert get their own.
  let floor, snap = 0;
  const newer = has('coast') ? 'coast' : has('snow') ? 'snow' : has('canyon') ? 'canyon' : null;
  const ground = newer || has('savanna') || has('jungle') || has('dunes') || has('cactus');
  if (ground) {
    const t = newer ? tex.sandTexture(T.ground, FLOOR_PAL[newer])
      : has('dunes') || has('cactus') ? tex.sandTexture(T.ground)
      : has('jungle') ? tex.groundTexture(T.ground, { lit: '170,235,120', dark: '8,50,22', bladeA: 'rgba(170,240,120,0.22)', bladeB: 'rgba(10,60,25,0.25)' }) : tex.groundTexture(T.ground), tile = 32;
    t.repeat.set(6144 / tile, 6144 / tile);
    snap = tile;
    // The floor is unlit, so a night floor is tinted to moonlight by hand.
    floor = new THREE.Mesh(new THREE.PlaneGeometry(6144, 6144).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, color: L.day ? '#ffffff' : '#a4a2d2' }));
    floor.position.y = -0.12;
    // Broad patches in world space (so they stay put as the floor follows the camera): one extra texture read.
    const patch = tex.patchTexture();
    floor.material.onBeforeCompile = (sh) => {
      sh.uniforms.groundPatch = { value: patch };
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPatch;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPatch = (modelMatrix * vec4(position, 1.0)).xz / 260.0;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D groundPatch; varying vec2 vPatch;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= 0.5 + 1.07 * sqrt(texture2D(groundPatch, vPatch).g);');
    };
    if (newer === 'snow') far.add(hills(rand, L, ['#dcebfb', '#eef6ff', '#c9def5', '#e4f0fc'], '#b8d0ee'));
    else if (has('savanna')) far.add(hills(rand, L));
    else if (has('jungle')) far.add(hills(rand, L, ['#2f7a3a', '#3b8a40', '#2a6a35', '#46964a'], '#4d7a4a'));
  } else {
    floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.skyTop).multiplyScalar(0.5) }));
    floor.position.y = -70;
  }
  group.add(floor);
  if (tint) floor.material.color.multiply(tint);
  let water = null;
  const anims = [];
  let S = null;
  if (ground) {
    S = makeScatter(track, rand, group);
    if (newer === 'coast') {
      water = sea(track);
      S.shore = water.dry;
      if (tint) water.mesh.material.color.multiply(tint);
      if (!L.day) water.mesh.material.color.multiply(new THREE.Color('#6a70b8'));
      group.add(water.mesh);
    }
    const hint = (t) => hints.find((h) => h.type === t);
    S.block.push(...tunnelKeepOut(track), ...rideKeepOut(track));
    // The start: grandstands and the crowd stand there.
    for (const side of [1, -1]) for (const d of [-14, 2, 18, 34]) { const p = pointAt(track, (d + track.length) % track.length, side * (S.wallLat + 10)); S.block.push({ x: p.x, z: p.z, r: 14 }); }
    // A track with a tunnel pours its waterfall over the tunnel mouth instead (tunnels.js).
    if (hint('waterfall') && !(track.tunnels ?? []).length) anims.push(...waterfall(S, hint('waterfall'), group)); // first, so it reserves its ground
    if (hint('savanna')) savanna(S, hint('savanna'), lib?.scenery);
    if (hint('jungle')) jungle(S, hint('jungle'));
    if (hint('dunes')) far.add(dunes(S, hint('dunes'), rand, group, T, L));
    if (hint('cactus')) anims.push(cactus(S, hint('cactus'), rand, group, L));
    if (hint('coast')) coast(S, hint('coast'));
    if (hint('snow')) snow(S, hint('snow'));
    if (hint('canyon')) canyon(S, hint('canyon'), L);
    const kind = newer ? newer : hint('jungle') ? 'jungle' : hint('dunes') || hint('cactus') ? 'dunes' : 'savanna';
    extras(kind, S, T, L, rand);
    far.add(horizon(kind, T, L, rand));
  }
  if (tint) far.traverse((m) => m.material?.color?.multiply(tint)); // hills and the horizon are unlit
  // The newer kinds are pale or bright, so under a night sky their unlit far shapes are dimmed by hand.
  if (newer && !L.day) far.traverse((m) => m.material?.color?.multiply(new THREE.Color('#6a6aa8')));

  return {
    group, fogColor, fogNear: L.fogNear, fogFar: L.fogFar,
    // What each quality level keeps: [share of instances, draw distance in metres] per kind.
    setQuality(level) {
      q = SCENERY_Q[level] ?? SCENERY_Q.high;
      for (const m of S?.lowHide ?? []) m.visible = level !== 'low';
      cloudRing?.geometry.setDrawRange(0, level === 'low' ? 8 * 6 : Infinity); // half the clouds: less sky overdraw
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
