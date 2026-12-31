// Streams: strips of flowing water along a lane (track.streams = [{ s0, s1, len, lane }]) that carry a
// kart along. See-through, with pale chevrons that run forward. All of a track's streams share one
// mesh, one material and one texture, so they cost a single draw call.
import * as THREE from 'three';
import { pointAt } from '../sim/track.js';
import * as tex from './textures.js';

const HALF_W = 3; // metres either side of the lane
const STEP = 2; // metres between cross-sections
const TILE = 6; // metres of road per chevron
const FADE = 4; // metres over which each end fades in and out
const SPEED = 1.6; // chevrons per second
const Y = 0.02; // above the road, below the painted pads and arrows

// One chevron tile: the water colour, two bright edges and a chevron pointing up the image,
// which is forward along the road.
function streamTexture(color) {
  return tex.canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.globalAlpha = 0.55;
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 0.7;
    g.fillStyle = '#ffffff';
    g.fillRect(3, 0, 6, h);
    g.fillRect(w - 9, 0, 6, h);
    g.globalAlpha = 0.8;
    g.beginPath();
    g.moveTo(22, 76);
    g.lineTo(w / 2, 36);
    g.lineTo(w - 22, 76);
    g.lineTo(w - 22, 100);
    g.lineTo(w / 2, 60);
    g.lineTo(22, 100);
    g.closePath();
    g.fill();
    g.globalAlpha = 1;
  }, { repeat: true });
}

export function buildStreams(track) {
  const list = track.streams ?? [], group = new THREE.Group();
  group.name = 'streams';
  const pos = [], uv = [], rgba = [], idx = [];
  for (const st of list) {
    const len = st.s1 - st.s0;
    if (!(len > 0)) continue;
    // The strip stops at the road's edges, so it never runs under a kerb.
    const mid = st.lane * track.half, right = Math.max(-track.half, mid - HALF_W), left = Math.min(track.half, mid + HALF_W);
    const n = Math.max(1, Math.ceil(len / STEP));
    for (let i = 0; i <= n; i++) {
      const d = (i / n) * len, a = Math.min(1, d / FADE, (len - d) / FADE), base = pos.length / 3;
      for (const [lat, u] of [[right, 0], [left, 1]]) {
        const p = pointAt(track, st.s0 + d, lat);
        pos.push(p.x, Y, p.z);
        uv.push(u, d / TILE);
        rgba.push(1, 1, 1, Math.max(0, a));
      }
      if (i < n) idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }
  let mesh = null, map = null;
  if (idx.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(rgba, 4));
    geo.setIndex(idx);
    map = streamTexture(track.def.theme.stream ?? '#4fc3f7');
    mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
    mesh.renderOrder = -1; // first of the see-through things, so shadows, pads and arrows lie on top
    group.add(mesh);
  }
  return {
    group,
    update(time) { if (map) map.offset.y = 1 - ((time * SPEED) % 1); },
    dispose() {
      if (mesh) (mesh.geometry.dispose(), mesh.material.dispose());
      map?.dispose();
    },
  };
}
