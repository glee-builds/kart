// Procedural karts and animal drivers. Facing +z, origin on the ground at the
// kart's centre, about 2.4 m long. Add a racer or kart shape by adding a builder below.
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
const rot = (m, x = 0, y = 0, z = 0) => (m.rotation.set(x, y, z), m);

// ---------------------------------------------------------------- wheels
// Styles: tyre colour, hub colour. Each wheel is steer pivot > roll group.
const WHEEL = {
  leaf: { tyre: '#4a3322', hub: '#a8d65a', spoke: '#6f8f2e' },
  log: { tyre: '#8a5a35', hub: '#e2bd87', spoke: '#a8794a' },
  sled: { tyre: '#d6f0ff', hub: '#ffffff', spoke: '#8fc4e8' }, // small icy rollers
};
function wheel(parent, r, w, x, y, z, steers, info, style) {
  const pivot = new THREE.Group(); // turns with the steering
  pivot.position.set(x, y, z);
  const roll = new THREE.Group(); // spins with speed
  pivot.add(roll);
  part(roll, cyl(r, r, w, 10).rotateZ(Math.PI / 2), mat(style.tyre));
  part(roll, cyl(r * 0.62, r * 0.62, w + 0.05, 10).rotateZ(Math.PI / 2), mat(style.hub));
  part(roll, box(w + 0.08, r * 1.1, r * 0.2), mat(style.spoke)); // spokes show the rolling
  part(roll, box(w + 0.08, r * 0.2, r * 1.1), mat(style.spoke));
  parent.add(pivot);
  info.wheels.push({ pivot, roll, r, steers });
}
const wheels4 = (g, info, style, spec) => {
  for (const [x, z, r, w] of spec) for (const s of [-1, 1]) wheel(g, r, w, s * x, r, z, z > 0, info, style);
};

// A little team flag on a twig, seen from behind. Shared by all karts.
function flag(g, c, x, y, z, pole = '#7a5a3a') {
  part(g, cyl(0.025, 0.035, 0.75, 5), mat(pole), x, y + 0.37, z);
  const tri = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0, 0.34), new THREE.Vector2(-0.5, 0.17)]);
  const f = part(g, new THREE.ShapeGeometry(tri), new THREE.MeshLambertMaterial({ color: c.color, side: THREE.DoubleSide }), x, y + 0.4, z);
  f.rotation.y = 0.15;
  part(g, ball(0.05, 6), mat(c.accent), x, y + 0.77, z);
}

