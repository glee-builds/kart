// Animal crossings: the herds that walk across the road (positions come from sim/crossing.js,
// worked out from the race clock) and the warning signs before each crossing.
// Each animal is a few merged parts (body, legs, trunk or head) moved by hand: about six draw calls.
import * as THREE from 'three';
import { PHYS } from '../config.js';
import { pointAt } from '../sim/track.js';
import { animalsAt } from '../sim/crossing.js';
import { mergeParts, xf } from './scenery.js';
import * as tex from './textures.js';
import * as fx from './effects.js';

const SIGN_BACK = 42; // metres before the crossing

const ball = (w = 9, h = 6) => new THREE.SphereGeometry(1, w, h);
const cyl = (a, b, h, n = 7) => new THREE.CylinderGeometry(a, b, h, n);
const cone = (r, h, n = 6) => new THREE.ConeGeometry(r, h, n);
const _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _m = new THREE.Matrix4();
// A tapered rod from point a to point b ([x, y, z] each).
function rod(a, b, r1, r2, n = 7) {
  _a.set(...a);
  _b.set(...b);
  const d = _b.clone().sub(_a), l = d.length();
  _q.setFromUnitVectors(_up, d.normalize());
  _m.compose(_a.clone().add(_b).multiplyScalar(0.5), _q, new THREE.Vector3(1, 1, 1));
  return [cyl(r2, r1, l, n), _m.clone()];
}
const E = (g, c, m) => [g, c, m]; // reads better than a bare triple
// Moves parts built around their own pivot to a place on the body, so they merge with it.
const placed = (parts, at) => parts.map(([g, c, m]) => [g, c, new THREE.Matrix4().makeTranslation(...at).multiply(m)]);

// Two friendly eyes: a white disc, a dark pupil and a tiny shine, on a head that faces +z.
function eyes(parts, x, y, z, r, tilt = 0) {
  for (const s of [-1, 1]) {
    parts.push(E(ball(8, 5), '#ffffff', xf(s * x, y, z, r)));
    parts.push(E(ball(7, 5), '#2a1a12', xf(s * (x + r * 0.08), y - r * 0.05, z + r * 0.72 + tilt, r * 0.58)));
    parts.push(E(ball(5, 4), '#ffffff', xf(s * (x + r * 0.2), y + r * 0.22, z + r * 1.18 + tilt, r * 0.2)));
  }
}
const cheeks = (parts, x, y, z, r) => { for (const s of [-1, 1]) parts.push(E(ball(6, 4), '#ff9db0', xf(s * x, y, z, r, r * 0.75, r * 0.5))); };

