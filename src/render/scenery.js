// Sky, sun, clouds, savanna, moon, stars and the distant city. Everything is
// merged or instanced into a few meshes. Unknown scenery types are ignored.
import * as THREE from 'three';
import { PHYS } from '../config.js';
import { pointAt } from '../sim/track.js';
import * as tex from './textures.js';

// Everything that differs between a day and a night track, with defaults.
// Tracks override any of it from their theme.
export function look(T) {
  const day = T.mood === 'day';
  return {
    day,
    barrier: T.barrier ?? (day ? 'wood' : 'neon'),
    verge: T.verge ?? (day ? T.ground : null), // null: rooftop deck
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

// A ring of puffy clouds, built as sprites that share one material.
function clouds(rand) {
  const g = new THREE.Group(), mat = new THREE.SpriteMaterial({ map: tex.cloudTexture(), fog: false, depthWrite: false, transparent: true });
  for (let i = 0; i < 12; i++) {
    const az = (i / 12) * Math.PI * 2 + rand() * 0.4, el = 0.1 + rand() * 0.38, sc = 120 + rand() * 150;
    const s = new THREE.Sprite(mat);
    s.position.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(880);
    s.scale.set(sc * 2, sc, 1);
    g.add(s);
  }
  return g;
}

// Low rolling hills and a few flat-topped mesas, merged into one mesh.
// They sit far out and are mostly hidden by haze, so they read as soft shapes.
function hills(rand, L) {
  const parts = [], dome = new THREE.SphereGeometry(1, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2), mesa = new THREE.CylinderGeometry(0.72, 1, 1, 9);
  const hillCols = ['#a9a85a', '#b8a35a', '#9aa862', '#c2a964'];
  for (let i = 0; i < 44; i++) {
    const a = (i / 44) * Math.PI * 2 + rand() * 0.1, r = 650 + rand() * 120, w = 90 + rand() * 150;
    const big = rand() < 0.2;
    parts.push([big ? mesa : dome, big ? '#c9895a' : hillCols[(rand() * 4) | 0],
      xf(Math.sin(a) * r, big ? 14 : -2, Math.cos(a) * r, w * (big ? 0.55 : 1), big ? 30 + rand() * 26 : 20 + rand() * 40, w * (big ? 0.55 : 0.8), 0, rand() * 3, 0)]);
  }
  return new THREE.Mesh(mergeParts(parts), new THREE.MeshBasicMaterial({ vertexColors: true }));
}

// Savanna: acacias, baobabs, rocks, grass, bushes and termite mounds, placed with
// the seeded random so it is the same every time. Never on the road or inside the fence.
function savanna(track, hint, rand, group) {
  const wallLat = track.half + PHYS.wallMargin, density = hint.density ?? 1, Y = -0.1;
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

  const big = []; // trees, boulders, mounds: keep them apart
  // Where to try: beside the road (offset grows with rand^pow, so it is dense near the fence) or out in the open.
  const spot = (near, offMin, offMax, pow, far) => {
    if (rand() < near) {
      const p = pointAt(track, rand() * track.length, (rand() < 0.5 ? -1 : 1) * (offMin + Math.pow(rand(), pow) * (offMax - offMin)));
      return [p.x, p.z];
    }
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * far;
    return [mx + Math.sin(a) * r, mz + Math.cos(a) * r];
  };
  const place = (count, o) => {
    const out = [];
    for (let tries = 0, n = Math.round(count * density); out.length < n && tries < n * 12; tries++) {
      const sc = o.s0 + rand() * (o.s1 - o.s0), r = o.r * sc, [x, z] = spot(o.near ?? 1, o.min, o.max, o.pow ?? 1.5, o.far ?? 450);
      if (away(x, z) < wallLat + 1 + r) continue;
      if (o.big && big.some((b) => (b.x - x) ** 2 + (b.z - z) ** 2 < (b.r + r) ** 2)) continue;
      if (o.big) big.push({ x, z, r });
      out.push({ x, z, sc, yaw: rand() * 6.28, tint: 0.88 + rand() * 0.24, lean: (rand() - 0.5) * 0.12 });
    }
    return out;
  };
  const inst = (geo, list, mat) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length), c = new THREE.Color();
    list.forEach((p, i) => {
      _o.position.set(p.x, Y, p.z);
      _o.rotation.set(p.lean, p.yaw, 0);
      _o.scale.setScalar(p.sc);
      _o.updateMatrix();
      m.setMatrixAt(i, _o.matrix);
      m.setColorAt(i, c.setScalar(p.tint));
    });
    m.instanceMatrix.needsUpdate = true;
    group.add(m);
  };
  const lit = new THREE.MeshLambertMaterial({ vertexColors: true });
  const litFlat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

  // Flat-topped acacia: a bent trunk and two layered, flat canopies.
  const dome = new THREE.SphereGeometry(1, 10, 6), cyl = (a, b, h, n = 6) => new THREE.CylinderGeometry(a, b, h, n);
  const acacia = mergeParts([
    [cyl(0.2, 0.42, 4.4), '#6e4a2c', xf(0, 2.2, 0, 1, 1, 1, 0, 0, 0.1)],
    [cyl(0.14, 0.24, 2.6), '#6e4a2c', xf(1.1, 4.6, 0, 1, 1, 1, 0, 0, -0.75)],
    [dome, '#6fa43a', xf(0, 6, 0, 4.6, 0.85, 4.6)],
    [dome, '#86b940', xf(0.2, 6.5, 0.1, 3.3, 0.65, 3.3)],
    [dome, '#5f9634', xf(2.7, 5.2, 0.5, 1.8, 0.45, 1.8)],
  ]);
  inst(acacia, place(80, { s0: 0.9, s1: 1.5, r: 4.4, min: 17, max: 120, big: true, near: 0.6 }), lit);

  // Baobab: a fat bottle trunk, stubby branches and tufty crowns.
  const bao = [[cyl(1.6, 2.7, 9, 10), '#a58763', xf(0, 4.5, 0)], [cyl(2.1, 1.6, 2.5, 10), '#a58763', xf(0, 9.6, 0)]];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05, tx = Math.sin(a) * 2.6, tz = Math.cos(a) * 2.6;
    bao.push([cyl(0.2, 0.45, 3.4), '#97795a', xf(tx * 0.5, 11.2, tz * 0.5, 1, 1, 1, Math.cos(a) * 0.85, 0, -Math.sin(a) * 0.85)]);
    bao.push([dome, '#79ab42', xf(tx * 1.5, 12.7, tz * 1.5, 1.9, 0.9, 1.9)]);
  }
  inst(mergeParts(bao), place(16, { s0: 0.9, s1: 1.5, r: 4.4, min: 28, max: 150, big: true, near: 0.6 }), lit);

  // Rocks and bigger boulders, in warm greys.
  const rockGeo = mergeParts([[new THREE.IcosahedronGeometry(1, 0), '#a89c88', xf(0, 0.45, 0, 1, 0.7, 0.85)]]);
  inst(rockGeo, place(110, { s0: 0.5, s1: 1.5, r: 1.1, min: 15, max: 90 }), litFlat);
  inst(rockGeo, place(20, { s0: 2.4, s1: 4.4, r: 1.1, min: 20, max: 130, big: true, near: 0.7 }), litFlat);

  // Termite mounds: two stacked, lumpy cones.
  const mound = mergeParts([[dome, '#b86f45', xf(0, 0, 0, 1.4, 1.7, 1.4)], [dome, '#c47a4e', xf(0.15, 1.5, 0, 0.7, 0.9, 0.7)], [dome, '#b0653c', xf(-1.4, 0, 0.5, 0.6, 0.6, 0.6)]]);
  inst(mound, place(12, { s0: 0.6, s1: 1.1, r: 1.5, min: 17, max: 70, big: true }), litFlat);

  // Bushes: squashed green blobs.
  const bush = mergeParts([[dome, '#6a9a38', xf(0, 0.45, 0, 1.1, 0.7, 1.1)], [dome, '#7cae42', xf(0.8, 0.35, 0.3, 0.7, 0.5, 0.7)]]);
  inst(bush, place(90, { s0: 0.8, s1: 1.7, r: 1.1, min: 16, max: 80 }), lit);

  // Tall grass tufts: a few thin blades fanned out. Many near the fence, bigger ones further out.
  const blade = new THREE.ConeGeometry(0.06, 1, 3).translate(0, 0.5, 0), tuft = [];
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + 0.3, lean = 0.12 + (i % 3) * 0.12, h = 0.6 + (i % 2) * 0.35;
    tuft.push([blade, i % 2 ? '#d4b252' : '#bd9a3e', xf(Math.sin(a) * 0.12, 0, Math.cos(a) * 0.12, 1, h, 1, Math.cos(a) * lean, 0, -Math.sin(a) * lean)]);
  }
  const tuftGeo = mergeParts(tuft), tuftMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  inst(tuftGeo, place(800, { s0: 0.8, s1: 1.5, r: 0.3, min: 14.5, max: 46, pow: 1.8 }), tuftMat);
  inst(tuftGeo, place(420, { s0: 1.5, s1: 2.5, r: 0.3, min: 30, max: 150, pow: 1, near: 0.5 }), tuftMat);
}

