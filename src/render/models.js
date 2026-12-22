// Procedural karts and animal drivers. Facing +z, origin on the ground at the
// kart's centre, about 2.4 m long. Add a racer or kart shape by adding a builder below.
import * as THREE from 'three';
import { RACERS, KARTS } from '../config.js';
import { mix, lighten, darken, shadeRgb, headScale } from './kartColor.js';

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
const matsD = new Map();
const matD = (color) => { // two-sided, for open shells
  if (!matsD.has(color)) matsD.set(color, new THREE.MeshLambertMaterial({ color, flatShading: true, side: THREE.DoubleSide }));
  return matsD.get(color);
};

function part(parent, geo, material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const ball = (r, seg = 12) => new THREE.SphereGeometry(r, seg, Math.max(4, (seg * 0.5) | 0));
const cone = (r, h, seg = 6) => new THREE.ConeGeometry(r, h, seg);
const cyl = (r1, r2, h, seg = 12) => new THREE.CylinderGeometry(r1, r2, h, seg);
const rot = (m, x = 0, y = 0, z = 0) => (m.rotation.set(x, y, z), m);

// ---------------------------------------------------------------- wheels
// Styles: tyre colour, hub colour. Each wheel is steer pivot > roll group. The hub and the spokes are
// painted in the racer's team colour, so the wheels are part of the team look. Tyres are fat and round
// (a lathe with rounded shoulders), and every wheel has a bright hub cap so the spin reads.
const WHEEL = {
  leaf: { tyre: '#3a2a1e', hub: '#a8d65a' },
  log: { tyre: '#6e4528', hub: '#e2bd87' },
  sled: { tyre: '#bfe3f7', hub: '#ffffff' }, // small icy rollers
  banana: { tyre: '#3a2e18', hub: '#f6e27a' },
  coconut: { tyre: '#3e281a', hub: '#efe3c4' },
  jeep: { tyre: '#26262e', hub: '#d4d9e2' },
  shell: { tyre: '#2e3a24', hub: '#f0e6b8' },
  pod: { tyre: '#3a2a1e', hub: '#e8f0a8' },
  drum: { tyre: '#4a2c1a', hub: '#f4dfb0' },
};
const FAT = 1.2, WIDE = 1.35; // today's wheel sizes grow by these
function tyreGeo(r, w) { // profile in (radius, axis); rounded shoulders; axis turned to x
  const h = w / 2, e = Math.min(h * 0.9, r * 0.3), pts = [];
  pts.push(new THREE.Vector2(r * 0.52, -h));
  for (let i = 0; i <= 3; i++) { const a = (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(r - e + Math.sin(a) * e, -h + e - Math.cos(a) * e)); }
  for (let i = 0; i <= 3; i++) { const a = (i / 3) * (Math.PI / 2); pts.push(new THREE.Vector2(r - e + Math.cos(a) * e, h - e + Math.sin(a) * e)); }
  pts.push(new THREE.Vector2(r * 0.52, h));
  return new THREE.LatheGeometry(pts, 11).rotateZ(Math.PI / 2);
}
function wheel(parent, r, w, x, y, z, steers, info, style, c) {
  r *= FAT; w *= WIDE; y = r;
  const pivot = new THREE.Group(); // turns with the steering
  pivot.position.set(x, y, z);
  const roll = new THREE.Group(); // spins with speed
  pivot.add(roll);
  const team = c.color, rim = lighten(team, 0.5);
  part(roll, tyreGeo(r, w), mat(style.tyre));
  part(roll, cyl(r * 0.64, r * 0.64, w + 0.04, 8).rotateZ(Math.PI / 2), mat(rim)); // bright rim
  part(roll, cyl(r * 0.5, r * 0.5, w + 0.07, 8).rotateZ(Math.PI / 2), mat(style.hub)); // pale inner disc
  part(roll, box(w + 0.1, r * 1.04, r * 0.2), mat(team)); // spokes in the team colour show the rolling
  part(roll, box(w + 0.1, r * 0.2, r * 1.04), mat(team));
  for (const s of [-1, 1]) part(roll, new THREE.SphereGeometry(r * 0.26, 6, 3), mat(darken(team, 0.12)), s * (w / 2 + 0.03), 0, 0, 0.5, 1, 1); // hub cap
  parent.add(pivot);
  info.wheels.push({ pivot, roll, r, steers });
}
const wheels4 = (g, info, style, spec, c) => {
  info.wheelSpec = spec.map(([x, z, r, w]) => [x + 0.04 + w * 0.12, z, r * FAT, w * WIDE]);
  for (const [x, z, r, w] of spec) for (const s of [-1, 1]) wheel(g, r, w, s * (x + 0.04 + w * 0.12), r, z, z > 0, info, style, c);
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
    const G = mix('#5fbf4a', c.color, 0.9), GL = lighten(G, 0.32), GD = darken(G, 0.22), W = '#7a5230';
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
    wheels4(g, info, WHEEL.leaf, [[0.85, 0.82, 0.38, 0.32], [0.85, -0.8, 0.4, 0.34]], c);
    return { seat: [0, 0.52, -0.15], exhaust: [0, 0.55, -1.6], bump: false, hl: [[0.0, 0.66, 0.35, 0.32, 0.05, 0.9]] };
  },

  // Log Racer: a hollowed log with bark, pale cut ends and chunky wooden wheels.
  log(g, c, info) {
    const BARK = mix('#8a5a35', c.color, 0.85), BARK2 = darken(BARK, 0.25), PALE = '#f0d9a8', DARK = '#3d2616', BAND = lighten(c.color, 0.4);
    part(g, cyl(0.52, 0.52, 2.1, 12).rotateX(Math.PI / 2), mat(BARK), 0, 0.62, 0);
    for (const s of [-1, 1]) { // cut ends with growth rings
      part(g, cyl(0.5, 0.5, 0.04, 12).rotateX(Math.PI / 2), mat(PALE), 0, 0.62, s * 1.06);
      part(g, new THREE.TorusGeometry(0.33, 0.025, 5, 14), mat('#b98a55'), 0, 0.62, s * 1.09);
      part(g, new THREE.TorusGeometry(0.15, 0.025, 5, 12), mat('#b98a55'), 0, 0.62, s * 1.09);
    }
    part(g, ball(1, 12), mat(DARK), 0, 1.1, -0.1, 0.4, 0.1, 0.7); // hollow cockpit
    part(g, new THREE.TorusGeometry(0.42, 0.07, 6, 14).rotateX(Math.PI / 2), mat(BARK2), 0, 1.12, -0.1, 1, 1, 1.7); // rim
    for (const z of [-0.6, 0.55]) part(g, new THREE.TorusGeometry(0.535, 0.05, 6, 16), mat(BAND), 0, 0.62, z); // team bands
    rot(part(g, cyl(0.1, 0.12, 0.2, 7), mat(BARK2), 0.5, 0.95, 0.5), 0, 0, -1.0); // branch stump
    rot(part(g, ball(0.1, 6), mat('#6fc05a'), 0.62, 1.05, 0.5, 1.5, 0.4, 1), 0, 0, 0.5); // with a leaf
    part(g, box(0.5, 0.1, 0.2), mat(PALE), 0, 0.5, 1.15); // pale nose block
    for (const s of [-1, 1]) part(g, cyl(0.06, 0.06, 0.35, 6).rotateX(Math.PI / 2), mat('#9a8a78'), s * 0.3, 0.55, -1.15); // exhaust pipes
    flag(g, c, 0.38, 1.0, -0.85);
    wheels4(g, info, WHEEL.log, [[0.88, 0.8, 0.4, 0.4], [0.9, -0.8, 0.44, 0.44]], c);
    return { seat: [0, 0.78, -0.1], exhaust: [0, 0.55, -1.3], hl: [[0.0, 1.12, 0.65, 0.18, 0.05, 0.9]] };
  },

  // Ice Sled: a pale ice block with snowy trim and small icy rollers.
  sled(g, c, info) {
    const ICE = mix('#a9dcff', c.color, 0.88), ICE2 = lighten(ICE, 0.4), SNOW = '#ffffff';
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
    wheels4(g, info, WHEEL.sled, [[0.84, 0.8, 0.32, 0.28], [0.84, -0.8, 0.32, 0.28]], c);
    return { seat: [0, 0.8, -0.15], exhaust: [0, 0.55, -1.3], hl: [[-0.3, 0.9, 0.25, 0.08, 0.04, 0.8]] };
  },

  // Banana Boat: a curved banana hull with a brown stem, a dark tip and a cut-out cockpit.
  banana(g, c, info) {
    const Y = mix('#ffd83a', c.color, 0.78), YL = lighten(Y, 0.45), BR = '#7a5a2a', K = '#3a2a1a';
    const pts = [];
    for (let i = 0; i <= 8; i++) { const z = -1.25 + (i / 8) * 2.5; pts.push(new THREE.Vector3(0, 0.62 + 0.55 * (z / 1.25) ** 2, z)); }
    const curve = new THREE.CatmullRomCurve3(pts), TS = 14;
    const hull = new THREE.TubeGeometry(curve, TS, 0.4, 5, false); // 5 sides: a banana's ridges
    const pa = hull.attributes.position, mid = new THREE.Vector3();
    for (let i = 0; i <= TS; i++) { // taper both ends like a real banana
      const t = i / TS, k = Math.max(0.2, Math.sqrt(Math.sin(Math.PI * t)));
      curve.getPointAt(t, mid);
      for (let j = 0; j <= 5; j++) pa.setXYZ(i * 6 + j, mid.x + (pa.getX(i * 6 + j) - mid.x) * k, mid.y + (pa.getY(i * 6 + j) - mid.y) * k, mid.z + (pa.getZ(i * 6 + j) - mid.z) * k);
    }
    hull.computeVertexNormals();
    part(g, hull, mat(Y), 0, 0, 0, 1.5, 1, 1);
    part(g, box(0.07, 0.05, 1.8), mat(YL), 0, 1.03, 0); // light ridge along the top
    part(g, ball(1, 12), mat(K), 0, 1.0, -0.12, 0.5, 0.06, 0.75); // cockpit hole
    part(g, new THREE.TorusGeometry(0.5, 0.06, 6, 16).rotateX(Math.PI / 2), mat(c.color), 0, 1.0, -0.12, 1, 1, 1.55); // team rim
    part(g, ball(0.13, 6), mat(K), 0, 1.2, 1.28, 1.6, 1, 1.2); // dark banana tip at the nose
    part(g, ball(0.13, 6), mat(Y), 0, 1.2, -1.28, 1.6, 1, 1.2); // closed rear end
    rot(part(g, cyl(0.08, 0.12, 0.4, 6), mat(BR), 0, 1.45, -1.4), -0.7, 0, 0); // stem
    part(g, ball(0.1, 6), mat('#4a3a1c'), 0, 1.62, -1.55);
    for (const s of [-1, 1]) for (const z of [-0.3, 0.45]) part(g, ball(0.06, 5), mat('#b88a14'), s * 0.62, 0.8 + 0.5 * (z / 1.25) ** 2, z, 1, 1, 1.6); // freckles
    flag(g, c, 0.45, 1.0, -0.85);
    wheels4(g, info, WHEEL.banana, [[0.88, 0.85, 0.4, 0.34], [0.88, -0.85, 0.42, 0.36]], c);
    return { seat: [0, 0.72, -0.12], exhaust: [0, 0.95, -1.4], hl: [[0.38, 1.04, 0.4, 0.07, 0.05, 0.75]] };
  },

  // Coconut Cruiser: a round hairy brown shell, cut open to show white flesh.
  coconut(g, c, info) {
    const B = mix('#7a4a2a', c.color, 0.8), BD = darken(B, 0.3), W = '#fffaf0';
    const shell = (r) => new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 1.0, Math.PI - 1.0);
    part(g, shell(1), matD(B), 0, 0.62, 0, 0.74, 0.7, 1.2);
    part(g, shell(1), matD(W), 0, 0.62, 0, 0.7, 0.66, 1.15); // white flesh inside
    const ring = (z, k) => { // bands round the shell
      const f = Math.sqrt(1 - (z / 1.2) ** 2);
      part(g, new THREE.TorusGeometry(1, 0.04, 5, 16, Math.PI * 2 - 2.0).rotateZ(Math.PI / 2 + 1.0), mat(k), 0, 0.62, z, 0.74 * f + 0.02, 0.7 * f + 0.02, 1);
    };
    ring(-0.65, c.color); ring(0.6, c.color); ring(0, BD);
    part(g, new THREE.TorusGeometry(0.8, 0.06, 5, 16).rotateX(Math.PI / 2), mat(W), 0, 0.99, 0, 0.74 / 0.8 * 0.84, 1, 1.2 / 0.8 * 0.84); // cut rim
    for (const [x, y] of [[-0.14, 0.78], [0.14, 0.78], [0, 0.62]]) part(g, ball(0.075, 6), mat('#2e1a10'), x, y, 1.14 - (y < 0.7 ? 0.01 : 0), 1, 1, 0.5); // three "eyes"
    for (const s of [-1, 1]) for (const [z, y] of [[0.3, 0.3], [-0.4, 0.3], [0.9, 0.5]]) part(g, cone(0.09, 0.2, 4), mat(BD), s * 0.58, y + 0.15, z).rotation.z = -s * 1.2; // hairy tufts
    rot(part(g, cyl(0.04, 0.06, 0.55, 5), mat('#5a3a20'), 0, 1.15, -1.1), -0.5, 0, 0); // little palm sprout
    for (const [a, y] of [[-0.9, 1.4], [0, 1.5], [0.9, 1.4]]) rot(part(g, ball(0.18, 6), mat('#4fb84a'), Math.sin(a) * 0.22, y, -1.28, 1.4, 0.25, 0.7), 0, 0, -a * 0.6);
    part(g, ball(0.09, 6), mat('#ff5a4a'), 0.28, 0.72, -1.17); part(g, ball(0.09, 6), mat('#ff5a4a'), -0.28, 0.72, -1.17);
    flag(g, c, 0.45, 0.85, -0.7);
    wheels4(g, info, WHEEL.coconut, [[0.92, 0.82, 0.38, 0.34], [0.92, -0.82, 0.4, 0.36]], c);
    return { seat: [0, 0.58, -0.1], exhaust: [0, 0.62, -1.3], hl: [[-0.45, 1.0, 0.3, 0.08, 0.05, 0.7]] };
  },

  // Safari Jeep: boxy khaki body, windscreen, roll bar and a spare wheel on the back.
  jeep(g, c, info) {
    const KH = mix('#d8b968', c.color, 0.9), KD = darken(KH, 0.2), DK = '#4a3a22', GL = '#bfe6f5', CH = '#c9ced8';
    part(g, box(1.5, 0.35, 2.2), mat(KH), 0, 0.55, 0); // chassis
    part(g, box(1.3, 0.3, 0.85), mat(KH), 0, 0.88, 0.7); // hood
    part(g, box(0.4, 0.04, 0.8), mat(c.color), 0, 1.04, 0.7); // team stripe on the hood
    part(g, box(1.46, 0.08, 0.1), mat(DK), 0, 0.62, 1.12); // bumper
    part(g, box(1.46, 0.3, 0.1), mat(CH), 0, 0.5, 1.2);
    for (const s of [-1, 1]) {
      part(g, box(0.12, 0.4, 1.35), mat(KH), s * 0.69, 0.92, -0.25); // doors
      part(g, ball(0.13, 7), mat('#fff6c0'), s * 0.46, 0.92, 1.14, 1, 1, 0.6); // headlights
      part(g, ball(0.09, 6), mat('#ff5a4a'), s * 0.55, 0.78, -1.12, 1, 1, 0.6); // tail lights
    }
    part(g, box(1.4, 0.38, 0.14), mat(KH), 0, 0.92, -1.0); // rear panel
    part(g, box(0.62, 0.12, 0.5), mat('#8a5a35'), 0, 0.82, -0.3); // seat
    // windscreen
    for (const s of [-1, 1]) rot(part(g, box(0.07, 0.62, 0.07), mat(DK), s * 0.64, 1.28, 0.55), -0.3, 0, 0);
    rot(part(g, box(1.2, 0.5, 0.04), mat(GL), 0, 1.3, 0.55), -0.3, 0, 0);
    // roll bar
    for (const s of [-1, 1]) {
      part(g, cyl(0.055, 0.055, 1.7, 6), mat(c.color), s * 0.62, 1.75, -0.85);
    }
    part(g, cyl(0.055, 0.055, 1.3, 6).rotateZ(Math.PI / 2), mat(c.color), 0, 2.6, -0.85);
    // spare wheel
    part(g, cyl(0.42, 0.42, 0.24, 10).rotateX(Math.PI / 2), mat('#2a2a30'), 0, 1.02, -1.22);
    part(g, cyl(0.22, 0.22, 0.28, 10).rotateX(Math.PI / 2), mat(c.color), 0, 1.02, -1.22);
    for (const s of [-1, 1]) part(g, cyl(0.06, 0.06, 0.4, 6).rotateX(Math.PI / 2), mat('#9a8a78'), s * 0.5, 0.52, -1.28); // exhaust pipes
    wheels4(g, info, WHEEL.jeep, [[0.9, 0.8, 0.42, 0.36], [0.9, -0.8, 0.44, 0.38]], c);
    return { seat: [0, 0.74, -0.25], exhaust: [0, 0.52, -1.45], hl: [[-0.3, 1.06, 0.7, 0.1, 0.02, 0.5]] };
  },
  // Shell Racer: a domed tortoise shell, a ring of plates, a little head and tail.
  shell(g, c, info) {
    const S = mix('#8a6a38', c.color, 0.82), SL = lighten(S, 0.3), SD = darken(S, 0.3), SK = '#7fbf5a', SKD = '#5e9a44';
    const band = new THREE.SphereGeometry(1, 16, 5, 0, Math.PI * 2, 0.62, Math.PI / 2 - 0.62); // the dome, open on top for the driver
    part(g, band, matD(S), 0, 0.5, 0, 0.98, 0.82, 1.3);
    part(g, ball(1, 12), mat(SD), 0, 0.62, -0.05, 0.62, 0.3, 0.95); // dark inside
    const k = Math.sin(0.62); // the opening is this share of the dome's width
    part(g, new THREE.TorusGeometry(1, 0.07, 6, 18).rotateX(Math.PI / 2), mat(SL), 0, 0.5 + 0.82 * Math.cos(0.62), 0, 0.98 * k, 1, 1.3 * k); // rim
    // Plates: a ring of eight on the dome and a scalloped border low down, pale edges, dark seams between.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.PI / 8, th = 0.98, sx = Math.sin(th) * Math.cos(a), sz = Math.sin(th) * Math.sin(a);
      const m = part(g, ball(1, 6), mat(i % 2 ? SL : lighten(S, 0.16)), sx * 0.98 * 0.97, 0.5 + 0.82 * Math.cos(th) * 0.97, sz * 1.3 * 0.97, 0.34, 0.13, 0.34);
      m.rotation.y = -a; m.rotation.z = 0.0;
    }
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2, x = Math.cos(a) * 1.0, z = Math.sin(a) * 1.33;
      rot(part(g, ball(1, 6), mat(i % 2 ? c.color : SD), x, 0.52, z, 0.17, 0.12, 0.17), 0, -a, 0); // border scutes in team colour and dark
    }
    part(g, ball(0.28, 8), mat(SK), 0, 0.62, 1.38, 1, 0.9, 1.2); // head
    for (const s of [-1, 1]) { part(g, ball(0.05, 5), mat('#1c1c24'), s * 0.14, 0.7, 1.58); part(g, ball(0.09, 6), mat(SKD), s * 0.6, 0.5, 1.12, 1, 0.5, 1.5); } // eyes, front flippers
    part(g, cone(0.12, 0.35, 5).rotateX(-Math.PI / 2), mat(SKD), 0, 0.52, -1.5); // tail
    for (const s of [-1, 1]) part(g, cyl(0.06, 0.06, 0.35, 6).rotateX(Math.PI / 2), mat('#9a8a78'), s * 0.3, 0.55, -1.25);
    flag(g, c, 0.5, 0.95, -0.7);
    wheels4(g, info, WHEEL.shell, [[0.9, 0.8, 0.38, 0.34], [0.9, -0.8, 0.4, 0.36]], c);
    return { seat: [0, 0.62, -0.1], exhaust: [0, 0.6, -1.5], hl: [[0.3, 1.1, 0.4, 0.12, 0.04, 0.5]] };
  },

  // Seed Pod: a long green pod, split open along the top with seeds showing, a curled stem and a pointed tip.
  pod(g, c, info) {
    const P = mix('#7cc24a', c.color, 0.85), PL = lighten(P, 0.35), PD = darken(P, 0.25), SEED = '#f4e6b0', IN = '#d8e890';
    part(g, ball(1, 14), mat(P), 0, 0.64, 0, 0.8, 0.5, 1.45); // the hull
    part(g, ball(1, 12), mat(IN), 0, 1.02, -0.05, 0.5, 0.07, 0.95); // pale inside, seen through the split
    part(g, new THREE.TorusGeometry(1, 0.09, 6, 20).rotateX(Math.PI / 2), mat(PL), 0, 1.04, -0.05, 0.54, 1, 1.0); // the split's raised lips
    for (const z of [0.72, 0.5, -0.78, -0.58]) part(g, ball(0.1, 6), mat(SEED), (z > 0 ? 1 : -1) * 0.04 * (z % 0.2 > 0.1 ? 1 : -1), 1.08, z, 1, 0.9, 1.3); // seeds in the ends of the split
    for (const s of [-1, 1]) {
      rot(part(g, cyl(0.03, 0.03, 2.1, 5).rotateX(Math.PI / 2), mat(PD), s * 0.6, 0.84, 0), 0, 0, 0); // seam ridges along each side
      part(g, cyl(0.04, 0.04, 1.5, 5).rotateX(Math.PI / 2), mat(c.color), s * 0.76, 0.58, 0, 1, 1, 1); // team stripe low on the side
    }
    part(g, cone(0.3, 0.7, 7).rotateX(Math.PI / 2), mat(PD), 0, 0.72, 1.7); // pointed tip
    const stem = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.7, -1.3), new THREE.Vector3(0, 0.78, -1.62), new THREE.Vector3(0, 1.05, -1.8), new THREE.Vector3(0, 1.3, -1.7)]), 8, 0.07, 5, false);
    part(g, stem, mat('#6a8a3a'));
    part(g, ball(0.1, 6), mat('#6a8a3a'), 0, 1.33, -1.66);
    for (const s of [-1, 1]) part(g, cyl(0.06, 0.06, 0.3, 6).rotateX(Math.PI / 2), mat('#9a8a78'), s * 0.3, 0.5, -1.4);
    flag(g, c, 0.46, 0.95, -0.9, '#5a7a30');
    wheels4(g, info, WHEEL.pod, [[0.88, 0.85, 0.38, 0.34], [0.88, -0.85, 0.4, 0.36]], c);
    return { seat: [0, 0.72, -0.1], exhaust: [0, 0.6, -1.5], hl: [[0.4, 1.0, 0.3, 0.07, 0.03, 0.9]] };
  },

  // Drum Roller: a hand drum lying on its side, skins on both ends, laced trim, a cockpit cut in the top.
  drum(g, c, info) {
    const W = mix('#b5763a', c.color, 0.8), WD = darken(W, 0.25), SKIN = '#f6e6bc', ROPE = '#f2d68a', R = 0.66, HW = 0.62;
    part(g, cyl(R, R, HW * 2, 16).rotateZ(Math.PI / 2), mat(W), 0, 0.72, 0); // the shell, axis across the kart
    for (const s of [-1, 1]) {
      part(g, cyl(R * 0.92, R * 0.92, 0.05, 16).rotateZ(Math.PI / 2), mat(SKIN), s * (HW + 0.03), 0.72, 0); // skin
      part(g, new THREE.TorusGeometry(R, 0.07, 6, 18).rotateY(Math.PI / 2), mat(c.color), s * (HW + 0.02), 0.72, 0); // team hoop
      part(g, new THREE.TorusGeometry(R * 0.45, 0.03, 5, 14).rotateY(Math.PI / 2), mat(WD), s * (HW + 0.06), 0.72, 0); // painted ring on the skin
      part(g, ball(0.08, 6), mat(WD), s * (HW + 0.07), 0.72, 0);
    }
    // Lacing: zigzag cords between the two hoops, all the way round.
    const N = 12;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, b = ((i + 0.5) / N) * Math.PI * 2;
      for (const [a0, a1, sg] of [[a, b, 1], [b, a + (Math.PI * 2) / N, -1]]) {
        const y0 = 0.72 + Math.cos(a0) * (R + 0.02), z0 = Math.sin(a0) * (R + 0.02), y1 = 0.72 + Math.cos(a1) * (R + 0.02), z1 = Math.sin(a1) * (R + 0.02);
        const m = part(g, cyl(0.022, 0.022, 1, 4), mat(ROPE), 0, (y0 + y1) / 2, (z0 + z1) / 2);
        const dy = y1 - y0, dz = z1 - z0, dx = sg * HW * 1.7 / 1; // the cord runs hoop to hoop and back
        m.scale.y = Math.hypot(dx, dy, dz);
        m.lookAt(m.position.x + dx, m.position.y + dy, m.position.z + dz);
        m.rotateX(Math.PI / 2);
      }
    }
    part(g, ball(1, 10), mat('#3d2616'), 0, 1.36, -0.1, 0.42, 0.06, 0.62); // cockpit hole cut in the top
    part(g, new THREE.TorusGeometry(0.5, 0.07, 6, 14).rotateX(Math.PI / 2), mat(WD), 0, 1.37, -0.1, 0.85, 1, 1.2);
    for (const s of [-1, 1]) { part(g, cyl(0.03, 0.03, 0.5, 5), mat('#7a5a3a'), s * 0.3, 1.5, 0.62).rotation.x = 0.5; part(g, ball(0.09, 6), mat(ROPE), s * 0.3, 1.74, 0.72); } // two drumsticks stuck in the front
    part(g, box(0.3, 0.12, 0.2), mat(WD), 0, 0.5, 1.1); // nose block under the drum
    for (const s of [-1, 1]) part(g, cyl(0.06, 0.06, 0.35, 6).rotateX(Math.PI / 2), mat('#9a8a78'), s * 0.3, 0.55, -1.0);
    flag(g, c, 0.4, 1.2, -0.8);
    wheels4(g, info, WHEEL.drum, [[0.88, 0.8, 0.38, 0.34], [0.88, -0.8, 0.4, 0.36]], c);
    return { seat: [0, 0.82, -0.1], exhaust: [0, 0.6, -1.2], hl: [[0.45, 1.3, 0.55, 0.1, 0.04, 0.5]] };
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
  rot(part(d, new THREE.TorusGeometry(0.3, 0.085, 7, 16), mat(c.color), 0, 0.58, 0), Math.PI / 2, 0, 0).userData.keep = true; // stays with the body
  rot(part(d, box(0.26, 0.06, 0.7), mat(c.color), 0.14, 0.62, -0.5), -0.35, 0.15, 0);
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
const spot = (d, x, y, z, r = 0.05, col = '#3a2412') => part(d, ball(r, 5), mat(col), x, y, z, 1, 0.5, 1);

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
  // Giraffe: tall spotted neck, two knobbly ossicones, little ears, brown mane.
  giraffe(d, c) {
    const F = '#f6c84e', C = '#fff0c8', D = '#a8602a', M = '#7a4420';
    const GY = 1.3, GZ = 0.1; // head sits up on the neck
    torso(d, F, C);
    arms(d, F, D);
    rot(part(d, cyl(0.17, 0.22, 0.85, 9), mat(F), 0, 0.88, 0.0), 0.1, 0, 0); // neck
    for (let i = 0; i < 3; i++) part(d, box(0.07, 0.24, 0.1), mat(M), 0, 0.68 + i * 0.27, -0.2 + i * 0.03).rotation.x = 0.1; // mane down the back of the neck
    part(d, ball(0.3, 12), mat(F), 0, GY, GZ);
    part(d, ball(0.17, 8), mat(C), 0, GY - 0.1, GZ + 0.22, 1.1, 0.85, 1.1); // muzzle
    nose(d, D, GY - 0.08, GZ + 0.37, 0.05);
    smile(d, GY - 0.17, GZ + 0.3);
    eyes(d, GY + 0.08, 0.14, GZ + 0.2, 0.08);
    for (const s of [-1, 1]) {
      rot(part(d, cyl(0.04, 0.05, 0.3, 5), mat(F), s * 0.1, GY + 0.36, GZ - 0.04), 0, 0, -s * 0.12); // ossicones
      part(d, ball(0.075, 6), mat(M), s * 0.125, GY + 0.53, GZ - 0.04);
      rot(part(d, ball(0.08, 7), mat(F), s * 0.28, GY + 0.1, GZ - 0.1, 1.2, 0.6, 0.7), 0, 0, s * 0.3); // ears out to the sides
      part(d, ball(0.045, 6), mat('#f3b8c8'), s * 0.3, GY + 0.1, GZ - 0.08, 1, 0.5, 0.5);
    }
    for (const [a, y, r] of [[0.5, 0.62, 0.06], [-0.6, 0.8, 0.06], [2.7, 0.7, 0.065], [3.6, 0.95, 0.06]]) { // spots on the neck
      const nr = 0.22 - 0.05 * (y - 0.46) / 0.85;
      part(d, ball(r, 5), mat(D), Math.sin(a) * nr, y, (y - 0.88) * 0.1 + Math.cos(a) * nr, 1, 1, 0.6).rotation.y = a;
    }
    for (const s of [-1, 1]) { spot(d, s * 0.2, GY + 0.2, GZ - 0.1, 0.06, D); spot(d, s * 0.16, 0.4, -0.3, 0.08, D); }
    spot(d, 0, GY + 0.28, GZ - 0.12, 0.06, D);
    part(d, cyl(0.025, 0.03, 0.4, 5), mat(F), 0, 0.2, -0.36).rotation.x = -0.4; // tail
    part(d, ball(0.07, 6), mat(M), 0, 0.03, -0.44);
    scarf(d, c);
  },

  // Zebra: white with black stripes, a standing mane, pointed ears and a soft grey muzzle.
  zebra(d, c) {
    const F = '#f8f8fb', D = '#22222e', MZ = '#585868';
    torso(d, F);
    arms(d, F, D);
    const hoops = (cy, R, zs, sy) => { // stripes: half rings round the front-to-back axis
      for (const z of zs) {
        const f = Math.sqrt(Math.max(0.05, 1 - (z / R) ** 2));
        part(d, new THREE.TorusGeometry(R * f + 0.005, 0.026, 4, 14, Math.PI), mat(D), 0, cy, z, 1, sy, 1);
      }
    };
    hoops(0.3, 0.34, [-0.2, -0.05, 0.1, 0.25], 1.05);
    part(d, ball(0.38, 12), mat(F), 0, HY, 0);
    hoops(HY, 0.38, [-0.22, -0.08, 0.06], 1);
    part(d, ball(0.2, 8), mat(MZ), 0, HY - 0.13, 0.27, 1.05, 0.85, 1.1); // muzzle
    for (const s of [-1, 1]) part(d, ball(0.03, 5), mat(D), s * 0.07, HY - 0.08, 0.47, 1, 1, 0.6); // nostrils
    smile(d, HY - 0.22, 0.38);
    eyes(d, HY + 0.1, 0.17, 0.29, 0.085);
    for (const s of [-1, 1]) {
      rot(part(d, cone(0.1, 0.3, 5), mat(F), s * 0.2, HY + 0.43, -0.02), 0, 0, -s * 0.2); // ears
      rot(part(d, cone(0.06, 0.2, 4), mat('#f3b8c8'), s * 0.2, HY + 0.4, 0.04), 0, 0, -s * 0.2);
      part(d, box(0.035, 0.18, 0.03), mat(D), s * 0.19, HY - 0.0, 0.34).rotation.z = s * 0.15; // face stripes
    }
    for (let i = 0; i < 6; i++) part(d, box(0.075, 0.17, 0.12), mat(D), 0, HY + 0.37 - i * 0.14, -0.03 - i * 0.07).rotation.x = -0.5; // standing mane
    part(d, box(0.1, 0.16, 0.1), mat(D), 0, HY + 0.28, 0.3).rotation.x = 0.5; // forelock
    part(d, cyl(0.025, 0.03, 0.4, 5), mat(F), 0, 0.2, -0.36).rotation.x = -0.5; // tail
    part(d, ball(0.09, 6), mat(D), 0, 0.03, -0.46, 1, 1.4, 1);
    scarf(d, c);
  },

  // Lion cub: golden fur, a small tufty brown mane behind the face, round ears, tail tuft.
  lion(d, c) {
    const F = '#efb552', C = '#fff0cc', M = '#a8602a', MD = '#7a4420';
    torso(d, F, C);
    arms(d, F, C);
    part(d, ball(0.41, 10), mat(M), 0, HY - 0.02, -0.1, 1, 1, 0.95); // mane
    for (let i = 0; i < 9; i++) { // tufts round the mane, pointing outwards
      const a = (i / 9) * Math.PI * 2 + 0.2, x = Math.sin(a) * 0.43, y = HY - 0.02 + Math.cos(a) * 0.43;
      rot(part(d, cone(0.1, 0.24, 4), mat(i % 2 ? MD : M), x, y, -0.12), 0, 0, -a);
    }
    part(d, ball(0.37, 12), mat(F), 0, HY - 0.02, 0.06);
    part(d, ball(0.17, 8), mat(C), 0, HY - 0.14, 0.31, 1.2, 0.85, 1); // muzzle
    nose(d, '#7a3a3a', HY - 0.08, 0.46, 0.06);
    smile(d, HY - 0.19, 0.41);
    eyes(d, HY + 0.06, 0.15, 0.32, 0.085);
    rot(part(d, cone(0.07, 0.2, 4), mat(MD), 0, HY + 0.36, 0.22), 0.3, 0, 0); // forehead tuft
    for (const s of [-1, 1]) {
      part(d, ball(0.12, 8), mat(F), s * 0.28, HY + 0.3, 0.0, 1, 1, 0.7); // round ears
      part(d, ball(0.07, 6), mat('#f3b8a0'), s * 0.28, HY + 0.3, 0.05, 1, 1, 0.5);
      part(d, ball(0.075, 6), mat(C), s * 0.15, HY - 0.15, 0.36, 1, 0.8, 0.6); // whisker pads
    }
    for (let i = 0; i < 4; i++) part(d, ball(0.06 - i * 0.005, 6), mat(F), 0, 0.1 + i * 0.08, -0.4 - Math.sin(i * 0.7) * 0.22); // tail
    part(d, ball(0.13, 7), mat(MD), 0, 0.5, -0.66, 1, 1.3, 1); // tail tuft
    scarf(d, c);
  },

  // Hippo: soft grey-lilac, a huge rounded muzzle, tiny ears, nostrils and bulging eyes.
  hippo(d, c) {
    const F = '#9d96c0', FL = '#c0bad8', FD = '#7c76a2', P = '#f3b8c8';
    part(d, ball(0.38, 10), mat(F), 0, 0.3, 0, 1.12, 1.0, 1); // roomy tummy
    part(d, ball(0.32, 8), mat(FL), 0, 0.26, 0.1, 1, 1, 0.9);
    arms(d, F, FD);
    part(d, ball(0.4, 12), mat(F), 0, HY + 0.02, -0.02, 1.25, 0.95, 1);
    part(d, ball(0.34, 12), mat(FL), 0, HY - 0.1, 0.2, 1.2, 0.8, 0.95); // big muzzle
    for (const s of [-1, 1]) {
      part(d, ball(0.045, 6), mat(FD), s * 0.14, HY + 0.07, 0.48, 1.2, 0.8, 0.8); // nostrils
      part(d, ball(0.055, 6), mat(P), s * 0.3, HY - 0.08, 0.28, 1, 0.7, 0.5); // pink cheeks
      part(d, box(0.06, 0.06, 0.03), mat('#ffffff'), s * 0.12, HY - 0.25, 0.44); // two little teeth
      rot(part(d, ball(0.11, 7), mat(F), s * 0.28, HY + 0.38, -0.08, 1, 0.9, 0.7), 0, 0, -s * 0.3); // tiny ears
      part(d, ball(0.06, 6), mat(P), s * 0.28, HY + 0.38, -0.03, 1, 0.9, 0.5);
    }
    smile(d, HY - 0.2, 0.46);
    for (const s of [-1, 1]) part(d, ball(0.13, 7), mat(F), s * 0.23, HY + 0.33, 0.12); // eye bumps on top of the head
    eyes(d, HY + 0.28, 0.21, 0.22, 0.085);
    part(d, ball(0.07, 6), mat(FD), 0, 0.1, -0.42, 1, 1, 1.2); // stubby tail
    scarf(d, c);
  },
};