// ------------------------------------------------------------------ the three animals
// Each builder returns { body, legs: [{ geo, x, y, z }], extra: [{ geo, x, y, z, kind }] } with geometry in metres,
// facing +z, standing on y = 0.
function elephant() {
  const skin = '#aebcdc', dark = '#9cabcf', pink = '#f2b4c4', tusk = '#fff4d8';
  const b = [];
  b.push(E(ball(10, 7), skin, xf(0, 1.5, -0.05, 0.95, 0.88, 1.3)));
  b.push(E(ball(10, 7), skin, xf(0, 1.88, 1.5, 0.74, 0.72, 0.74)));
  b.push(E(ball(8, 6), dark, xf(0, 1.65, 1.15, 0.62, 0.35, 0.5))); // brow
  for (const s of [-1, 1]) { // big floppy ears, pink inside
    b.push(E(ball(8, 6), skin, xf(s * 0.98, 1.98, 1.15, 0.1, 0.78, 0.68, 0, s * -0.35, 0)));
    b.push(E(ball(8, 6), pink, xf(s * 0.88, 1.98, 1.2, 0.07, 0.56, 0.48, 0, s * -0.35, 0)));
    b.push(E(cone(0.14, 0.7, 6), tusk, xf(s * 0.36, 1.42, 2.1, 1, 1, 1, 1.95, 0, s * 0.18)));
  }
  eyes(b, 0.3, 2.02, 1.98, 0.17);
  cheeks(b, 0.5, 1.74, 1.92, 0.15);
  b.push(E(ball(7, 5), dark, xf(0, 1.55, -1.35, 0.14, 0.14, 0.14)));
  const [tg, tm] = rod([0, 0, 0], [0, -0.7, -0.12], 0.07, 0.04, 5);
  const tail = [E(tg, dark, tm), E(ball(6, 4), dark, xf(0, -0.78, -0.13, 0.13, 0.16, 0.13))];
  const legs = [], hips = [[-0.55, 0.8], [0.55, 0.8], [-0.55, -0.85], [0.55, -0.85]];
  for (const [x, z] of hips) legs.push({ x, y: 1.05, z, geo: mergeParts([E(cyl(0.38, 0.34, 1.05, 8), dark, xf(0, -0.52, 0)), E(ball(7, 4), '#f6e6d0', xf(0, -1.0, 0.1, 0.34, 0.12, 0.38))]) });
  // The trunk: a curl of rods that hangs from the face and tips up at the end.
  const t = [], pts = [[0, 0, 0], [0, -0.42, 0.28], [0, -0.82, 0.5], [0, -1.12, 0.78], [0, -1.12, 1.1]];
  for (let i = 0; i < pts.length - 1; i++) { const [g, m] = rod(pts[i], pts[i + 1], 0.26 - i * 0.04, 0.22 - i * 0.04, 7); t.push(E(g, skin, m)); t.push(E(ball(7, 5), skin, xf(pts[i + 1][0], pts[i + 1][1], pts[i + 1][2], 0.22 - i * 0.04))); }
  b.push(...placed(tail, [0, 1.55, -1.38]));
  return {
    body: mergeParts(b), legs, trunkGeo: mergeParts(t), trunk: [0, 1.72, 2.12], stride: 0.55, rate: 3.6, bob: 0.07, shadow: [3.2, 4.4],
  };
}

function tortoise() {
  const shell = '#5bb04c', plate = '#9be062', skin = '#b4e07a', rim = '#e6cf80';
  const b = [];
  b.push(E(ball(12, 7), shell, xf(0, 0.55, 0, 1.0, 0.5, 1.2)));
  b.push(E(ball(12, 5), rim, xf(0, 0.38, 0, 1.06, 0.14, 1.26)));
  // Plates: one in the middle and a ring of six, each sitting on the dome.
  const top = (x, z) => 0.55 + 0.5 * Math.sqrt(Math.max(0, 1 - (x / 1.0) ** 2 - (z / 1.2) ** 2));
  const plateAt = (x, z, s) => b.push(E(ball(7, 4), plate, xf(x, top(x, z) - 0.02, z, 0.3 * s, 0.1 * s, 0.3 * s)));
  plateAt(0, 0.05, 1.1);
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.52; plateAt(Math.sin(a) * 0.62, Math.cos(a) * 0.78, 0.95); }
  b.push(E(cone(0.16, 0.45, 5), skin, xf(0, 0.38, -1.35, 1, 1, 1, -1.9)));
  const head = [];
  head.push(E(ball(9, 6), skin, xf(0, 0.1, 0.55, 0.26, 0.26, 0.3)));
  head.push(E(ball(10, 7), skin, xf(0, 0.2, 0.95, 0.38, 0.34, 0.4)));
  eyes(head, 0.2, 0.34, 1.12, 0.11);
  cheeks(head, 0.3, 0.12, 1.2, 0.09);
  head.push(E(ball(5, 4), '#5b8f33', xf(0, 0.08, 1.33, 0.07, 0.03, 0.05))); // nostril/smile line
  const legs = [];
  for (const [x, z] of [[-0.68, 0.7], [0.68, 0.7], [-0.68, -0.7], [0.68, -0.7]]) legs.push({ x, y: 0.42, z, geo: mergeParts([E(cyl(0.25, 0.22, 0.42, 7), skin, xf(0, -0.2, 0)), E(ball(7, 4), '#8fc058', xf(0, -0.4, 0.07, 0.27, 0.12, 0.32))]) });
  return { body: mergeParts(b), legs, headGeo: mergeParts(head), head: [0, 0.45, 0.55], stride: 0.5, rate: 4.4, bob: 0.03, shadow: [3.0, 3.8] };
}