export function buildScenery(track) {
  const T = track.def.theme, hints = track.def.scenery ?? [], L = look(T);
  const rand = rng(7);
  const group = new THREE.Group(), sky = new THREE.Group(), far = new THREE.Group();
  const has = (t) => hints.some((h) => h.type === t);
  const fogColor = L.fog;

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

  // Far ground, so gaps between scenery are never empty. By day it is the savanna floor.
  let floor, snap = 0;
  if (has('savanna')) {
    const t = tex.groundTexture(T.ground), tile = 32;
    t.repeat.set(6144 / tile, 6144 / tile);
    snap = tile;
    floor = new THREE.Mesh(new THREE.PlaneGeometry(6144, 6144).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t }));
    floor.position.y = -0.12;
    far.add(hills(rand, L));
  } else {
    floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.skyTop).multiplyScalar(0.5) }));
    floor.position.y = -70;
  }
  group.add(floor);
  if (has('savanna')) savanna(track, hints.find((h) => h.type === 'savanna'), rand, group);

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
    update(camPos, time) {
      sky.position.copy(camPos);
      far.position.set(camPos.x, 0, camPos.z);
      floor.position.x = snap ? Math.round(camPos.x / snap) * snap : camPos.x;
      floor.position.z = snap ? Math.round(camPos.z / snap) * snap : camPos.z;
      if (cloudRing) cloudRing.rotation.y = time * 0.004;
      if (blink) blink.opacity = 0.55 + 0.45 * Math.sin(time * 3);
    },
    dispose() {
      group.traverse((m) => {
        m.geometry?.dispose();
        for (const mt of [].concat(m.material ?? [])) (mt.map?.dispose(), mt.dispose());
      });
    },
  };
}