// Head shapes for the helmet and the head turn: centre height, forward offset, radius, width scale.
const HEAD = {
  giraffe: { y: 1.3, z: 0.1, r: 0.3 },
  lion: { y: HY - 0.02, z: 0.06, r: 0.37 },
  hippo: { y: HY + 0.02, z: -0.02, r: 0.4, sx: 1.25 },
  elephant: { y: HY, z: 0, r: 0.4 },
};
const NECK = [0, 0.62, 0.02]; // where the head turns, in driver coordinates
const HEAD_GROW = 0.3; // the head is this much bigger than the body
const DRIVER_SCALE = 1.2;

// A team-coloured racing cap over the top and back of the head: the racer reads from behind by it.
function helmet(d, c, id) {
  const h = HEAD[id] ?? { y: HY, z: 0, r: 0.38 }, sx = h.sx ?? 1;
  const cap = new THREE.SphereGeometry(h.r * 1.08, 14, 5, (5 * Math.PI) / 6, (4 * Math.PI) / 3, 0, 1.1);
  part(d, cap, matD(c.color), 0, h.y, h.z, sx, 0.98, 1);
  const top = new THREE.SphereGeometry(h.r * 1.1, 10, 2, (7 * Math.PI) / 6, Math.PI, 0.05, 0.4); // lighter patch on top: the painted shine
  part(d, top, matD(lighten(c.color, 0.5)), 0, h.y + 0.003, h.z - 0.02, sx, 0.98, 1);
  part(d, ball(0.06, 6), mat(c.accent), 0, h.y + h.r * 1.1, h.z - 0.05, 1.4, 0.8, 1.4); // cap button
}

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
  helmet(d, racer, racerId);
  rot(part(d, new THREE.TorusGeometry(0.16, 0.03, 6, 14), mat('#e9ecff'), 0, 0.42, 0.48), 1.0, 0, 0); // steering wheel
  d.scale.setScalar(DRIVER_SCALE); // toy proportions: big friendly driver
  return d;
}
// A part belongs to the head (and turns with it) when it sits above the shoulders, apart from the
// tail and the scarf at the back, and the end of a trunk at the front.
const isHeadPart = (m) => {
  if (m.userData.keep) return false;
  const p = m.position;
  if (p.z < -0.25 && p.y < 0.8) return false;
  return p.y >= 0.46 || (p.z > 0.6 && p.y > 0.25);
};