// ---------------------------------------------------------------- kart bodies
// Each returns the driver's seat position and where the exhaust flame goes.
const BODIES = {
  // Leaf Buggy: a curled leaf, a twig bumper, acorns for tail lights.
  leaf(g, c, info) {
    const G = '#5fbf4a', GL = '#8fe06a', GD = '#3f8f3a', W = '#7a5230';
    const sh = new THREE.Shape(); // leaf outline, nose at +y
    sh.moveTo(0, 1.25);
    sh.bezierCurveTo(0.95, 0.7, 0.95, -0.7, 0, -1.0);
    sh.bezierCurveTo(-0.95, -0.7, -0.95, 0.7, 0, 1.25);
    const floor = new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false }).rotateX(Math.PI / 2); // lies flat, nose to +z
    part(g, floor, mat(G), 0, 0.5, 0.05);
    part(g, box(0.06, 0.05, 2.2), mat(GL), 0, 0.51, 0.1); // midrib
    part(g, box(0.5, 0.05, 2.0), mat(c.color), 0, 0.52, 0.05); // team stripe
    for (const s of [-1, 1]) { // curled-up edges
      rot(part(g, ball(1, 10), mat(GL), s * 0.84, 0.62, -0.05, 0.1, 0.3, 0.95), 0, 0, -s * 0.35);
      rot(part(g, ball(1, 8), mat(GD), s * 0.76, 0.5, 0.95, 0.12, 0.2, 0.4), 0, s * 0.45, -s * 0.3);
      for (let i = 0; i < 2; i++) rot(part(g, cone(0.08, 0.25, 4), mat(GD), s * (0.92 - i * 0.03), 0.8, -0.35 + i * 0.7), 0, 0, -s * 0.5); // leaf tips
    }
    part(g, cyl(0.05, 0.06, 0.8, 6).rotateX(Math.PI / 2), mat(W), 0, 0.55, -1.2); // stem sticking out behind
    // twig bumper with two little forked twigs
    part(g, cyl(0.06, 0.07, 1.5, 6).rotateZ(Math.PI / 2), mat(W), 0, 0.46, 1.3);
    for (const s of [-1, 1]) {
      rot(part(g, cyl(0.03, 0.045, 0.34, 5), mat(W), s * 0.45, 0.62, 1.38), 0.3, 0, -s * 0.5);
      part(g, ball(0.09, 6), mat(GL), s * 0.62, 0.72, 1.42, 1, 0.5, 1.4);
    }
    for (const s of [-1, 1]) { // acorn tail lights
      part(g, ball(0.13, 8), mat('#b8803c'), s * 0.55, 0.7, -1.05, 1, 1.15, 1);
      part(g, ball(0.14, 8), mat('#6b4423'), s * 0.55, 0.79, -1.05, 1, 0.55, 1);
    }
    part(g, box(0.55, 0.06, 0.4), mat('#fff6c8'), 0, 0.56, 0.95); // pale seed-pod hood patch
    flag(g, c, 0.4, 0.62, -1.0);
    wheels4(g, info, WHEEL.leaf, [[0.85, 0.82, 0.38, 0.32], [0.85, -0.8, 0.4, 0.34]]);
    return { seat: [0, 0.52, -0.15], exhaust: [0, 0.55, -1.6] };
  },

  // Log Racer: a hollowed log with bark, pale cut ends and chunky wooden wheels.
  log(g, c, info) {
    const BARK = '#8a5a35', BARK2 = '#6e4528', PALE = '#e2bd87', DARK = '#3d2616';
    part(g, cyl(0.52, 0.52, 2.1, 12).rotateX(Math.PI / 2), mat(BARK), 0, 0.62, 0);
    for (const s of [-1, 1]) { // cut ends with growth rings
      part(g, cyl(0.5, 0.5, 0.04, 12).rotateX(Math.PI / 2), mat(PALE), 0, 0.62, s * 1.06);
      part(g, new THREE.TorusGeometry(0.33, 0.025, 5, 14), mat('#b98a55'), 0, 0.62, s * 1.09);
      part(g, new THREE.TorusGeometry(0.15, 0.025, 5, 12), mat('#b98a55'), 0, 0.62, s * 1.09);
    }
    part(g, ball(1, 12), mat(DARK), 0, 1.1, -0.1, 0.4, 0.1, 0.7); // hollow cockpit
    part(g, new THREE.TorusGeometry(0.42, 0.07, 6, 14).rotateX(Math.PI / 2), mat(BARK2), 0, 1.12, -0.1, 1, 1, 1.7); // rim
    for (const z of [-0.6, 0.55]) part(g, new THREE.TorusGeometry(0.535, 0.045, 5, 14), mat(c.color), 0, 0.62, z); // team bands
    rot(part(g, cyl(0.1, 0.12, 0.2, 7), mat(BARK2), 0.5, 0.95, 0.5), 0, 0, -1.0); // branch stump
    rot(part(g, ball(0.1, 6), mat('#6fc05a'), 0.62, 1.05, 0.5, 1.5, 0.4, 1), 0, 0, 0.5); // with a leaf
    part(g, box(0.5, 0.1, 0.2), mat(PALE), 0, 0.5, 1.15); // pale nose block
    for (const s of [-1, 1]) part(g, cyl(0.06, 0.06, 0.35, 6).rotateX(Math.PI / 2), mat('#9a8a78'), s * 0.3, 0.55, -1.15); // exhaust pipes
    flag(g, c, 0.38, 1.0, -0.85);
    wheels4(g, info, WHEEL.log, [[0.88, 0.8, 0.4, 0.4], [0.9, -0.8, 0.44, 0.44]]);
    return { seat: [0, 0.78, -0.1], exhaust: [0, 0.55, -1.3] };
  },

  // Ice Sled: a pale ice block with snowy trim and small icy rollers.
  sled(g, c, info) {
    const ICE = '#a9dcff', ICE2 = '#d2f0ff', SNOW = '#ffffff';
    part(g, box(1.5, 0.42, 2.1), mat(ICE), 0, 0.5, 0);
    part(g, box(1.3, 0.2, 1.8), mat(ICE2), 0, 0.78, -0.05); // upper step
    rot(part(g, box(1.4, 0.08, 0.6), mat(ICE2), 0, 0.62, 1.3), -0.5, 0, 0); // sloped nose
    rot(part(g, new THREE.TorusGeometry(0.55, 0.07, 6, 12, Math.PI).rotateZ(Math.PI / 2), mat(ICE2), 0, 0.5, 1.2), 0, 0, 0); // curled runner tip
    for (const s of [-1, 1]) {
      part(g, box(0.1, 0.12, 2.0), mat(c.color), s * 0.76, 0.52, 0); // team stripe along each side
      for (const z of [-0.6, 0, 0.6]) part(g, ball(0.2, 7), mat(SNOW), s * 0.6, 0.93, z, 1, 0.6, 1.3); // snowy trim
    }
    part(g, ball(0.22, 7), mat(SNOW), 0, 0.92, 0.75, 1.6, 0.6, 1); // snow on the nose
    for (const [x, z] of [[-0.4, 1.0], [0, 1.1], [0.4, 1.0]]) part(g, cone(0.05, 0.22, 4).rotateX(Math.PI), mat('#d9f2ff'), x, 0.17, z + 0.1); // icicles
    part(g, ball(0.3, 8), mat(SNOW), 0, 0.88, -0.2, 1.3, 0.5, 1.1); // snow cushion seat
    for (const s of [-1, 1]) part(g, cyl(0.08, 0.1, 0.3, 6).rotateX(Math.PI / 2), mat('#9ac4e0'), s * 0.3, 0.55, -1.2);
    flag(g, c, 0.45, 0.88, -0.85, '#9ac4e0');
    wheels4(g, info, WHEEL.sled, [[0.84, 0.8, 0.32, 0.28], [0.84, -0.8, 0.32, 0.28]]);
    return { seat: [0, 0.8, -0.15], exhaust: [0, 0.55, -1.3] };
  },
};

