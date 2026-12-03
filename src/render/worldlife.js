// Trackside life: bunting, balloons (day) or paper lanterns (night), painted tyre or log stacks
// and arrow boards at sharp bends, a grandstand with a cheering crowd of animal spectators at the
// start. Everything is merged or instanced into a handful of draw calls and sits outside the fence,
// so it never touches the road or hides the next corner.
import * as THREE from 'three';
import { PHYS } from '../config.js';
import { pointAt } from '../sim/track.js';
import * as tex from './textures.js';
import { mergeParts, xf, pathDistance } from './scenery.js';

const wrap = (track, s) => ((s % track.length) + track.length) % track.length;

// Sharp bends: runs of curvature tighter than 75 m radius (same direction, gaps under 25 m joined),
// kept when at least 25 m long and tighter than 45 m somewhere. dir is +1 for a left bend, -1 for right.
export function findBends(track) {
  const raw = [];
  let cur = null;
  for (let i = 0; i < track.n; i++) {
    const k = track.curv[i], hot = Math.abs(k) > 1 / 75, d = Math.sign(k);
    if (cur && (!hot || d !== cur.dir)) (raw.push(cur), (cur = null));
    if (hot && !cur) cur = { s0: track.dist[i], s1: track.dist[i], dir: d, peak: 0, sp: track.dist[i] };
    if (cur) {
      cur.s1 = track.dist[i];
      if (Math.abs(k) > cur.peak) (cur.peak = Math.abs(k), (cur.sp = track.dist[i]));
    }
  }
  if (cur) raw.push(cur);
  const merged = [];
  for (const b of raw) {
    const last = merged[merged.length - 1];
    if (last && last.dir === b.dir && b.s0 - last.s1 < 25) {
      last.s1 = b.s1;
      if (b.peak > last.peak) (last.peak = b.peak, (last.sp = b.sp));
    } else merged.push({ ...b });
  }
  return merged.filter((b) => b.s1 - b.s0 >= 25 && b.peak > 1 / 45);
}

const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const lam = () => new THREE.MeshLambertMaterial({ vertexColors: true });
const basic = (o) => new THREE.MeshBasicMaterial(o);