// ---------------------------------------------------------------- bake
// The code above authors many small meshes. Before a kart is used, every part that moves as one
// rigid piece is merged into a single BufferGeometry with per-vertex colours, and drawn with one
// shared vertex-colour material. Result: body = 1 draw call, head = 1, each pair of wheels = 1, flame = 1.
// Glossy toy look, cheaply: smooth normals, a lighter top and darker underside baked into the vertex
// colours, a painted highlight on the body, and a soft specular from the key light.
const bodyMat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 55, specular: new THREE.Color('#5a5a66') });
const flameMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, blending: THREE.AdditiveBlending, depthWrite: false });

// entries: meshes whose transform is taken relative to `rel` (an Object3D with an up-to-date matrixWorld).
// `opts.deform(v)` may move each merged vertex (the bigger head); `opts.shade` turns on the toy shading.
function mergeMeshes(meshes, rel, opts = {}) {
  const inv = new THREE.Matrix4().copy(rel.matrixWorld).invert();
  const m4 = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  const pos = [], nor = [], col = [];
  for (const mesh of meshes) {
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry;
    const p = g.attributes.position, n = g.attributes.normal;
    if (!p || !n) throw new Error('models: geometry needs position and normal');
    m4.multiplyMatrices(inv, mesh.matrixWorld);
    nm.getNormalMatrix(m4);
    const c = mesh.material.color, dbl = mesh.material.side === THREE.DoubleSide;
    const P = [], N = [], C = [];
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m4);
      if (opts.deform) opts.deform(v);
      P.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize(); N.push(v.x, v.y, v.z);
      const rgb = opts.shade === false ? [c.r, c.g, c.b] : shadeRgb([c.r, c.g, c.b], v.y);
      C.push(rgb[0], rgb[1], rgb[2]);
    }
    for (let i = 0; i < P.length; i += 3) (pos.push(P[i], P[i + 1], P[i + 2]), nor.push(N[i], N[i + 1], N[i + 2]), col.push(C[i], C[i + 1], C[i + 2]));
    if (dbl) { // two-sided shell: add a reversed copy, so it still shows from behind with back-face culling on
      for (let t = 0; t < p.count; t += 3) for (const k of [0, 2, 1]) {
        const i = (t + k) * 3;
        pos.push(P[i], P[i + 1], P[i + 2]); nor.push(-N[i], -N[i + 1], -N[i + 2]); col.push(C[i], C[i + 1], C[i + 2]);
      }
    }
    if (g !== mesh.geometry) g.dispose();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.dispose = () => {}; // shared between karts: renderer and preview dispose geometries per kart, so make that harmless
  return geo;
}
const meshesUnder = (o, skip = new Set()) => {
  const out = [];
  (function walk(n) { if (skip.has(n)) return; if (n.isMesh) out.push(n); n.children.forEach(walk); })(o);
  return out;
};