function camel() {
  const fur = '#e8bc72', light = '#f4d8a0', dark = '#d09c52', red = '#e0553d', cream = '#fff0cc', hoof = '#6b4a2a';
  const b = [];
  b.push(E(ball(10, 7), fur, xf(0, 1.45, 0, 0.64, 0.58, 1.3)));
  b.push(E(ball(8, 6), light, xf(0, 1.2, 0.05, 0.56, 0.3, 1.1)));
  for (const z of [-0.5, 0.5]) b.push(E(ball(8, 6), dark, xf(0, 1.9, z, 0.42, 0.52, 0.42))); // two humps
  b.push(E(ball(9, 5), red, xf(0, 1.82, 0, 0.7, 0.3, 1.05))); // a bright blanket between the humps
  b.push(E(ball(8, 4), cream, xf(0, 1.84, 0, 0.72, 0.1, 0.38)));
  b.push(E(ball(6, 4), dark, xf(0, 1.45, -1.35, 0.14, 0.14, 0.14)));
  const neck = [], head = [];
  const [g, m] = rod([0, 0, 0], [0, 0.62, 0.52], 0.32, 0.22, 8);
  neck.push(E(g, fur, m));
  neck.push(E(ball(8, 6), fur, xf(0, 0, 0, 0.32)));
  head.push(E(ball(10, 7), fur, xf(0, 0.7, 0.72, 0.3, 0.28, 0.4)));
  head.push(E(ball(9, 6), light, xf(0, 0.57, 1.08, 0.24, 0.2, 0.26))); // soft muzzle
  head.push(E(ball(5, 4), '#7a4a38', xf(0, 0.62, 1.31, 0.1, 0.07, 0.05)));
  for (const s of [-1, 1]) head.push(E(cone(0.1, 0.3, 5), dark, xf(s * 0.22, 1.03, 0.55, 1, 1, 1, 0.1, 0, s * -0.4)));
  eyes(head, 0.19, 0.8, 0.98, 0.1);
  cheeks(head, 0.26, 0.58, 1.04, 0.08);
  const [tg, tm] = rod([0, 0, 0], [0, -0.7, -0.1], 0.05, 0.03, 5);
  const tail = [E(tg, dark, tm), E(ball(6, 4), dark, xf(0, -0.78, -0.1, 0.12, 0.16, 0.12))];
  const legs = [];
  for (const [x, z] of [[-0.4, 0.78], [0.4, 0.78], [-0.4, -0.78], [0.4, -0.78]]) legs.push({ x, y: 1.25, z, geo: mergeParts([E(cyl(0.2, 0.15, 1.25, 7), fur, xf(0, -0.62, 0)), E(ball(7, 4), hoof, xf(0, -1.2, 0.04, 0.2, 0.1, 0.24))]) });
  // The neck is joined to the head so they sway together.
  const nh = mergeParts([...neck, ...head]);
  b.push(...placed(tail, [0, 1.5, -1.38]));
  return { body: mergeParts(b), legs, headGeo: nh, head: [0, 1.75, 0.92], stride: 0.5, rate: 4.0, bob: 0.06, shadow: [2.6, 4.2] };
}

const BUILD = { elephant, tortoise, camel };
const geoCache = new Map();
const spec = (kind) => (geoCache.has(kind) ? geoCache.get(kind) : (geoCache.set(kind, BUILD[kind]()), geoCache.get(kind)));
const animalMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

