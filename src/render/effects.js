// Small visual pieces: shadows, bubble, comet glow and trail, name tags,
// item boxes and puddles. Geometry and materials are shared wherever possible.
import * as THREE from 'three';
import * as tex from './textures.js';

let shared = null;
function assets() {
  if (shared) return shared;
  const glow = tex.glowTexture();
  const blob = (rgb, a0, a1) => tex.canvasTexture(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    r.addColorStop(0, `rgba(${rgb},${a0})`);
    r.addColorStop(0.65, `rgba(${rgb},${a1})`);
    r.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  const blobShadow = blob('0,0,0', 0.65, 0.35), dayShadow = blob('40,20,5', 0.85, 0.55);
  const puddle = tex.canvasTexture(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    r.addColorStop(0, '#9be0ff');
    r.addColorStop(0.7, '#2f8cff');
    r.addColorStop(0.92, '#1c58d6');
    r.addColorStop(1, 'rgba(28,88,214,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(255,255,255,0.75)'; // glossy highlight
    g.beginPath();
    g.ellipse(46, 44, 20, 8, -0.6, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(84, 84, 10, 4, -0.6, 0, 7);
    g.fill();
  });
  shared = {
    glow, blobShadow, dayShadow,
    shadowGeo: new THREE.PlaneGeometry(2.8, 3.6).rotateX(-Math.PI / 2),
    shadowMat: new THREE.MeshBasicMaterial({ map: blobShadow, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }),
    bubbleGeo: new THREE.SphereGeometry(1.95, 20, 14),
    bubbleMat: new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.FrontSide,
      vertexShader: 'varying vec3 n, v; void main(){ n = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position,1.0); v = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: `varying vec3 n, v;
        void main(){
          float f = pow(1.0 - abs(dot(normalize(n), normalize(v))), 2.2);
          vec3 c = mix(vec3(0.55,0.9,1.0), vec3(1.0,0.7,0.95), n.y * 0.5 + 0.5);
          gl_FragColor = vec4(c, 0.1 + 0.7 * f);
        }`,
    }),
    cometGlowMat: new THREE.SpriteMaterial({ map: glow, color: '#9fe8ff', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    trailMat: new THREE.PointsMaterial({ map: glow, size: 1.0, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
    puddleMat: new THREE.MeshBasicMaterial({ map: puddle, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 }),
    gemGeo: new THREE.OctahedronGeometry(0.85, 0).scale(1, 1.3, 1),
    gemMat: new THREE.MeshLambertMaterial({ color: '#ff5ad2', emissive: '#c0208f', emissiveIntensity: 0.8, flatShading: true, transparent: true, opacity: 0.78 }),
    edgeMat: new THREE.LineBasicMaterial({ color: '#ffe6fb' }),
    sparkMat: new THREE.MeshBasicMaterial({ color: '#fff7c2' }),
    ringGeo: new THREE.TorusGeometry(1.15, 0.045, 6, 28),
    ringMat: new THREE.MeshBasicMaterial({ color: '#7cf3ff' }),
    boxGlowMat: new THREE.SpriteMaterial({ map: glow, color: '#ff7be0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }),
    padMat: new THREE.MeshBasicMaterial({ map: glow, color: '#ff7be0', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 }),
  };
  shared.gemEdges = new THREE.EdgesGeometry(shared.gemGeo);
  shared.trailRgb = [0.4, 0.85, 1];
  shared.padGeo = new THREE.PlaneGeometry(4.5, 4.5).rotateX(-Math.PI / 2);
  return shared;
}

// Night glows add light; on a bright day they would wash out, so switch them to
// normal blending with deeper colours and a stronger shadow.
export function setTheme(L) {
  const a = assets(), blend = L.day ? THREE.NormalBlending : THREE.AdditiveBlending;
  const set = (m, o) => (Object.assign(m, o), (m.needsUpdate = true));
  a.shadowMat.map = L.day ? a.dayShadow : a.blobShadow;
  a.shadowMat.needsUpdate = true;
  set(a.cometGlowMat, { blending: blend, opacity: L.day ? 0.55 : 1 });
  a.cometGlowMat.color.set(L.day ? '#3aa8ff' : '#9fe8ff');
  set(a.trailMat, { blending: blend });
  a.trailRgb = L.day ? [0.15, 0.5, 1] : [0.4, 0.85, 1];
  set(a.gemMat, { opacity: L.day ? 1 : 0.78, transparent: !L.day });
  a.gemMat.color.set(L.day ? '#ff3fa6' : '#ff5ad2');
  a.gemMat.emissive.set(L.day ? '#d01a80' : '#c0208f');
  a.ringMat.color.set(L.day ? '#1fa8f0' : '#7cf3ff');
  set(a.boxGlowMat, { blending: blend });
  set(a.padMat, { blending: blend });
  a.boxGlowMat.color.set(L.day ? '#ff5cc0' : '#ff7be0');
  a.padMat.color.set(L.day ? '#ff5cc0' : '#ff7be0');
  a.padMat.opacity = L.day ? 0.5 : 0.55;
  a.boxGlowMat.userData.base = L.day ? 0.45 : 1;
}
// Scale for the gem halo's pulsing opacity (set by setTheme).
export const haloBase = () => assets().boxGlowMat.userData.base ?? 1;

export const makeShadow = () => {
  const a = assets(), m = new THREE.Mesh(a.shadowGeo, a.shadowMat);
  m.position.y = 0.05;
  m.renderOrder = 3;
  return m;
};

// Dust and leaves: one pool of soft round points for the whole scene. Each has a
// colour, a size-fixed sprite and a fading alpha; `emit` reuses the oldest slot.
export function makeDust(scene) {
  const N = 120, pos = new Float32Array(N * 3), col = new Float32Array(N * 4), vel = new Float32Array(N * 3), life = new Float32Array(N), span = new Float32Array(N), grow = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const mat = new THREE.PointsMaterial({ map: assets().glow, size: 1.5, vertexColors: true, transparent: true, depthWrite: false, sizeAttenuation: true });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  const c = new THREE.Color();
  let next = 0;
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -50;
  return {
    emit(x, y, z, vx, vy, vz, color, secs = 0.8) {
      const i = next;
      next = (next + 1) % N;
      pos.set([x, y, z], i * 3);
      vel.set([vx, vy, vz], i * 3);
      c.set(color);
      col.set([c.r, c.g, c.b, 0.8], i * 4);
      life[i] = span[i] = secs;
    },
    update(dt) {
      for (let i = 0; i < N; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        const k = Math.max(0, life[i] / span[i]);
        vel[i * 3 + 1] -= 2.2 * dt; // a gentle fall
        for (let a = 0; a < 3; a++) pos[i * 3 + a] += vel[i * 3 + a] * dt;
        if (pos[i * 3 + 1] < 0.1) (pos[i * 3 + 1] = 0.1), (vel[i * 3 + 1] = 0);
        col[i * 4 + 3] = k * 0.8;
        if (life[i] <= 0) pos[i * 3 + 1] = -50;
      }
      g.attributes.position.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
    },
    dispose() {
      scene.remove(pts);
      g.dispose();
      mat.dispose();
    },
  };
}

export const makeBubble = () => {
  const m = new THREE.Mesh(assets().bubbleGeo, assets().bubbleMat);
  m.position.y = 0.95;
  m.renderOrder = 6;
  m.visible = false;
  return m;
};

// A glow around the kart plus a fading trail left in world space (so the
// trail lives in the scene, not in the kart's group).
export function makeComet(scene, root) {
  const a = assets(), N = 24;
  const glow = new THREE.Sprite(a.cometGlowMat);
  glow.scale.setScalar(5.5);
  glow.position.y = 0.9;
  glow.visible = false;
  root.add(glow);
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 4), age = new Float32Array(N).fill(9);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 4)); // rgb + fade
  const pts = new THREE.Points(g, a.trailMat);
  pts.frustumCulled = false;
  scene.add(pts);
  let head = 0, acc = 0;
  return {
    update(dt, x, z, on) {
      glow.visible = on;
      if (on) glow.scale.setScalar(5 + Math.sin(performance.now() * 0.02) * 0.5);
      acc += dt;
      for (let i = 0; i < N; i++) age[i] += dt;
      if (on && acc > 0.025) {
        acc = 0;
        head = (head + 1) % N;
        pos.set([x, 0.9, z], head * 3);
        age[head] = 0;
      }
      for (let i = 0; i < N; i++) {
        const f = Math.max(0, 1 - age[i] / 0.5);
        col.set([a.trailRgb[0], a.trailRgb[1], a.trailRgb[2], f], i * 4);
      }
      g.attributes.color.needsUpdate = g.attributes.position.needsUpdate = true;
    },
    dispose() { scene.remove(pts); g.dispose(); },
  };
}

const tags = new Map();
export function makeTag(name, color) {
  const key = name + color;
  if (!tags.has(key)) tags.set(key, new THREE.SpriteMaterial({ map: tex.nameTexture(name, color), depthWrite: false, transparent: true }));
  const s = new THREE.Sprite(tags.get(key));
  s.scale.set(3.2, 0.8, 1);
  s.center.set(0.5, 0);
  s.renderOrder = 8;
  return s;
}

// Floating crystal with a spark inside and a ring that orbits it.
export function makeBox() {
  const a = assets(), g = new THREE.Group(), inner = new THREE.Group();
  inner.add(new THREE.Mesh(a.gemGeo, a.gemMat), new THREE.LineSegments(a.gemEdges, a.edgeMat), new THREE.Mesh(new THREE.OctahedronGeometry(0.3, 0), a.sparkMat));
  const ring = new THREE.Mesh(a.ringGeo, a.ringMat);
  ring.rotation.x = Math.PI / 2.4;
  const halo = new THREE.Sprite(a.boxGlowMat);
  halo.scale.setScalar(3.4);
  const pad = new THREE.Mesh(a.padGeo, a.padMat);
  pad.position.y = 0.06;
  g.add(inner, ring, halo, pad);
  g.userData = { inner, ring, halo, pad, sc: 0, vel: 0 };
  return g;
}

// A glossy blob; its outline is jittered a little differently per id.
export function makePuddle(seed) {
  const a = assets(), geo = new THREE.CircleGeometry(1, 22).rotateX(-Math.PI / 2);
  const p = geo.attributes.position;
  for (let i = 1; i < p.count; i++) {
    const j = (i - 1) % 22, w = 1 + 0.13 * Math.sin((j + seed) * 2.3) + 0.08 * Math.sin((j + seed) * 5.1);
    p.setX(i, p.getX(i) * w);
    p.setZ(i, p.getZ(i) * w);
  }
  const m = new THREE.Mesh(geo, a.puddleMat);
  m.position.y = 0.06;
  m.renderOrder = 2;
  m.rotation.y = seed;
  m.userData = { age: 0, own: true };
  return m;
}

// ================================================================ props
// Held items, rain clouds and moving hazards. Every prop is one merged
// vertex-coloured mesh (or one Points object), so each costs a single draw call.
let propShared = null;
function props() {
  if (propShared) return propShared;
  const dot = (draw) => tex.canvasTexture(64, 64, draw);
  const beeTex = dot((g) => {
    g.fillStyle = 'rgba(255,255,255,0.9)'; // wings
    g.beginPath(); g.ellipse(22, 20, 12, 7, -0.5, 0, 7); g.ellipse(42, 20, 12, 7, 0.5, 0, 7); g.fill();
    g.fillStyle = '#ffd21f'; // body, with black stripes and a black head
    g.beginPath(); g.ellipse(32, 38, 17, 15, 0, 0, 7); g.fill();
    g.save(); g.clip();
    g.fillStyle = '#1d1a14';
    g.fillRect(20, 30, 6, 30); g.fillRect(34, 30, 6, 30);
    g.restore();
    g.strokeStyle = '#1d1a14'; g.lineWidth = 3;
    g.beginPath(); g.ellipse(32, 38, 17, 15, 0, 0, 7); g.stroke();
  });
  const dropTex = dot((g) => {
    g.fillStyle = '#3a8ff0';
    g.beginPath(); g.moveTo(32, 6); g.bezierCurveTo(46, 28, 52, 38, 32, 58); g.bezierCurveTo(12, 38, 18, 28, 32, 6); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(26, 40, 4, 7, 0.3, 0, 7); g.fill();
  });
  const melonTex = tex.canvasTexture(128, 64, (g) => {
    g.fillStyle = '#3fae45'; g.fillRect(0, 0, 128, 64);
    g.fillStyle = '#1f6b34';
    for (let x = 0; x < 128; x += 16) {
      g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 8, 20, x + 8, 44, x, 64); g.lineTo(x + 7, 64); g.bezierCurveTo(x + 14, 44, x + 14, 20, x + 7, 0); g.fill();
    }
  });
  melonTex.wrapS = THREE.RepeatWrapping;
  propShared = {
    beeTex, dropTex, melonTex,
    mat: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#3a3a3a' }),
    melonMat: new THREE.MeshLambertMaterial({ map: melonTex, emissive: '#1a3a1a' }),
    melonGeo: new THREE.SphereGeometry(0.9, 16, 12),
    beeMat: new THREE.PointsMaterial({ map: beeTex, size: 0.55, alphaTest: 0.3, transparent: true, depthWrite: false }),
    dropMat: new THREE.PointsMaterial({ map: dropTex, size: 0.45, alphaTest: 0.3, transparent: true, depthWrite: false }),
    smallShadowMat: null,
  };
  return propShared;
}

// Merge [geometry, colour, matrix?] parts into one vertex-coloured geometry.
function merged(parts) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, color, m] of parts) {
    const g = (geo.index ? geo.toNonIndexed() : geo.clone());
    if (m) g.applyMatrix4(m);
    c.set(color);
    pos.push(...g.attributes.position.array);
    nor.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const T = (x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx) => new THREE.Matrix4().makeScale(sx, sy, sz).setPosition(x, y, z);
const toZ = (geo) => geo.rotateX(Math.PI / 2); // a cone's tip (+y) now points to +z
const propGeos = {};
const propGeo = (key, build) => (propGeos[key] ??= build());

function rocketGeo(body, nose, fin) {
  return merged([
    [new THREE.CylinderGeometry(0.2, 0.2, 0.9, 10).rotateX(Math.PI / 2), body],
    [toZ(new THREE.ConeGeometry(0.2, 0.45, 10)).translate(0, 0, 0.67), nose],
    [new THREE.BoxGeometry(0.62, 0.05, 0.3), fin, T(0, 0, -0.38)],
    [new THREE.BoxGeometry(0.05, 0.5, 0.3), fin, T(0, 0, -0.38)],
    [new THREE.CylinderGeometry(0.14, 0.17, 0.12, 8).rotateX(Math.PI / 2), '#444', T(0, 0, -0.5)],
  ]);
}

// ---- held items: item id -> builder returning an Object3D (one entry per item).
// userData.tick(t) may animate it. Models are about 0.9 m long at scale 1.
// Turn a rocket side-on and tip its nose up, so it reads from behind the kart.
const profile = (m, sc) => {
  const g = new THREE.Group();
  m.rotation.set(-0.5, 0, 0);
  g.rotation.y = 1.25;
  g.scale.setScalar(sc);
  g.add(m);
  return g;
};
const HELD = {
  boost: () => profile(new THREE.Mesh(propGeo('boost', () => rocketGeo("#f4f1ea", "#ee3b3b", "#ee3b3b")), props().mat), 1.3),
  mega: () => {
    const m = new THREE.Mesh(propGeo('mega', () => rocketGeo('#ffb11f', '#e2231f', '#e2231f')), props().mat);
    return profile(m, 1.75);
  },
  bubble: () => {
    const m = new THREE.Mesh(assets().bubbleGeo, assets().bubbleMat);
    m.scale.setScalar(0.3);
    m.renderOrder = 6;
    return m;
  },
  puddle: () => new THREE.Mesh(propGeo('drop', () => merged([
    [new THREE.SphereGeometry(0.38, 12, 10), '#3a8cf0', T(0, 0, 0, 0.8)],
    [new THREE.ConeGeometry(0.33, 0.7, 12), '#3a8cf0', T(0, 0.4, 0, 0.8)],
    [new THREE.SphereGeometry(0.1, 6, 5), '#d8f2ff', T(-0.14, 0.05, 0.3)],
  ])), props().mat),
  melon: () => {
    const m = new THREE.Mesh(props().melonGeo, props().melonMat);
    m.scale.setScalar(0.45);
    m.userData.tick = (t) => (m.rotation.y = t * 1.5);
    return m;
  },
  bees: () => {
    const b = makeBees(5, 0.55);
    b.userData.tick = (t) => b.userData.buzz(t);
    return b;
  },
  cloud: () => {
    const g = new THREE.Group();
    g.add(makeRainCloud(0.55));
    return g;
  },
  comet: () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(propGeo('comet', () => merged([
      [new THREE.IcosahedronGeometry(0.3, 0), '#bfefff'],
      [toZ(new THREE.ConeGeometry(0.26, 1.0, 8)).rotateY(Math.PI).translate(0, 0, -0.55), '#4fb6ff'],
      [toZ(new THREE.ConeGeometry(0.14, 0.9, 6)).rotateY(Math.PI).translate(0.2, 0.1, -0.65), '#9fe8ff'],
      [toZ(new THREE.ConeGeometry(0.14, 0.9, 6)).rotateY(Math.PI).translate(-0.2, -0.1, -0.65), '#9fe8ff'],
    ])), props().mat));
    const s = new THREE.Sprite(assets().cometGlowMat);
    s.scale.setScalar(1.6);
    g.add(s);
    return g;
  },
};
export const heldKinds = () => Object.keys(HELD);

// A holder trailing behind and above the kart; call update(itemId|null, t, dt).
export function makeHolder() {
  const root = new THREE.Group(), built = new Map();
  root.position.set(0, 1.4, -2.7);
  root.visible = false;
  let cur = null, sc = 0;
  return {
    root,
    update(id, t, dt) {
      if (id !== cur) {
        for (const o of built.values()) o.visible = false;
        cur = id;
        if (id && HELD[id]) {
          if (!built.has(id)) (built.set(id, HELD[id]()), root.add(built.get(id)));
          built.get(id).visible = true;
        }
      }
      sc += ((id && HELD[id] ? 1 : 0) - sc) * Math.min(1, dt * 12);
      root.visible = sc > 0.03;
      root.scale.setScalar(Math.max(0.01, sc) * 1.25);
      root.position.y = 1.4 + Math.sin(t * 5) * 0.12;
      root.rotation.z = Math.sin(t * 3.1) * 0.12;
      const o = id && built.get(id);
      if (o?.userData.tick) o.userData.tick(t);
    },
    dispose() { for (const o of built.values()) o.traverse((m) => m.userData.own && m.geometry.dispose()); },
  };
}

// ---- bees: one Points object, n dots circling a point.
function makeBees(n, radius) {
  const pos = new Float32Array(n * 3), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const p = new THREE.Points(g, props().beeMat);
  p.frustumCulled = false;
  p.renderOrder = 7;
  p.userData.own = true;
  p.userData.buzz = (t, seed = 0) => {
    for (let i = 0; i < n; i++) {
      const a = t * (3 + i * 0.7) + i * 2.4 + seed, b = t * (4.3 + i * 0.5) + i * 1.3;
      pos[i * 3] = Math.cos(a) * radius * (0.6 + 0.4 * Math.sin(b * 0.7));
      pos[i * 3 + 1] = Math.sin(b) * radius * 0.45;
      pos[i * 3 + 2] = Math.sin(a) * radius * (0.6 + 0.4 * Math.cos(b * 0.9));
    }
    g.attributes.position.needsUpdate = true;
  };
  p.userData.buzz(0);
  return p;
}

// ---- rain cloud: a merged grey puffy mesh; with drops, a falling Points object.
function makeRainCloud(size, drops = 0) {
  const g = new THREE.Group();
  const cloud = new THREE.Mesh(propGeo('cloud', () => merged([
    [new THREE.SphereGeometry(0.5, 10, 8), '#9aa3ad', T(0, 0, 0, 1.3, 0.8, 1)],
    [new THREE.SphereGeometry(0.42, 10, 8), '#aab2bb', T(-0.6, -0.05, 0.05, 1, 0.8, 1)],
    [new THREE.SphereGeometry(0.46, 10, 8), '#aab2bb', T(0.62, -0.02, -0.05, 1, 0.8, 1)],
    [new THREE.SphereGeometry(0.4, 10, 8), '#b9c0c8', T(0.1, 0.3, 0, 1)],
    [new THREE.SphereGeometry(0.36, 10, 8), '#808992', T(0, -0.22, 0.1, 1.6, 0.5, 1)],
  ])), props().mat);
  cloud.scale.setScalar(size);
  g.add(cloud);
  if (drops) {
    const pos = new Float32Array(drops * 3), geo = new THREE.BufferGeometry(), seed = [];
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    for (let i = 0; i < drops; i++) seed.push([(Math.random() - 0.5) * 1.5 * size, Math.random(), (Math.random() - 0.5) * 0.7 * size]);
    const pts = new THREE.Points(geo, props().dropMat);
    pts.frustumCulled = false;
    pts.renderOrder = 7;
    g.userData.fall = (t) => {
      for (let i = 0; i < drops; i++) {
        const f = (seed[i][1] + t * 0.9) % 1;
        pos.set([seed[i][0], -0.3 - f * 1.5, seed[i][2]], i * 3);
      }
      geo.attributes.position.needsUpdate = true;
    };
    g.add(pts);
  }
  return g;
}

// Little grey cloud with falling drops, floated above a slowed kart.
export function makeSlowCloud() {
  const g = makeRainCloud(0.9, 7);
  g.position.y = 3.1;
  g.visible = false;
  g.userData.sc = 0;
  return g;
}
export function updateSlowCloud(c, on, t, dt) {
  const u = c.userData;
  u.sc += ((on ? 1 : 0) - u.sc) * Math.min(1, dt * 8);
  c.visible = u.sc > 0.03;
  if (!c.visible) return;
  c.scale.setScalar(u.sc);
  c.position.y = 3.1 + Math.sin(t * 2.6) * 0.1;
  u.fall(t);
}

// ---- hazards: type -> { make(seed), update(mesh, h, dt, t) } (puddle lives here too).
// A hazard mesh gets userData.vx/vz (estimated speed) and userData.age.
const MELON_R = 0.9;
export const HAZARD_VISUALS = {
  puddle: {
    make: (seed) => makePuddle(seed),
    update(m, h, dt, t) {
      const grow = Math.min(1, m.userData.age * 5);
      m.scale.setScalar(2.2 * (1 - (1 - grow) ** 2) * (1 + 0.025 * Math.sin(t * 3 + h.x)));
    },
  },
  melon: {
    make() {
      const g = new THREE.Group(), ball = new THREE.Mesh(props().melonGeo, props().melonMat);
      ball.position.y = MELON_R;
      const sh = new THREE.Mesh(assets().shadowGeo, assets().shadowMat);
      sh.position.y = 0.05;
      sh.scale.setScalar(0.7);
      g.add(ball, sh);
      g.userData.ball = ball;
      return g;
    },
    update(m, h, dt) {
      const u = m.userData, sp = Math.hypot(u.vx, u.vz);
      if (sp > 1) m.rotation.y = Math.atan2(u.vx, u.vz);
      u.ball.rotation.x += (sp * dt) / MELON_R; // rolls forward about its own x axis
      u.ball.position.y = MELON_R + Math.abs(Math.sin(u.age * 9)) * 0.05;
    },
  },
  bees: {
    make(seed) {
      const g = new THREE.Group(), b = makeBees(6, 0.8);
      b.position.y = 1.5;
      g.add(b);
      g.userData.swarm = b;
      g.userData.seed = seed;
      return g;
    },
    update(m, h, dt, t) {
      m.userData.swarm.userData.buzz(t * 1.6, m.userData.seed);
      m.userData.swarm.position.y = 1.5 + Math.sin(t * 3 + m.userData.seed) * 0.15;
    },
  },
};