// Chunky extras every kart gets: rounded bumpers and a painted shine mark.
function finishBody(g, c, info, ret) {
  const team = c.color;
  if (ret.bump !== false) {
    const zf = ret.bumpZ ?? [1.3, -1.3];
    const bar = (z, col, hw) => part(g, new THREE.CapsuleGeometry(0.1, hw * 2, 4, 8).rotateZ(Math.PI / 2), mat(col), 0, 0.5, z);
    bar(zf[0], lighten(team, 0.28), 0.62);
    bar(zf[1], darken(team, 0.05), 0.6);
  }
  for (const [x, y, z, sx, sy, sz] of ret.hl ?? []) { // painted highlight: a pale streak on each side of the top
    for (const s of x === 0 ? [1] : [-1, 1]) part(g, ball(1, 8), mat('#ffffff'), s * x, y, z, sx, sy, sz);
  }
}

// Exhaust flame: a hot orange outer cone, a yellow middle and a white-hot core, longer than a plain cone.
function flameGeometry() {
  const fl = new THREE.Group();
  const cone3 = (r, h, col, z0) => part(fl, cone(r, h, 10).rotateX(-Math.PI / 2).translate(0, 0, -h / 2 + z0), mat(col));
  const f1 = cone3(0.42, 2.3, '#ff4d1f', 0), f2 = cone3(0.3, 1.7, '#ffa21f', 0.02), f3 = cone3(0.18, 1.2, '#fff4b0', 0.04), f4 = cone3(0.09, 0.8, '#ffffff', 0.05);
  fl.updateMatrixWorld(true);
  return mergeMeshes([f1, f2, f3, f4], fl, { shade: false });
}