// ---------------------------------------------------------------- animal drivers
// Driver-local frame: torso near y 0.3, head centred at y 0.95 (radius 0.38), face toward +z.
const HY = 0.95;

function eyes(d, y = HY + 0.06, x = 0.15, z = 0.29, r = 0.1) {
  for (const s of [-1, 1]) {
    part(d, ball(r, 8), mat('#ffffff'), s * x, y, z);
    part(d, ball(r * 0.58, 6), mat('#15121c'), s * (x - 0.01), y - 0.005, z + r * 0.6);
    part(d, ball(r * 0.2, 4), mat('#ffffff'), s * (x - 0.03), y + 0.025, z + r * 1.05);
  }
}
const nose = (d, col = '#2a1a18', y = HY - 0.05, z = 0.4, r = 0.06) => part(d, ball(r, 6), mat(col), 0, y, z, 1.3, 0.9, 1);
function smile(d, y = HY - 0.15, z = 0.36) {
  rot(part(d, new THREE.TorusGeometry(0.07, 0.016, 5, 10, Math.PI), mat('#6a2f2f'), 0, y, z), 0, 0, Math.PI);
}
// Team scarf: ring at the neck plus a flapping tail that shows from behind.
function scarf(d, c) {
  rot(part(d, new THREE.TorusGeometry(0.3, 0.08, 6, 14), mat(c.color), 0, 0.58, 0), Math.PI / 2, 0, 0);
  rot(part(d, box(0.2, 0.05, 0.62), mat(c.color), 0.14, 0.62, -0.5), -0.35, 0.15, 0);
  rot(part(d, box(0.2, 0.05, 0.1), mat(c.accent), 0.14, 0.74, -0.8), -0.35, 0.15, 0); // pale tip
}
function arms(d, fur, paw) {
  for (const s of [-1, 1]) {
    rot(part(d, new THREE.CapsuleGeometry(0.08, 0.3, 3, 6), mat(fur), s * 0.28, 0.42, 0.22), 1.15, 0, 0);
    part(d, ball(0.095, 6), mat(paw), s * 0.19, 0.38, 0.47);
  }
}
const torso = (d, col, belly) => {
  part(d, ball(0.34, 10), mat(col), 0, 0.3, 0, 1, 1.05, 0.95);
  if (belly) part(d, ball(0.3, 8), mat(belly), 0, 0.28, 0.1, 0.95, 1, 0.9);
};
const spot = (d, x, y, z, r = 0.05) => part(d, ball(r, 5), mat('#3a2412'), x, y, z, 1, 0.5, 1);