export function buildTrackside(track, T, L) {
  const group = new THREE.Group(), rand = rng(91), L0 = track.length;
  const wallLat = track.half + PHYS.wallMargin, night = !L.day;
  const jungle = (track.def.scenery ?? []).some((h) => h.type === 'jungle');
  const bends = findBends(track);
  const inTunnel = (s, pad = 18) => (track.tunnels ?? []).some((u) => s > u.s0 - pad && s < u.s1 + pad);
  const clear = (p, s) => !inTunnel(s) && pathDistance(track, p.x, p.z) > 9;
  const cA = new THREE.Color(T.kerbA), cB = new THREE.Color(T.kerbB);
  const festive = ['#ff3b3b', '#ffd23f', '#2fa8ff', '#5be04a', '#ff5ad2', '#ff8a1f'];
  const anims = [], hold = [];
  const keep = (o) => (hold.push(o), o);

  // ----- bunting along the start straight and the outer side of every sharp bend
  const ranges = [{ a: -110, b: 110, side: 0 }];
  for (const b of bends) ranges.push({ a: b.s0 - 20, b: b.s1 + 6, side: -b.dir });
  const poles = [], flagPos = [], flagCol = [], lanterns = [], balloons = [];
  for (const r of ranges) for (const side of r.side ? [r.side] : [1, -1]) {
    const stepM = 20, list = [];
    for (let s = r.a; s <= r.b; s += stepM) {
      const sw = wrap(track, s), p = pointAt(track, sw, side * (wallLat + 1.5));
      list.push(clear(p, sw) ? { p, sw } : null);
    }
    list.forEach((q, i) => {
      if (!q) return;
      poles.push([q.p.x, q.p.z, q.p.h]);
      if (night) lanterns.push([q.p.x, 4.6, q.p.z]);
      else if (i % 3 === 1) balloons.push([q.p.x, q.p.z]);
      const nx = list[i + 1];
      if (!nx) return;
      const n = 8;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n, x = q.p.x + (nx.p.x - q.p.x) * t, z = q.p.z + (nx.p.z - q.p.z) * t, y = 5.6 - Math.sin(t * Math.PI) * 0.9;
        const c = new THREE.Color(festive[(i * 3 + k) % festive.length]), h = q.p.h, ax = Math.cos(h) * 0.34, az = -Math.sin(h) * 0.34;
        for (const v of [[x - ax, y, z - az], [x + ax, y, z + az], [x, y - 0.75, z]]) flagPos.push(...v), flagCol.push(c.r, c.g, c.b);
      }
    });
  }
  if (poles.length) {
    const pole = mergeParts([[new THREE.CylinderGeometry(0.1, 0.16, 5.9, 6), '#e9dcc0', xf(0, 2.95, 0)], [new THREE.SphereGeometry(0.22, 6, 5), '#ffd23f', xf(0, 6, 0)]]);
    const im = keep(new THREE.InstancedMesh(pole, lam(), poles.length)), o = new THREE.Object3D();
    poles.forEach((q, i) => { o.position.set(q[0], -0.05, q[1]); o.rotation.set(0, q[2], 0); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    group.add(im);
    // bunting strings are the pennant triangles plus a thin sag line, one mesh
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(flagPos, 3));
    fg.setAttribute('color', new THREE.Float32BufferAttribute(flagCol, 3));
    group.add(new THREE.Mesh(fg, basic({ vertexColors: true, side: THREE.DoubleSide })));
  }
  // paper lanterns (night): glowing, unlit, with additive halos
  if (lanterns.length) {
    const lg = new THREE.InstancedMesh(new THREE.SphereGeometry(0.42, 8, 6).scale(1, 1.2, 1), basic({ color: '#ffffff' }), lanterns.length), c = new THREE.Color(), o = new THREE.Object3D();
    const cols = ['#ff7a2a', '#ff4fd0', '#ffd23f', '#3fe0ff'], gp = [];
    lanterns.forEach((q, i) => { o.position.set(q[0], q[1], q[2]); o.updateMatrix(); lg.setMatrixAt(i, o.matrix); lg.setColorAt(i, c.set(cols[i % 4])); gp.push(...q); });
    keep(lg);
    group.add(lg);
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3));
    const hm = new THREE.PointsMaterial({ map: tex.glowTexture(), color: '#ff9a5a', size: 34, sizeAttenuation: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.8 });
    group.add(new THREE.Points(hg, hm));
    anims.push((t) => (hm.opacity = 0.7 + 0.12 * Math.sin(t * 3.1)));
  }
  // balloon clusters (day): three glossy balloons on strings
  if (balloons.length) {
    const parts = [], sph = new THREE.SphereGeometry(0.5, 9, 7).scale(1, 1.25, 1);
    [[0, 3.1, 0, 0], [0.55, 3.6, 0.2, 1], [-0.5, 3.4, -0.2, 2]].forEach(([x, y, z, i]) => {
      parts.push([sph, festive[(i * 2) % 6], xf(x, y + 2, z)], [new THREE.CylinderGeometry(0.015, 0.015, y + 1.2, 3), '#ffffff', xf(x * 0.5, (y + 1.2) / 2, z * 0.5)]);
      parts.push([new THREE.SphereGeometry(0.13, 5, 4), '#ffffff', xf(x - 0.15, y + 2.15 + 0.2, z + 0.2)]); // highlight dot
    });
    const im = keep(new THREE.InstancedMesh(mergeParts(parts), lam(), balloons.length)), o = new THREE.Object3D(), c = new THREE.Color();
    balloons.forEach((q, i) => { o.position.set(q[0], 0.1, q[1]); o.rotation.set(0, i * 2.1, 0); o.scale.setScalar(1.1); o.updateMatrix(); im.setMatrixAt(i, o.matrix); im.setColorAt(i, c.setHSL(0, 0, 1)); });
    group.add(im);
  }

  // ----- tyre (or log) stacks on the outside of each sharp bend, painted in the kerb colours
  const stacks = [];
  for (const b of bends) for (const f of [0.15, 0.5, 0.85]) {
    const s = wrap(track, b.s0 + (b.s1 - b.s0) * f), p = pointAt(track, s, -b.dir * (wallLat + 2.6));
    if (clear(p, s)) stacks.push([p.x, p.z, p.h, f]);
  }
  if (stacks.length) {
    const parts = [];
    if (jungle) {
      const log = (x, y, c) => [new THREE.CylinderGeometry(0.42, 0.42, 2.2, 8).rotateZ(Math.PI / 2), c, xf(x, y, 0)];
      parts.push(log(-0.5, 0.42, '#8a5a2a'), log(0.5, 0.42, '#7a4a1e'), log(0, 1.2, '#9a6a34'), [new THREE.CylinderGeometry(0.43, 0.43, 0.05, 8).rotateZ(Math.PI / 2), cA, xf(1.1, 0.42, 0)]);
    } else {
      const tyre = new THREE.TorusGeometry(0.62, 0.3, 7, 12).rotateX(Math.PI / 2);
      for (const [x, z, y, c] of [[-0.62, 0, 0.3, cA], [0.62, 0, 0.3, cB], [0, 0, 0.9, cA], [-0.62, 0, 1.5, cB], [0.62, 0, 1.5, cA]]) parts.push([tyre, c, xf(x * 0.9, y, z)]);
      parts.push([new THREE.CylinderGeometry(0.4, 0.4, 0.05, 8), '#15101c', xf(0, 0.3, 0)]);
    }
    const im = keep(new THREE.InstancedMesh(mergeParts(parts), lam(), stacks.length)), o = new THREE.Object3D();
    stacks.forEach((q, i) => { o.position.set(q[0], -0.05, q[1]); o.rotation.set(0, q[2], 0); o.scale.setScalar(1.35); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    group.add(im);
  }

  // ----- arrow boards at sharp bends: three on the outside, facing the oncoming road
  const bp = [], bu = [], postParts = [];
  for (const b of bends) for (const off of [-46, -26, -8]) {
    const s = wrap(track, b.s0 + off), p = pointAt(track, s, -b.dir * (wallLat + 3.2));
    if (!clear(p, s)) continue;
    const yaw = p.h + Math.PI, c = Math.cos(yaw), si = Math.sin(yaw), w = 1.7, y0 = 2.4, y1 = 5.4;
    const V = (u, y) => [p.x + c * u, y, p.z - si * u];
    const flip = b.dir < 0 ? 1 : 0;
    // PlaneGeometry faces +z; yaw rotates it so its front faces the oncoming kart
    const q = [V(-w, y0), V(w, y0), V(w, y1), V(-w, y1)];
    const uv = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [flip ? 1 - u : u, v]);
    for (const k of [0, 1, 2, 0, 2, 3]) (bp.push(...q[k]), bu.push(...uv[k]));
    postParts.push([new THREE.CylinderGeometry(0.13, 0.13, 3.6, 6), '#3a2a22', xf(p.x, 1.8, p.z)]);
  }
  if (bp.length) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bp, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(bu, 2));
    group.add(new THREE.Mesh(g, basic({ map: tex.bendBoardTexture(), side: THREE.DoubleSide })));
    group.add(new THREE.Mesh(mergeParts(postParts), lam()));
  }

  // ----- the start: a grandstand on each side and a cheering crowd of animal spectators
  const o = new THREE.Object3D();
  const stand = [], seats = [];
  for (const side of [1, -1]) {
    const s0 = side > 0 ? -4 : 6, len = 34, lat = side * (wallLat + 9);
    const c0 = pointAt(track, wrap(track, s0 + len / 2), lat), yaw = c0.h + (side > 0 ? -Math.PI / 2 : Math.PI / 2);
    // local frame: +z faces the road, +x runs along the road
    const M = new THREE.Matrix4().makeRotationY(yaw).setPosition(c0.x, 0, c0.z);
    const put = (g, col, m) => stand.push([g, col, m.clone().premultiply(M)]);
    for (let t = 0; t < 4; t++) {
      put(new THREE.BoxGeometry(len, 1.4 + t * 1.3, 2.2), t % 2 ? cA : cB, xf(0, (1.4 + t * 1.3) / 2, -3 + -t * 2.2));
      put(new THREE.BoxGeometry(len + 0.4, 0.22, 2.3), '#2a2030', xf(0, 1.4 + t * 1.3 + 0.03, -3 - t * 2.2));
      for (let i = 0; i < 8; i++) seats.push(M.clone().multiply(xf(-len / 2 + 1.6 + i * (len - 3.2) / 7 + (rand() - 0.5) * 0.5, 1.4 + t * 1.3 + 0.2, -3 - t * 2.2 + 0.4, 1, 1, 1, 0, 0, 0)));
    }
    // roof: slanted striped canopy on four posts
    for (const x of [-len / 2 + 0.6, len / 2 - 0.6]) for (const z of [-0.7, -9.5]) put(new THREE.CylinderGeometry(0.16, 0.16, 8.4, 6), '#e9dcc0', xf(x, 4.2, z));
    for (let i = 0; i < 12; i++) put(new THREE.BoxGeometry(len / 12, 0.2, 10.4), i % 2 ? cA : cB, xf(-len / 2 + (i + 0.5) * len / 12, 8.6, -5.1, 1, 1, 1, 0.1, 0, 0));
    // spectators on the ground in front of the stand, between it and the fence
    for (let i = 0; i < 7; i++) seats.push(M.clone().multiply(xf(-len / 2 + 2 + i * (len - 4) / 6 + (rand() - 0.5), 0, 5 + rand() * 1.5)));
  }
  const keepStand = group;
  keepStand.add(new THREE.Mesh(mergeParts(stand), lam()));
  // a spectator: round body, big head, ears, eyes, two raised arms; tinted per instance
  const sph = (r, w = 6, h = 4) => new THREE.SphereGeometry(r, w, h);
  const spec = mergeParts([
    [sph(0.5, 6, 4).scale(1, 1.15, 0.9), '#ffffff', xf(0, 0.6, 0)],
    [sph(0.46, 8, 6), '#ffffff', xf(0, 1.5, 0)],
    [sph(0.17, 4, 3), '#ffffff', xf(-0.38, 1.9, 0)], [sph(0.17, 4, 3), '#ffffff', xf(0.38, 1.9, 0)],
    [sph(0.2, 5, 3).scale(1.2, 0.8, 0.8), '#f0e2c0', xf(0, 1.4, 0.4)],
    [sph(0.07, 4, 3), '#15101c', xf(-0.17, 1.58, 0.4)], [sph(0.07, 4, 3), '#15101c', xf(0.17, 1.58, 0.4)],
    [sph(0.09, 4, 3), '#15101c', xf(0, 1.45, 0.58)],
    [new THREE.CylinderGeometry(0.1, 0.1, 0.7, 4), '#ffffff', xf(-0.55, 1.05, 0.1, 1, 1, 1, 0, 0, 0.5)], [new THREE.CylinderGeometry(0.1, 0.1, 0.7, 4), '#ffffff', xf(0.55, 1.05, 0.1, 1, 1, 1, 0, 0, -0.5)],
  ]);
  const crowd = keep(new THREE.InstancedMesh(spec, lam(), seats.length)), cc = new THREE.Color();
  const tints = ['#ffb347', '#f2d9a8', '#c9c9d4', '#ffffff', '#ffa0c8', '#ffe45a', '#a8e08a', '#9fd4ff'];
  const base = seats.map((m, i) => (crowd.setColorAt(i, cc.set(tints[(i * 5 + (i >> 2)) % tints.length])), m));
  const ph = base.map(() => rand() * 6.28), tmp = new THREE.Matrix4(), up = new THREE.Matrix4(), ox = new THREE.Vector3();
  let frame = 0;
  const bounce = (time) => {
    if (frame++ % 2) return;
    base.forEach((m, i) => {
      ox.set(0, Math.max(0, Math.sin(time * 6.5 + ph[i])) * 0.22, 0);
      tmp.copy(m).multiply(up.makeTranslation(ox.x, ox.y, ox.z));
      crowd.setMatrixAt(i, tmp);
    });
    crowd.instanceMatrix.needsUpdate = true;
  };
  bounce(0);
  group.add(crowd);
  anims.push(bounce);

  return {
    group,
    update(time) { for (const f of anims) f(time); },
    dispose() {
      group.traverse((m) => {
        m.geometry?.dispose();
        if (m.isInstancedMesh) m.dispose();
        for (const mt of [].concat(m.material ?? [])) (mt.map?.dispose(), mt.dispose());
      });
    },
  };
}