const templates = new Map(); // racer|kart -> baked geometry and layout
const teamColors = (racerId) => {
  const racer = RACERS.find((r) => r.id === racerId);
  return { color: racer?.color ?? '#9aa4c8', accent: racer?.accent ?? '#e6eaff' };
};
function bake(racerId, kartId) {
  const c = teamColors(racerId);
  const shape = KARTS.find((k) => k.id === kartId)?.shape;
  const body = BODIES[shape] ?? BODIES.leaf;
  const root = new THREE.Group(), spinner = new THREE.Group(), tilt = new THREE.Group();
  root.add(spinner);
  spinner.add(tilt);
  const info = { wheels: [], wheelSpec: [], spinner, tilt };
  const ret = body(tilt, c, info);
  const { seat, exhaust } = ret;
  finishBody(tilt, c, info, ret);
  const driver = buildDriver(racerId, c);
  driver.position.set(...seat);
  tilt.add(driver);
  const pivot = new THREE.Object3D(); // the neck: the head geometry is built around it
  pivot.position.set(...NECK);
  driver.add(pivot);
  const headMeshes = driver.children.filter((m) => m.isMesh && isHeadPart(m));
  root.updateMatrixWorld(true);

  // The left and right wheel of a pair turn together, so they share one pivot and one merged mesh:
  // two draw calls for the four wheels instead of four (it adds up in a field of eight).
  const pairs = new Map();
  for (const w of info.wheels) {
    const key = [w.pivot.position.y, w.pivot.position.z, w.r, w.steers].join(':');
    if (!pairs.has(key)) pairs.set(key, []);
    pairs.get(key).push(w);
  }
  const frame = new THREE.Object3D();
  const wheels = [...pairs.values()].map((ws) => {
    const { y, z } = ws[0].pivot.position;
    frame.matrixWorld.makeTranslation(0, y, z);
    return { x: 0, y, z, r: ws[0].r, steers: ws[0].steers, geo: mergeMeshes(ws.flatMap((w) => meshesUnder(w.roll)), frame, { shade: false }) };
  });
  const bodyGeo = mergeMeshes(meshesUnder(tilt, new Set([...info.wheels.map((w) => w.pivot), ...headMeshes])), tilt);
  // Head: built around the neck, with the big-head growth applied smoothly from the shoulders up.
  const headGeo = mergeMeshes(headMeshes, pivot, { deform: (v) => { const k = headScale(v.y + NECK[1], HEAD_GROW, 0.5, 0.95); v.multiplyScalar(k); } });

  const rear = info.wheelSpec.reduce((a, b) => (b[1] < a[1] ? b : a));
  return { seat, exhaust, bodyGeo, headGeo, wheels, flameGeo: flameGeometry(), rear: { x: rear[0], z: rear[1], r: rear[2] } };
}