const DRIVERS = {
  // Cheetah cub: golden, dark spots, tear lines, round ears, spotted tail.
  cheetah(d, c) {
    const F = '#f2b84b', C = '#fff0c8', D = '#3a2412';
    torso(d, F, C);
    arms(d, F, C);
    part(d, ball(0.38, 12), mat(F), 0, HY, 0);
    part(d, ball(0.17, 8), mat(C), 0, HY - 0.12, 0.27, 1.2, 0.85, 1); // muzzle
    nose(d, D, HY - 0.06, 0.43);
    smile(d, HY - 0.17, 0.38);
    eyes(d);
    for (const s of [-1, 1]) {
      part(d, box(0.035, 0.2, 0.03), mat(D), s * 0.16, HY - 0.12, 0.37).rotation.z = s * 0.12; // tear lines
      part(d, ball(0.13, 8), mat(F), s * 0.27, HY + 0.34, -0.02, 1, 1, 0.7); // round ears
      part(d, ball(0.075, 6), mat(D), s * 0.27, HY + 0.34, 0.04, 1, 1, 0.5);
      spot(d, s * 0.22, HY + 0.2, 0.26); spot(d, s * 0.34, HY + 0.02, 0.18);
      spot(d, s * 0.14, 0.32, -0.32, 0.07); spot(d, s * 0.22, 0.12, -0.28, 0.06); // back spots
    }
    spot(d, 0, HY + 0.3, 0.2); spot(d, 0, HY + 0.34, -0.12); spot(d, 0, 0.55, -0.3, 0.07);
    for (let i = 0; i < 5; i++) { // tail curling up behind
      const t = i / 4;
      part(d, ball(0.09 + t * 0.03, 7), mat(i === 4 ? D : i % 2 ? '#d99a2e' : F), 0, 0.12 + t * 0.55, -0.4 - Math.sin(t * 2) * 0.35);
    }
    scarf(d, c);
  },

  // Baby elephant: grey-blue, huge flappy ears, curling trunk, tiny tusks.
  elephant(d, c) {
    const F = '#8fa9cc', IN = '#f3b8c8', FD = '#7690b4';
    torso(d, F);
    arms(d, F, FD);
    part(d, ball(0.4, 12), mat(F), 0, HY, 0, 1, 1.02, 1);
    eyes(d, HY + 0.1, 0.17, 0.31, 0.085);
    for (const s of [-1, 1]) {
      rot(part(d, ball(0.42, 10), mat(F), s * 0.5, HY + 0.08, -0.12, 0.14, 1, 0.95), 0, s * 0.35, s * 0.15); // big ears
      rot(part(d, ball(0.3, 8), mat(IN), s * 0.45, HY + 0.06, -0.06, 0.1, 0.9, 0.85), 0, s * 0.35, s * 0.15); // pink inside
      rot(part(d, cone(0.045, 0.2, 5), mat('#fff6e0'), s * 0.2, HY - 0.18, 0.36), 2.2, 0, s * 0.3); // tusks
    }
    rot(part(d, new THREE.CapsuleGeometry(0.1, 0.3, 3, 7), mat(F), 0, 0.77, 0.52), 2.0, 0, 0); // trunk
    rot(part(d, new THREE.CapsuleGeometry(0.075, 0.26, 3, 7), mat(F), 0, 0.5, 0.78), 2.9, 0, 0);
    part(d, ball(0.07, 6), mat(FD), 0, 0.33, 0.82);
    part(d, cyl(0.03, 0.04, 0.3, 5), mat(FD), 0, 0.2, -0.36).rotation.x = -0.5; // tail
    part(d, ball(0.07, 6), mat('#4d6285'), 0, 0.07, -0.47);
    scarf(d, c);
  },

  // Penguin: black back, white belly, orange beak and feet, little flippers.
  penguin(d, c) {
    const K = '#23283a', W = '#ffffff', O = '#ff9a2a';
    part(d, ball(0.38, 10), mat(K), 0, 0.3, -0.02, 1, 1.1, 1);
    part(d, ball(0.33, 9), mat(W), 0, 0.28, 0.1, 0.95, 1.05, 0.85); // belly
    part(d, ball(0.38, 12), mat(K), 0, HY, 0);
    part(d, ball(0.27, 9), mat(W), 0, HY - 0.06, 0.15, 1.05, 0.95, 0.9); // white face
    eyes(d, HY + 0.08, 0.13, 0.3, 0.085);
    rot(part(d, cone(0.09, 0.26, 5), mat(O), 0, HY - 0.05, 0.43), Math.PI / 2, 0, 0); // beak
    rot(part(d, cone(0.08, 0.1, 5), mat('#e57f1a'), 0, HY - 0.12, 0.4), Math.PI / 2, 0, 0);
    for (const s of [-1, 1]) {
      rot(part(d, ball(0.24, 8), mat(K), s * 0.42, 0.42, 0.0, 0.25, 1, 0.7), 0, 0, -s * 0.8); // flippers
      part(d, ball(0.11, 6), mat(O), s * 0.17, -0.04, 0.55, 1, 0.45, 1.5); // feet on the floor
    }
    rot(part(d, cone(0.12, 0.3, 4), mat(K), 0, 0.12, -0.42), -2.0, 0, 0); // tail wedge
    scarf(d, c);
  },

  // Raccoon: grey fur, black eye mask, pointed ears, big ringed tail.
  raccoon(d, c) {
    const F = '#a3a8b4', FL = '#e6e8ee', D = '#262330';
    torso(d, F, FL);
    arms(d, F, D);
    part(d, ball(0.38, 12), mat(F), 0, HY, 0);
    part(d, ball(0.15, 8), mat(FL), 0, HY - 0.12, 0.27, 1.3, 0.85, 1); // muzzle
    nose(d, D, HY - 0.07, 0.42);
    smile(d, HY - 0.17, 0.37);
    part(d, box(0.62, 0.17, 0.2), mat(D), 0, HY + 0.07, 0.25).scale.set(1, 1, 1); // mask
    part(d, ball(0.1, 6), mat(D), 0.3, HY + 0.07, 0.15); part(d, ball(0.1, 6), mat(D), -0.3, HY + 0.07, 0.15);
    eyes(d, HY + 0.07, 0.15, 0.33, 0.075);
    for (const s of [-1, 1]) {
      part(d, cone(0.13, 0.3, 5), mat(F), s * 0.25, HY + 0.4, -0.02).rotation.z = -s * 0.25; // pointed ears
      part(d, cone(0.07, 0.2, 5), mat(D), s * 0.25, HY + 0.38, 0.06).rotation.z = -s * 0.25;
      rot(part(d, cone(0.1, 0.2, 4), mat(FL), s * 0.36, HY - 0.1, 0.12), 0, 0, s * 1.57); // cheek fluff
    }
    for (let i = 0; i < 6; i++) { // ringed bushy tail
      const t = i / 5;
      rot(part(d, cyl(0.15 + t * 0.03, 0.17 + t * 0.03, 0.17, 8), mat(i === 5 ? D : i % 2 ? D : '#b9bec9'), 0, 0.2 + t * 0.5, -0.42 - t * 0.32), -0.9, 0, 0);
    }
    scarf(d, c);
  },
};

