// The item box: a bright gift crate with a paw print on every side, a teal lid with a bow, rounded like a
// toy. It bobs and turns; when a kart takes it the lid pops off and the crate bursts into confetti.
// Two meshes (crate, lid) with vertex colours, plus the glow sprite added by effects.js.
import * as THREE from 'three';
import { shadeRgb } from './kartColor.js';

const ORANGE = '#ff9420', ORANGE_L = '#ffc04a', TEAL = '#12c4b4', TEAL_L = '#7af0e0', CREAM = '#fff4d6', PAW = '#7a3b12';

// A box whose corners are rounded: each vertex is pulled to the nearest point of a smaller inner box
// plus `rad` along the way out. Normals follow, so it is smooth-lit like a toy.
function roundedBox(w, h, d, rad, seg = 3) {
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg), p = g.attributes.position, n = g.attributes.normal;
  const hx = w / 2 - rad, hy = h / 2 - rad, hz = d / 2 - rad, v = new THREE.Vector3(), inner = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    inner.set(Math.max(-hx, Math.min(hx, v.x)), Math.max(-hy, Math.min(hy, v.y)), Math.max(-hz, Math.min(hz, v.z)));
    v.sub(inner);
    const l = v.length() || 1;
    n.setXYZ(i, v.x / l, v.y / l, v.z / l);
    p.setXYZ(i, inner.x + (v.x / l) * rad, inner.y + (v.y / l) * rad, inner.z + (v.z / l) * rad);
  }
  return g;
}

function bake(parts) { // [geometry, colour, matrix?] -> one geometry with vertex colours and toy shading
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [geo, color, m] of parts) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (m) g.applyMatrix4(m);
    c.set(color);
    const p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      const rgb = shadeRgb([c.r, c.g, c.b], n.getY(i));
      col.push(rgb[0], rgb[1], rgb[2]);
    }
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const M = (x = 0, y = 0, z = 0, sx = 1, sy = sx, sz = sx, ry = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
const ball = (r, a = 8, b = 6) => new THREE.SphereGeometry(r, a, b);

// A paw print standing on the +z face at depth `z`; turned to each side with ry.
function paw(ry, z, y) {
  const out = [];
  const place = (x, yy, zz, sx, sy, sz, geo) => {
    const m = new THREE.Matrix4().makeRotationY(ry).multiply(M(x, yy, zz, sx, sy, sz));
    out.push([geo, PAW, m]);
  };
  place(0, y - 0.1, z, 0.3, 0.25, 0.07, ball(1, 7, 4)); // pad
  for (const [x, dy] of [[-0.3, 0.08], [-0.11, 0.26], [0.11, 0.26], [0.3, 0.08]]) place(x, y + dy, z, 0.115, 0.14, 0.06, ball(1, 5, 3)); // toes
  return out;
}

let shared = null;
function assets() {
  if (shared) return shared;
  const crate = [[roundedBox(1.5, 1.2, 1.5, 0.28), ORANGE, M(0, -0.2, 0)], [roundedBox(1.56, 0.16, 1.56, 0.07), ORANGE_L, M(0, 0.32, 0)]];
  for (let i = 0; i < 4; i++) crate.push(...paw((i * Math.PI) / 2, 0.76, -0.2));
  const lid = [
    [roundedBox(1.68, 0.4, 1.68, 0.16), TEAL, M(0, 0.62, 0)],
    [roundedBox(0.4, 0.44, 1.72, 0.12), TEAL_L, M(0, 0.62, 0)], // ribbon across the lid
    [roundedBox(1.72, 0.44, 0.4, 0.12), TEAL_L, M(0, 0.62, 0)],
    [ball(0.3, 10, 7), TEAL_L, M(-0.34, 1.0, 0, 1.2, 0.8, 0.7, 0)], // the bow: two loops and a knot
    [ball(0.3, 10, 7), TEAL_L, M(0.34, 1.0, 0, 1.2, 0.8, 0.7, 0)],
    [ball(0.19, 8, 6), TEAL, M(0, 0.96, 0)],
  ];
  shared = {
    crateGeo: bake(crate), lidGeo: bake(lid),
    mat: new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: new THREE.Color('#665544'), emissive: new THREE.Color('#2a1400') }),
  };
  return shared;
}

// The crate group. `halo` is made by the caller (it needs the shared glow material).
export function makeCrate() {
  const a = assets(), g = new THREE.Group(), inner = new THREE.Group();
  const crate = new THREE.Mesh(a.crateGeo, a.mat), lid = new THREE.Mesh(a.lidGeo, a.mat);
  inner.add(crate, lid);
  g.add(inner);
  g.userData = { inner, crate, lid, sc: 0, vel: 0, pop: 0, was: false };
  return g;
}