// ---------------------------------------------------------------- public
// userData: wheels [{pivot, roll, r, steers}], spinner, tilt, flame (group, toggled and scaled by the
// renderer), outer (the flame's mesh), driver (the seat group), head (the neck pivot, turns into corners),
// exhaust and rear (where sparks and flames start), bodyTop.
// `lib` (from rich.js, the ?look=rich test) builds the kart from the Blender models instead, same userData.
function templateFor(racerId, kartId, lib) {
  const cache = lib ? lib.templates : templates, key = racerId + '|' + kartId;
  if (!cache.has(key)) cache.set(key, lib
    ? { ...lib.kartTemplate(racerId, kartId, { colors: teamColors(racerId), neck: NECK, driverScale: DRIVER_SCALE }), flameGeo: flameGeometry() }
    : bake(racerId, kartId));
  return cache.get(key);
}
export function buildKart(racerId, kartId, lib) {
  const t = templateFor(racerId, kartId, lib);
  const root = new THREE.Group(), spinner = new THREE.Group(), tilt = new THREE.Group();
  root.add(spinner);
  spinner.add(tilt);
  tilt.add(new THREE.Mesh(t.bodyGeo, bodyMat)); // body and the driver's torso, merged
  const driver = new THREE.Group();
  driver.position.set(...t.seat);
  driver.scale.setScalar(DRIVER_SCALE);
  tilt.add(driver);
  const head = new THREE.Group();
  head.position.set(...NECK);
  head.add(new THREE.Mesh(t.headGeo, bodyMat));
  driver.add(head);
  const wheels = t.wheels.map((w) => {
    const pivot = new THREE.Group(), roll = new THREE.Group();
    pivot.position.set(w.x, w.y, w.z);
    pivot.add(roll);
    roll.add(new THREE.Mesh(w.geo, bodyMat));
    tilt.add(pivot);
    return { pivot, roll, r: w.r, steers: w.steers };
  });

  // Exhaust flame, shown only while boosting (the renderer toggles and flickers it).
  const flame = new THREE.Group();
  const outer = new THREE.Mesh(t.flameGeo, flameMat);
  flame.add(outer);
  flame.position.set(...t.exhaust);
  flame.rotation.x = -0.3; // the flame lifts a little, so it shows over the road from the chase camera
  flame.visible = false;
  tilt.add(flame);
  root.userData = { wheels, spinner, tilt, flame, outer, driver, head, exhaust: t.exhaust, rear: t.rear, bodyTop: t.seat[1] + 1.2 };
  return root;
}