function makeAnimal(kind) {
  const s = spec(kind), root = new THREE.Group(), bob = new THREE.Group();
  root.add(bob);
  const add = (geo, p, parent = bob) => {
    const piv = new THREE.Group(), m = new THREE.Mesh(geo, animalMat);
    piv.position.set(...p);
    piv.add(m);
    parent.add(piv);
    return piv;
  };
  const body = new THREE.Mesh(s.body, animalMat);
  bob.add(body);
  const legs = s.legs.map((l) => add(l.geo, [l.x, l.y, l.z]));
  const trunk = s.trunkGeo ? add(s.trunkGeo, s.trunk) : null, head = s.headGeo ? add(s.headGeo, s.head) : null;
  const shadow = fx.makeShadow();
  shadow.scale.set(s.shadow[0] / 2.8, 1, s.shadow[1] / 3.6);
  root.add(shadow);
  root.userData = { s, bob, legs, trunk, head, shadow, phase: Math.random() * 6, walk: 0 };
  return root;
}

// ------------------------------------------------------------------ warning signs
const BOARD = 3.6;
function signTexture(kind) {
  return tex.canvasTexture(256, 256, (g, w, h) => {
    const rr = (x, y, ww, hh, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + ww, y, x + ww, y + hh, r); g.arcTo(x + ww, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + ww, y, r); g.closePath(); };
    g.clearRect(0, 0, w, h);
    rr(4, 4, w - 8, h - 8, 54);
    g.fillStyle = '#6b4220';
    g.fill();
    rr(16, 16, w - 32, h - 32, 44);
    g.fillStyle = '#ffd23f';
    g.fill();
    rr(26, 26, w - 52, h - 52, 36);
    g.lineWidth = 6;
    g.strokeStyle = '#fff4cf';
    g.stroke();
    const ink = '#3d2410';
    g.fillStyle = g.strokeStyle = ink;
    g.lineCap = g.lineJoin = 'round';
    const el = (x, y, rx, ry, rot = 0) => { g.beginPath(); g.ellipse(x, y, rx, ry, rot, 0, 7); g.fill(); };
    const line = (pts, lw) => { g.lineWidth = lw; g.beginPath(); g.moveTo(...pts[0]); for (const p of pts.slice(1)) g.lineTo(...p); g.stroke(); };
    if (kind === 'elephant') {
      el(118, 138, 60, 40); el(176, 108, 30, 28);
      el(150, 118, 14, 26, 0.2); // ear
      line([[198, 118], [214, 150], [208, 182], [222, 192]], 17); // trunk
      for (const x of [78, 106, 134, 158]) line([[x, 150], [x, 196]], 21);
      line([[60, 128], [52, 168]], 7);
      g.fillStyle = '#ffd23f'; el(180, 100, 5, 5); // eye
    } else if (kind === 'tortoise') {
      g.beginPath(); g.ellipse(120, 166, 74, 66, 0, Math.PI, 0); g.closePath(); g.fillStyle = ink; g.fill();
      el(206, 150, 22, 19); line([[188, 160], [172, 166]], 20);
      for (const x of [80, 156]) line([[x, 160], [x, 192]], 24);
      el(40, 176, 14, 8);
      g.strokeStyle = '#ffd23f'; g.lineWidth = 6;
      for (const [a, b2] of [[[120, 168], [120, 112]], [[80, 168], [70, 130]], [[160, 168], [170, 130]]]) line([a, b2], 6);
      g.fillStyle = '#ffd23f'; el(212, 146, 4.5, 4.5);
    } else {
      el(112, 142, 62, 32);
      el(88, 100, 20, 24); el(130, 98, 20, 24); // humps
      line([[158, 128], [186, 84]], 24); el(200, 74, 27, 15, -0.25); // neck, head
      for (const x of [68, 94, 134, 160]) line([[x, 150], [x, 202]], 14);
      line([[52, 130], [46, 168]], 7);
      g.fillStyle = '#ffd23f'; el(204, 70, 4, 4);
    }
  });
}

