// One pool of shaped sparks for the whole scene: sparks, sparkles, leaves, confetti, soft dots.
// A single draw call. Each particle has a size in metres, a shape, a spin and a colour with fade.
// Shapes: 0 dot, 1 spark (thin diamond), 2 sparkle (four-point star), 3 confetti, 4 leaf.
import * as THREE from 'three';

export const SHAPE = { dot: 0, spark: 1, sparkle: 2, confetti: 3, leaf: 4 };

const VERT = `
attribute float aSize; attribute float aShape; attribute float aRot; attribute vec4 aColor;
uniform float uScale;
varying vec4 vColor; varying float vShape; varying float vRot;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(0.1, -mv.z), 1.0, 96.0);
  vColor = aColor; vShape = aShape; vRot = aRot;
}`;
const FRAG = `
varying vec4 vColor; varying float vShape; varying float vRot;
void main() {
  vec2 p = (gl_PointCoord - 0.5) * 2.0;
  float c = cos(vRot), s = sin(vRot);
  p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  float d;
  if (vShape < 0.5) d = length(p);
  else if (vShape < 1.5) d = abs(p.x) / 0.34 + abs(p.y) / 1.0;
  else if (vShape < 2.5) d = sqrt(abs(p.x)) + sqrt(abs(p.y));
  else if (vShape < 3.5) d = max(abs(p.x) / 0.62, abs(p.y) / 0.95);
  else d = max(abs(p.y), abs(p.x) / (0.62 * pow(max(1.0 - p.y * p.y, 0.001), 0.7)));
  float a = (1.0 - smoothstep(0.8, 1.0, d)) * vColor.a;
  if (a < 0.02) discard;
  float core = vShape < 2.5 ? 1.0 - smoothstep(0.0, 0.65, d) : (vShape > 3.5 ? 0.35 * (1.0 - smoothstep(0.0, 0.25, abs(p.x))) : 0.0);
  gl_FragColor = vec4(mix(vColor.rgb, vec3(1.0), core * 0.7), a);
}`;

export function makeParticles(scene, N = 320) {
  const pos = new Float32Array(N * 3), vel = new Float32Array(N * 3), col = new Float32Array(N * 4);
  const size = new Float32Array(N), shape = new Float32Array(N), rot = new Float32Array(N), spin = new Float32Array(N);
  const life = new Float32Array(N), span = new Float32Array(N), grav = new Float32Array(N), drag = new Float32Array(N), size0 = new Float32Array(N), grow = new Float32Array(N);
  const g = new THREE.BufferGeometry();
  const attr = (a, n) => new THREE.BufferAttribute(a, n).setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('position', attr(pos, 3));
  g.setAttribute('aColor', attr(col, 4));
  g.setAttribute('aSize', attr(size, 1));
  g.setAttribute('aShape', attr(shape, 1));
  g.setAttribute('aRot', attr(rot, 1));
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 600 } }, transparent: true, depthWrite: false, fog: false });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 7;
  pts.visible = false;
  scene.add(pts);
  const c = new THREE.Color();
  let next = 0, limit = N, live = 0;
  for (let i = 0; i < N; i++) pos[i * 3 + 1] = -50;

  return {
    // Pixels per metre at one metre from the camera: canvas height over twice the tangent of half the field of view.
    setView(pxHeight, fovDeg) { mat.uniforms.uScale.value = pxHeight / (2 * Math.tan((fovDeg * Math.PI) / 360)); },
    setShare(f) { limit = Math.max(24, Math.round(N * f)); next %= limit; for (let i = limit; i < N; i++) (life[i] = 0), (pos[i * 3 + 1] = -50); },
    // o: { x, y, z, vx, vy, vz, color, size, life, shape, alpha, gravity, drag, spin, grow }
    emit(o) {
      const i = next, p = i * 3;
      next = (next + 1) % limit;
      pos[p] = o.x; pos[p + 1] = o.y; pos[p + 2] = o.z;
      vel[p] = o.vx ?? 0; vel[p + 1] = o.vy ?? 0; vel[p + 2] = o.vz ?? 0;
      c.set(o.color ?? '#ffffff');
      col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b; col[i * 4 + 3] = o.alpha ?? 1;
      size[i] = size0[i] = o.size ?? 0.2;
      shape[i] = o.shape ?? 0;
      rot[i] = o.rot ?? Math.random() * 6.28;
      spin[i] = o.spin ?? 0;
      grav[i] = o.gravity ?? 6;
      drag[i] = o.drag ?? 1.2;
      grow[i] = o.grow ?? -0.6; // size change over the life: -0.6 shrinks to 40 %
      life[i] = span[i] = o.life ?? 0.4;
      live++;
    },
    update(dt) {
      if (!live) { pts.visible = false; return; }
      let any = 0;
      for (let i = 0; i < limit; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt;
        if (life[i] <= 0) { pos[i * 3 + 1] = -50; size[i] = 0; continue; }
        const k = life[i] / span[i], p = i * 3, damp = Math.exp(-drag[i] * dt);
        vel[p] *= damp; vel[p + 2] *= damp; vel[p + 1] = vel[p + 1] * damp - grav[i] * dt;
        pos[p] += vel[p] * dt; pos[p + 1] += vel[p + 1] * dt; pos[p + 2] += vel[p + 2] * dt;
        if (pos[p + 1] < 0.06) { pos[p + 1] = 0.06; vel[p + 1] = Math.abs(vel[p + 1]) * 0.25; vel[p] *= 0.6; vel[p + 2] *= 0.6; }
        rot[i] += spin[i] * dt;
        col[i * 4 + 3] = Math.min(1, k * 3); // quick fade only at the very end
        size[i] = size0[i] * (1 + grow[i] * (1 - k));
        any++;
      }
      live = any;
      pts.visible = any > 0;
      const a = g.attributes;
      a.position.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = a.aRot.needsUpdate = a.aShape.needsUpdate = true;
    },
    get live() { return live; },
    dispose() { scene.remove(pts); g.dispose(); mat.dispose(); },
  };
}

