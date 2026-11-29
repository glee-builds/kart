// Procedural karts and drivers. Facing +z, origin on the ground at the kart's
// centre, about 2.4 m long. Add a racer or kart shape by adding a builder below.
import * as THREE from 'three';
import { RACERS, KARTS } from '../config.js';

const mats = new Map();
// Materials are shared by colour, so many karts cost few materials.
const mat = (color, emissive = 0) => {
  const key = color + ':' + emissive;
  if (!mats.has(key)) {
    const m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    if (emissive) (m.emissive = new THREE.Color(color)), (m.emissiveIntensity = emissive);
    mats.set(key, m);
  }
  return mats.get(key);
};
const glowMat = (color) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

function part(parent, geo, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const ball = (r, seg = 12) => new THREE.SphereGeometry(r, seg, Math.max(6, seg >> 1));
const cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);
const cyl = (r1, r2, h, seg = 12) => new THREE.CylinderGeometry(r1, r2, h, seg);

// ---------------------------------------------------------------- wheels
function wheel(parent, r, w, x, y, z, steers, info) {
  const pivot = new THREE.Group(); // turns with the steering
  pivot.position.set(x, y, z);
  const roll = new THREE.Group(); // spins with speed
  pivot.add(roll);
  part(roll, cyl(r, r, w).rotateZ(Math.PI / 2), mat('#161826'));
  part(roll, cyl(r * 0.58, r * 0.58, w + 0.04).rotateZ(Math.PI / 2), mat('#cfd6ff'));
  part(roll, box(w + 0.07, r * 1.05, r * 0.2), mat('#3a4070'));
  part(roll, box(w + 0.07, r * 0.2, r * 1.05), mat('#3a4070'));
  parent.add(pivot);
  info.wheels.push({ pivot, roll, r, steers });
}