function buildDriver(racerId, racer) {
  const d = new THREE.Group();
  (DRIVERS[racerId] ?? ((g, cc) => { // unknown racer: a plain friendly critter
    torso(g, '#c9b79a');
    arms(g, '#c9b79a', '#a8946f');
    part(g, ball(0.38, 12), mat('#c9b79a'), 0, HY, 0);
    part(g, ball(0.14, 8), mat('#f0e2c8'), 0, HY - 0.12, 0.27, 1.2, 0.85, 1);
    nose(g); eyes(g); smile(g);
    for (const s of [-1, 1]) part(g, ball(0.12, 7), mat('#c9b79a'), s * 0.28, HY + 0.32, 0, 1, 1, 0.6);
    scarf(g, cc);
  }))(d, racer);
  rot(part(d, new THREE.TorusGeometry(0.16, 0.028, 6, 14), mat('#e9ecff'), 0, 0.42, 0.48), 1.0, 0, 0); // steering wheel
  d.scale.setScalar(1.22); // toy proportions: big friendly driver
  return d;
}

// ---------------------------------------------------------------- public
export function buildKart(racerId, kartId) {
  const racer = RACERS.find((r) => r.id === racerId);
  const c = { color: racer?.color ?? '#9aa4c8', accent: racer?.accent ?? '#e6eaff' };
  const shape = KARTS.find((k) => k.id === kartId)?.shape;
  const body = BODIES[shape] ?? BODIES.leaf;
  const root = new THREE.Group(), spinner = new THREE.Group(), tilt = new THREE.Group();
  root.add(spinner);
  spinner.add(tilt);
  const info = { wheels: [], spinner, tilt };
  const { seat, exhaust } = body(tilt, c, info);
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