// A few marks that circle over a hit kart (stars and leaves), one slot group per kart, one draw call.
// The pool uses the same shader as the particles so the shapes match.
export function makeMarks(scene, kartsMax = 8, per = 4) {
  const n = kartsMax * per;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 4), size = new Float32Array(n), shape = new Float32Array(n), rot = new Float32Array(n);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 4));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aShape', new THREE.BufferAttribute(shape, 1));
  g.setAttribute('aRot', new THREE.BufferAttribute(rot, 1));
  const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uScale: { value: 600 } }, transparent: true, depthWrite: false, depthTest: false, fog: false });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 9;
  pts.visible = false;
  scene.add(pts);
  const c = new THREE.Color(), cols = ['#ffd23f', '#6fdc4e', '#fff1a0', '#3fc24a'];
  let used = 0;
  return {
    setView(pxHeight, fovDeg) { mat.uniforms.uScale.value = pxHeight / (2 * Math.tan((fovDeg * Math.PI) / 360)); },
    begin() { used = 0; },
    // x, y, z centre; marks: list of {x,y,z} offsets already worked out; t clock for spin; fade 0..1
    add(cx, cy, cz, list, t, fade) {
      for (let j = 0; j < list.length && used < n; j++, used++) {
        const o = list[j], i = used;
        pos[i * 3] = cx + o.x; pos[i * 3 + 1] = cy + o.y; pos[i * 3 + 2] = cz + o.z;
        c.set(cols[j % cols.length]);
        col[i * 4] = c.r; col[i * 4 + 1] = c.g; col[i * 4 + 2] = c.b; col[i * 4 + 3] = fade;
        size[i] = j % 2 ? 0.5 : 0.62;
        shape[i] = j % 2 ? SHAPE.leaf : SHAPE.sparkle;
        rot[i] = t * (j % 2 ? 2.2 : 3) + j;
      }
    },
    end() {
      pts.visible = used > 0;
      g.setDrawRange(0, used);
      const a = g.attributes;
      a.position.needsUpdate = a.aColor.needsUpdate = a.aSize.needsUpdate = a.aRot.needsUpdate = a.aShape.needsUpdate = true;
    },
    dispose() { scene.remove(pts); g.dispose(); mat.dispose(); },
  };
}