// ---------------------------------------------------------------- kart bodies
// Each returns the driver's seat position and where the exhaust flame goes.
const BODIES = {
  classic(g, c, info) {
    part(g, ball(1, 14), mat(c.color), 0, 0.55, 0, 0.74, 0.34, 1.2);
    part(g, ball(1, 10), mat(c.color), 0, 0.5, 0.95, 0.5, 0.26, 0.5);
    part(g, box(1.3, 0.14, 0.2), mat('#e9ecff'), 0, 0.3, 1.2); // bumper
    part(g, box(1.5, 0.12, 2.0), mat('#1b1f3a'), 0, 0.28, 0); // chassis
    part(g, box(0.5, 0.05, 2.0), mat(c.accent), 0, 0.88, 0.1); // stripe
    part(g, box(1.1, 0.1, 0.35), mat(c.accent), 0, 0.92, -1.05); // spoiler
    for (const s of [-1, 1]) part(g, box(0.1, 0.3, 0.25), mat('#1b1f3a'), s * 0.45, 0.78, -1.0);
    for (const s of [-1, 1]) part(g, cyl(0.1, 0.12, 0.35, 8).rotateX(Math.PI / 2), mat('#9aa0c8'), s * 0.3, 0.45, -1.25);
    for (const [x, z, r] of [[0.84, 0.82, 0.36], [0.84, -0.8, 0.38]]) for (const s of [-1, 1]) wheel(g, r, 0.32, s * x, r, z, z > 0, info);
    return { seat: [0, 0.68, -0.15], exhaust: [0, 0.45, -1.28] };
  },
  wedge(g, c, info) {
    const body = cyl(0.12, 0.8, 2.3, 4).rotateY(Math.PI / 4).rotateX(Math.PI / 2); // narrow nose at +z
    part(g, body, mat(c.color), 0, 0.46, 0, 1, 0.5, 1);
    part(g, box(1.7, 0.1, 0.9), mat('#1b1f3a'), 0, 0.3, 0.1);
    for (const s of [-1, 1]) {
      part(g, box(0.34, 0.26, 1.2), mat(c.accent), s * 0.78, 0.46, -0.1); // side pods
      part(g, box(0.1, 0.5, 0.5), mat('#1b1f3a'), s * 0.45, 0.8, -1.05);
    }
    part(g, box(1.7, 0.1, 0.55), mat(c.accent), 0, 1.04, -1.12); // big rear wing
    part(g, box(1.9, 0.08, 0.3), mat('#e9ecff'), 0, 0.32, 1.12); // front splitter
    for (const [x, z, r] of [[0.9, 0.9, 0.34], [0.92, -0.82, 0.42]]) for (const s of [-1, 1]) wheel(g, r, 0.36, s * x, r, z, z > 0, info);
    return { seat: [0, 0.5, -0.2], exhaust: [0, 0.5, -1.2] };
  },
  buggy(g, c, info) {
    part(g, box(1.1, 0.28, 2.1), mat('#1b1f3a'), 0, 0.52, 0);
    part(g, box(1.2, 0.4, 0.8), mat(c.color), 0, 0.72, -0.8); // rear engine cover
    part(g, box(1.0, 0.3, 0.8), mat(c.color), 0, 0.62, 0.85); // nose
    part(g, box(1.3, 0.08, 0.5), mat(c.accent), 0, 0.82, 0.88);
    for (const s of [-1, 1]) { // fenders over the big wheels
      part(g, box(0.5, 0.1, 1.0), mat(c.color), s * 0.9, 1.02, -0.85);
      part(g, box(0.45, 0.1, 0.7), mat(c.color), s * 0.9, 0.92, 0.9);
    }
    const cage = new THREE.TorusGeometry(0.55, 0.05, 6, 14, Math.PI);
    part(g, cage, mat('#e9ecff'), 0, 0.62, -0.1);
    part(g, cage, mat('#e9ecff'), 0, 0.62, 0.4, 0.8, 0.8, 1);
    part(g, cyl(0.05, 0.05, 0.5, 6).rotateX(Math.PI / 2), mat('#e9ecff'), 0, 1.15, 0.15);
    for (const s of [-1, 1]) part(g, cyl(0.07, 0.09, 0.5, 8).rotateX(Math.PI / 2), mat('#9aa0c8'), s * 0.35, 0.95, -1.3);
    for (const [x, z, r, w] of [[0.95, 0.85, 0.42, 0.4], [0.97, -0.82, 0.5, 0.46]]) for (const s of [-1, 1]) wheel(g, r, w, s * x, r, z, z > 0, info);
    return { seat: [0, 0.66, -0.25], exhaust: [0, 0.9, -1.45] };
  },
};

// ---------------------------------------------------------------- drivers
const SKIN = { kite: '#ffd9b0', ember: '#e9a874', tide: '#f4c9a6', gloom: '#ddd6ef' };

function face(h, skin, y = 0.9) {
  part(h, ball(0.31, 14), mat(skin), 0, y, 0);
  for (const s of [-1, 1]) {
    part(h, ball(0.075, 8), mat('#ffffff'), s * 0.115, y + 0.03, 0.26);
    part(h, ball(0.04, 6), mat('#14142a'), s * 0.115, y + 0.03, 0.325);
  }
  const smile = part(h, new THREE.TorusGeometry(0.07, 0.014, 5, 10, Math.PI), mat('#8a3b3b'), 0, y - 0.1, 0.3);
  smile.rotation.z = Math.PI;
}

