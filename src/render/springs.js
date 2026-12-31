// Springs: round bouncy pads on the road (track.springs = [{ s, lane, x, z, h }]). A pale rim, a
// domed top in the track's colour and a white ring and star, so a pad is not told by colour alone.
// Every pad of a track shares two instanced meshes: the rims, which stay still, and the tops, which
// pulse gently and squash when a kart takes off from them.
import * as THREE from 'three';
import { mergeParts, xf } from './scenery.js';

const RIM_R = 2.6, TOP_R = 2.1; // metres: the pad is a little over 5 m across
const RIM_H = 0.16, DOME_H = 0.22;
const NEAR = 8; // metres: a take-off this close to a pad's centre came from that pad
const SQUASH = 1.2; // seconds the wobble after a take-off lasts

// A flat five-pointed star, lying on the ground.
function starGeo(outer, inner) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? inner : outer;
    s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
}

export function buildSprings(track) {
  const list = track.springs ?? [], group = new THREE.Group();
  group.name = 'springs';
  const hit = list.map(() => -1e9);
  let rim = null, top = null, now = 0;
  const o = new THREE.Object3D();
  const place = (mesh, i, y, sxz, sy) => {
    o.position.set(list[i].x, y, list[i].z);
    o.rotation.set(0, list[i].h, 0);
    o.scale.set(sxz, sy, sxz);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  };
  if (list.length) {
    const col = new THREE.Color(track.def.theme.spring ?? '#ff6b6b'), side = col.clone().multiplyScalar(0.65);
    const cyl = (a, b, h, open = false) => new THREE.CylinderGeometry(a, b, h, 24, 1, open);
    const rimGeo = mergeParts([
      [cyl(RIM_R - 0.15, RIM_R, RIM_H), '#fff1d6', xf(0, RIM_H / 2, 0)],
      [new THREE.TorusGeometry(TOP_R + 0.08, 0.09, 6, 28).rotateX(Math.PI / 2), '#8a6a5a', xf(0, RIM_H, 0)],
    ]);
    // The top's own origin sits on the rim, so squashing it keeps it seated.
    const dome = new THREE.SphereGeometry(TOP_R, 24, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, DOME_H / TOP_R, 1);
    const ring = new THREE.RingGeometry(1.35, 1.65, 28).rotateX(-Math.PI / 2);
    const topGeo = mergeParts([
      [cyl(TOP_R, TOP_R, 0.12, true), side, xf(0, 0.06, 0)],
      [dome, col, xf(0, 0.12, 0)],
      [ring, '#ffffff', xf(0, 0.12 + DOME_H * 0.8, 0)], // just clear of the dome at this radius
      [starGeo(1.05, 0.46), '#ffffff', xf(0, 0.14 + DOME_H, 0)],
    ]);
    rim = new THREE.InstancedMesh(rimGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), list.length);
    top = new THREE.InstancedMesh(topGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), list.length);
    for (let i = 0; i < list.length; i++) (place(rim, i, 0, 1, 1), place(top, i, RIM_H, 1, 1));
    rim.frustumCulled = top.frustumCulled = false; // the pads are spread round the lap
    group.add(rim, top);
  }
  return {
    group,
    // A kart just left the ground at (x, z): squash the pad it was on, if any.
    bounce(x, z) {
      for (let i = 0; i < list.length; i++) if (Math.hypot(list[i].x - x, list[i].z - z) < NEAR) hit[i] = now;
    },
    update(time) {
      now = time;
      if (!top) return;
      for (let i = 0; i < list.length; i++) {
        const t = time - hit[i], idle = 0.5 + 0.5 * Math.sin(time * 3.2 + i * 1.3);
        const wob = t >= 0 && t < SQUASH ? Math.exp(-t * 4) * Math.cos(t * 17) : 0; // down first, then up and settling
        place(top, i, RIM_H, 1 + 0.025 * idle + 0.1 * wob, Math.max(0.2, 1 + 0.18 * idle - 0.75 * wob));
      }
      top.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const m of [rim, top]) if (m) (m.geometry.dispose(), m.material.dispose(), m.dispose());
    },
  };
}
