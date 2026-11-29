// Sky, moon, stars and the distant city. Everything is merged into a few meshes.
// Scenery types the track asks for that we do not know are ignored.
import * as THREE from 'three';
import * as tex from './textures.js';

const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0; // mulberry32: same city every time
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// Collects boxes into one geometry. `walls` get window UVs, roofs a dark texel.
class BoxBatch {
  constructor() { this.pos = []; this.col = []; this.uv = []; this.idx = []; }
  add(cx, cz, w, d, y0, y1, c, uvMeters = true, roof = true) {
    const hw = w / 2, hd = d / 2, h = y1 - y0, base = this.pos.length / 3;
    const faces = [ // 4 walls (+z, -z, +x, -x) then the roof
      [[-hw, y0, hd], [hw, y0, hd], [hw, y1, hd], [-hw, y1, hd], w],
      [[hw, y0, -hd], [-hw, y0, -hd], [-hw, y1, -hd], [hw, y1, -hd], w],
      [[hw, y0, hd], [hw, y0, -hd], [hw, y1, -hd], [hw, y1, hd], d],
      [[-hw, y0, -hd], [-hw, y0, hd], [-hw, y1, hd], [-hw, y1, -hd], d],
      [[-hw, y1, hd], [hw, y1, hd], [hw, y1, -hd], [-hw, y1, -hd], 0],
    ];
    faces.forEach(([a, b, cc, e, span], f) => {
      const k = this.pos.length / 3;
      for (const p of [a, b, cc, e]) this.pos.push(cx + p[0], p[1], cz + p[2]), this.col.push(c.r, c.g, c.b);
      if (!f || f < 4) {
        const us = uvMeters ? span / 12 : 1, vs = uvMeters ? h / 12 : 1;
        this.uv.push(0, 0, us, 0, us, vs, 0, vs);
      } else this.uv.push(0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01, 0.01);
      if (f < 4 || roof) this.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    });
    return base;
  }
  mesh(material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setIndex(this.idx);
    return new THREE.Mesh(g, material);
  }
}

function skyDome(T) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(T.skyTop) }, bottom: { value: new THREE.Color(T.skyBottom) }, glow: { value: new THREE.Color(T.glow) } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, bottom, glow; varying vec3 d;
      void main(){
        float h = max(d.y, 0.0);
        vec3 c = mix(bottom, top, pow(h, 0.5));
        c += glow * 0.22 * exp(-abs(d.y) * 9.0);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1000, 24, 12), mat);
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

function stars(rand) {
  const n = 450, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2, y = Math.pow(rand(), 0.7) * 0.95 + 0.04, r = Math.sqrt(1 - y * y), b = 0.4 + rand() * 0.6;
    pos.set([Math.cos(a) * r * 950, y * 950, Math.sin(a) * r * 950], i * 3);
    col.set([b, b, Math.min(1, b + 0.15)], i * 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: 2.4, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
  p.frustumCulled = false;
  return p;
}

export function buildScenery(track) {
  const T = track.def.theme, hints = track.def.scenery ?? [];
  const rand = rng(7);
  const group = new THREE.Group(), sky = new THREE.Group();
  const fogColor = new THREE.Color(T.skyBottom).lerp(new THREE.Color(T.skyTop), 0.15);

  sky.add(skyDome(T), stars(rand));
  if (hints.some((h) => h.type === 'moon')) {
    const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.moonTexture(), fog: false, depthWrite: false }));
    moon.position.set(-420, 330, 760).normalize().multiplyScalar(900);
    moon.scale.setScalar(330);
    sky.add(moon);
  }
  group.add(sky);

  // Far ground, so gaps between buildings are never empty.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(T.skyTop).multiplyScalar(0.5) }));
  floor.position.y = -70;
  group.add(floor);

  let blink = null;
  const city = hints.find((h) => h.type === 'city');
  if (city) {
    const density = city.density ?? 1;
    const walls = new BoxBatch(), neon = new BoxBatch(), tips = [];
    const near = [];
    for (let i = 0; i < track.n; i += 3) near.push(track.px[i], track.pz[i]);
    let cx = 0, cz = 0;
    for (let i = 0; i < near.length; i += 2) (cx += near[i]), (cz += near[i + 1]);
    cx /= near.length / 2;
    cz /= near.length / 2;
    const tints = ['#a9b8ff', '#ffffff', '#ffc2ea', '#a6f3ff', '#c9b0ff'].map((c) => new THREE.Color(c));
    const accents = [T.glow, T.kerbA, '#ffd23a', '#7cff9b'].map((c) => new THREE.Color(c));
    const CELL = 34, R = 540;
    for (let gx = -R; gx < R; gx += CELL) for (let gz = -R; gz < R; gz += CELL) {
      if (rand() > 0.82 * density) continue;
      const x = cx + gx + (rand() - 0.5) * 8, z = cz + gz + (rand() - 0.5) * 8;
      let d2 = Infinity;
      for (let i = 0; i < near.length; i += 2) d2 = Math.min(d2, (x - near[i]) ** 2 + (z - near[i + 1]) ** 2);
      const d = Math.sqrt(d2);
      if (d < 30) continue;
      const w = 12 + rand() * 14, dp = 12 + rand() * 14, r = rand();
      // Close buildings stay below the deck; far ones tower for a skyline.
      const top = d < 90 ? -3 - r * 12 : -3 + r * r * Math.min(120, (d - 60) * 0.3);
      const c = tints[(rand() * tints.length) | 0].clone().multiplyScalar(0.7 + rand() * 0.5);
      walls.add(x, z, w, dp, -70, top, c);
      if (top > -8 && rand() < 0.5) neon.add(x, z, w + 0.6, dp + 0.6, top - 0.2, top + 0.45, accents[(rand() * accents.length) | 0], false, false);
      if (top > 28 && rand() < 0.7) tips.push(x, top + 6, z), neon.add(x, z, 0.5, 0.5, top, top + 6, new THREE.Color('#3a3f6a'), false);
    }
    const wm = new THREE.MeshBasicMaterial({ map: tex.windowTexture(), vertexColors: true });
    group.add(walls.mesh(wm), neon.mesh(new THREE.MeshBasicMaterial({ vertexColors: true })));
    if (tips.length) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(tips, 3));
      blink = new THREE.PointsMaterial({ color: '#ff3b4d', size: 6, sizeAttenuation: false, transparent: true, fog: false, map: tex.glowTexture(), depthWrite: false });
      group.add(new THREE.Points(g, blink));
    }
  }

  return {
    group, fogColor,
    update(camPos, time) {
      sky.position.copy(camPos);
      floor.position.x = camPos.x;
      floor.position.z = camPos.z;
      if (blink) blink.opacity = 0.55 + 0.45 * Math.sin(time * 3);
    },
    dispose() {
      group.traverse((m) => {
        m.geometry?.dispose();
        for (const mt of [].concat(m.material ?? [])) (mt.map?.dispose(), mt.dispose());
      });
    },
  };
}