const DRIVERS = {
  kite(d, c) {
    face(d, SKIN.kite);
    const cap = part(d, new THREE.SphereGeometry(0.345, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(c.color), 0, 0.93, -0.02);
    cap.rotation.x = -0.35;
    part(d, new THREE.TorusGeometry(0.325, 0.03, 6, 18).rotateX(Math.PI / 2), mat('#c98a12'), 0, 0.99, 0.0);
    for (const s of [-1, 1]) { // aviator goggles
      part(d, cyl(0.105, 0.105, 0.07, 12).rotateX(Math.PI / 2), mat('#5be3ff', 0.5), s * 0.125, 1.0, 0.3);
      part(d, new THREE.TorusGeometry(0.105, 0.025, 6, 12), mat('#c98a12'), s * 0.125, 1.0, 0.335);
    }
    part(d, box(0.06, 0.04, 0.05), mat('#c98a12'), 0, 1.0, 0.335);
    const kite = new THREE.Group(); // little diamond kite on a stick behind
    const dia = new THREE.Shape([new THREE.Vector2(0, 0.62), new THREE.Vector2(0.4, 0.1), new THREE.Vector2(0, -0.45), new THREE.Vector2(-0.4, 0.1)]);
    part(kite, new THREE.ExtrudeGeometry(dia, { depth: 0.04, bevelEnabled: false }), mat(c.color, 0.25), 0, 0, 0);
    part(kite, box(0.04, 1.0, 0.06), mat(c.accent), 0, 0.1, 0.05);
    part(kite, box(0.7, 0.04, 0.06), mat(c.accent), 0, 0.1, 0.05);
    for (let i = 0; i < 3; i++) part(kite, ball(0.06, 6), mat(i % 2 ? c.accent : '#ff6a8a'), (i % 2 ? 0.07 : -0.07), -0.58 - i * 0.16, 0.02);
    kite.scale.setScalar(0.9);
    kite.position.set(0, 1.0, -0.7);
    kite.rotation.x = -0.5;
    d.add(kite);
  },
  ember(d, c) {
    face(d, SKIN.ember);
    const cols = ['#ff3d1f', '#ff7a1f', '#ffb21f', '#ffe066'];
    const spec = [[0, 1.2, 0.05, 0.62, 0, -0.1], [0.17, 1.15, 0, 0.5, -0.35, 0.1], [-0.17, 1.15, 0, 0.5, 0.35, 0.1], [0.08, 1.14, -0.15, 0.55, -0.15, -0.55],
      [-0.1, 1.12, -0.17, 0.5, 0.2, -0.6], [0, 1.0, -0.3, 0.7, 0, -1.05], [0.28, 1.0, -0.05, 0.4, -0.8, 0], [-0.28, 1.0, -0.05, 0.4, 0.8, 0]];
    spec.forEach(([x, y, z, h, rz, rx], i) => { // flame-shaped hair
      const f = part(d, cone(0.14, h, 6), mat(cols[i % 4], 0.4), x, y, z);
      f.rotation.set(rx, 0, rz);
    });
    part(d, new THREE.TorusGeometry(0.31, 0.04, 6, 18).rotateX(Math.PI / 2), mat('#ffe066', 0.5), 0, 0.99, 0);
  },
  tide(d, c) {
    face(d, SKIN.tide);
    const crest = new THREE.TorusGeometry(0.32, 0.1, 7, 14, Math.PI * 1.45).rotateY(Math.PI / 2);
    const w = part(d, crest, mat('#8fd0ff', 0.2), 0, 1.04, -0.02);
    w.rotation.x = 0.15;
    for (let i = 0; i < 3; i++) { // fins down the back of the head
      const f = part(d, cone(0.09, 0.3 - i * 0.05, 4), mat(i % 2 ? c.accent : '#ffffff'), 0, 0.98 - i * 0.12, -0.34 - i * 0.04);
      f.rotation.x = -1.2;
    }
    for (const s of [-1, 1]) {
      const fin = part(d, cone(0.1, 0.34, 4), mat(c.accent), s * 0.33, 0.92, 0);
      fin.rotation.z = -s * 1.35;
    }
  },
  gloom(d, c) {
    face(d, SKIN.gloom);
    part(d, box(0.2, 0.035, 0.05), mat('#14101e'), 0, 0.82, 0.32); // moustache
    for (const s of [-1, 1]) part(d, ball(0.03, 5), mat('#14101e'), s * 0.12, 0.8, 0.32);
    part(d, new THREE.TorusGeometry(0.09, 0.015, 5, 12), mat('#ffd23a', 0.4), 0.115, 0.93, 0.33); // monocle
    const hat = new THREE.Group();
    part(hat, cyl(0.4, 0.4, 0.05, 16), mat('#17121f'), 0, 0, 0);
    part(hat, cyl(0.24, 0.26, 0.5, 14), mat('#17121f'), 0, 0.27, 0);
    part(hat, cyl(0.265, 0.265, 0.09, 14), mat(c.color), 0, 0.1, 0);
    hat.position.set(0, 1.12, -0.02);
    hat.rotation.z = 0.12;
    d.add(hat);
    const cape = part(d, new THREE.CylinderGeometry(0.42, 0.68, 0.95, 12, 1, true, Math.PI - 1.15, 2.3), new THREE.MeshLambertMaterial({ color: '#3b1f7a', side: THREE.DoubleSide, flatShading: true }), 0, 0.42, -0.05);
    cape.rotation.x = -0.18;
    for (const s of [-1, 1]) part(d, box(0.05, 0.34, 0.3), mat('#7b4fe0'), s * 0.22, 0.72, -0.12).rotation.z = s * 0.3; // high collar
  },
};

function buildDriver(racerId, racer) {
  const d = new THREE.Group();
  const c = racer;
  part(d, new THREE.CapsuleGeometry(0.27, 0.3, 4, 10), mat(c.color), 0, 0.3, 0); // torso
  part(d, box(0.5, 0.06, 0.12), mat(c.accent), 0, 0.28, 0.25);
  for (const s of [-1, 1]) { // arms to the wheel
    const arm = part(d, new THREE.CapsuleGeometry(0.075, 0.3, 3, 6), mat(c.color), s * 0.27, 0.42, 0.22);
    arm.rotation.x = 1.15;
    part(d, ball(0.085, 6), mat('#f4f4ff'), s * 0.19, 0.38, 0.45);
  }
  const wheelRing = part(d, new THREE.TorusGeometry(0.16, 0.028, 6, 14), mat('#e9ecff'), 0, 0.42, 0.48);
  wheelRing.rotation.x = 1.0;
  (DRIVERS[racerId] ?? ((g, cc) => { // unknown racer: a plain helmeted friend
    face(g, '#f4c9a6');
    part(g, new THREE.SphereGeometry(0.345, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), mat(cc.color), 0, 0.95, -0.02);
  }))(d, c);
  d.scale.setScalar(1.22); // toy proportions: big friendly driver
  return d;
}

// ---------------------------------------------------------------- public
export function buildKart(racerId, kartId) {
  const racer = RACERS.find((r) => r.id === racerId);
  const c = { color: racer?.color ?? '#9aa4c8', accent: racer?.accent ?? '#e6eaff' };
  const shape = KARTS.find((k) => k.id === kartId)?.shape ?? 'classic';
  const root = new THREE.Group(), spinner = new THREE.Group(), tilt = new THREE.Group();
  root.add(spinner);
  spinner.add(tilt);
  const info = { wheels: [], spinner, tilt };
  const { seat, exhaust } = (BODIES[shape] ?? BODIES.classic)(tilt, c, info);
  const driver = buildDriver(racerId, c);
  driver.position.set(...seat);
  tilt.add(driver);

  // Exhaust flame, shown only while boosting (the renderer toggles and flickers it).
  const flame = new THREE.Group();
  const outer = part(flame, cone(0.24, 1.3, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.65), glowMat('#ff7a1f'));
  part(flame, cone(0.12, 0.8, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.4), glowMat('#fff2a8'));
  flame.position.set(...exhaust);
  flame.visible = false;
  tilt.add(flame);
  root.userData = { ...info, flame, outer, driver, bodyTop: seat[1] + 1.2 };
  return root;
}
