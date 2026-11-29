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
  m.userData.age = 0;
  return m;
}