// ------------------------------------------------------------------ the whole set
// buildCrossings(track): the group to add to the scene, an update per frame, and a dispose.
export function buildCrossings(track) {
  const group = new THREE.Group();
  group.name = 'crossings';
  const list = track.crossings ?? [], rigs = [], signTex = new Map(), mats = [];
  group.visible = list.length > 0;
  const wallLat = track.half + PHYS.wallMargin;
  const post = [], boards = new Map();
  for (const c of list) {
    for (const side of [1, -1]) {
      const p = pointAt(track, c.s - SIGN_BACK, side * (wallLat + 2.2)), top = 4.1;
      post.push([new THREE.BoxGeometry(0.34, top + 0.6, 0.34), '#7a4a22', xf(p.x, (top + 0.6) / 2 - 0.2, p.z)], [new THREE.BoxGeometry(0.9, 0.3, 0.9), '#a2713a', xf(p.x, 0.0, p.z)]);
      const yaw = p.h + Math.PI + side * -0.18; // turned a little toward the road
      if (!boards.has(c.animal)) boards.set(c.animal, []);
      boards.get(c.animal).push({ x: p.x, z: p.z, y: top + 0.25, yaw });
    }
  }
  if (post.length) {
    const pm = new THREE.MeshLambertMaterial({ vertexColors: true });
    group.add(new THREE.Mesh(mergeParts(post), pm));
    mats.push(pm);
  }
  for (const [kind, spots] of boards) {
    if (!signTex.has(kind)) signTex.set(kind, signTexture(kind));
    const m = new THREE.MeshBasicMaterial({ map: signTex.get(kind), transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
    mats.push(m);
    const geo = new THREE.BufferGeometry(), pos = [], uv = [], idx = [];
    spots.forEach((s, i) => {
      const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), hw = BOARD / 2;
      // local x axis (cos, 0, -sin), facing +z rotated by yaw
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) pos.push(s.x + u * hw * cs, s.y + v * hw, s.z - u * hw * sn), uv.push((u + 1) / 2, (v + 1) / 2);
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    group.add(new THREE.Mesh(geo, m));
  }

  let last = [];
  const hits = (x, z) => last.find((a) => Math.hypot(a.x - x, a.z - z) < a.r + 2.4) ?? null;
  return {
    group,
    // The animal a kart at (x, z) is touching, if any (used to pick out bumps).
    near: hits,
    update(time, dt, camPos) {
      if (!list.length) return;
      last = animalsAt(track, Number.isFinite(time) ? time : 0);
      for (let i = 0; i < last.length; i++) {
        const a = last[i];
        let rig = rigs[i];
        if (!rig || rig.userData.kind !== a.kind) {
          if (rig) group.remove(rig);
          rig = rigs[i] = makeAnimal(a.kind);
          rig.userData.kind = a.kind;
          group.add(rig);
        }
        const u = rig.userData, s = u.s;
        rig.visible = Math.hypot(a.x - camPos.x, a.z - camPos.z) < 330;
        if (!rig.visible) continue;
        rig.position.set(a.x, -0.05, a.z);
        rig.rotation.y = a.h;
        u.walk += ((a.walking ? 1 : 0) - u.walk) * Math.min(1, dt * 6); // ease between idle and walking
        u.phase += dt * s.rate * (0.25 + 0.75 * u.walk);
        const ph = u.phase, w = u.walk, idle = 1 - w;
        u.bob.position.y = Math.abs(Math.sin(ph)) * s.bob * w + Math.sin(ph * 0.5) * 0.012 * idle;
        u.bob.rotation.z = Math.sin(ph) * 0.035 * w;
        u.bob.rotation.x = Math.sin(ph * 2) * 0.02 * w;
        u.legs.forEach((l, j) => { l.rotation.x = Math.sin(ph + (j === 0 || j === 3 ? 0 : Math.PI)) * s.stride * w; });
        if (u.trunk) u.trunk.rotation.x = Math.sin(ph * 0.5) * 0.14 + Math.sin(ph) * 0.1 * w;
        if (u.head) u.head.rotation.x = Math.sin(ph) * 0.1 * w + Math.sin(ph * 0.5) * 0.05;
      }
    },
    dispose() {
      group.traverse((m) => m.geometry?.dispose());
      for (const t of signTex.values()) t.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
