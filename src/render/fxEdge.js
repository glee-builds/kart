// Speed looks that are not particles: streaks that rush past the edges of the screen, and the bright
// stripe a boosting kart lays on the road. Each is one draw call for the whole scene.
import * as THREE from 'three';
import * as tex from './textures.js';

// ------------------------------------------------------------ screen-edge streaks
// Drawn straight in screen space (the vertex shader writes clip coordinates), so they never depend on
// the camera. Thin tapered quads that rush outward from the middle and fade in the outer part only.
const EVERT = `
attribute vec4 aS; // x angle, y phase, z speed, w tint
attribute vec2 aQ; // x along (0 near the middle, 1 far), y across (-1 / 1)
uniform float uTime, uInt;
varying float vA; varying float vTint; varying float vAcross;
void main() {
  float prog = fract(aS.y + uTime * aS.z);
  float r0 = 0.52 + 0.78 * prog;
  float len = (0.22 + 0.4 * uInt) * (0.5 + prog);
  float r = r0 + aQ.x * len;
  vec2 dir = vec2(cos(aS.x), sin(aS.x));
  vec2 perp = vec2(-dir.y, dir.x);
  float w = 0.018 * (1.0 - aQ.x * 0.8) * (0.6 + 0.8 * uInt);
  vec2 ndc = dir * r + perp * aQ.y * w;
  gl_Position = vec4(ndc, 0.0, 1.0);
  float edge = smoothstep(0.62, 0.98, r);
  vA = edge * sin(3.14159 * clamp(prog, 0.0, 1.0)) * uInt * (0.35 + 0.65 * aQ.x);
  vTint = aS.w; vAcross = aQ.y;
}`;
const EFRAG = `
uniform vec3 uColor; varying float vA; varying float vTint; varying float vAcross;
void main() {
  float a = vA * (1.0 - 0.5 * abs(vAcross));
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(1.0), uColor, vTint * 0.8), min(1.0, a * 1.35));
}`;

export function makeEdgeStreaks(scene, N = 22) {
  const S = new Float32Array(N * 6 * 4), Q = new Float32Array(N * 6 * 2);
  for (let i = 0; i < N; i++) {
    // Even spread of angles, but leave the top middle clear (the sky) and keep the sides busy.
    const a = ((i + 0.5) / N) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.12;
    const phase = (i * 0.6180339) % 1, speed = 1.1 + ((i * 0.37) % 1) * 0.8, tint = i % 3 === 0 ? 1 : 0;
    const quad = [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]];
    for (let v = 0; v < 6; v++) {
      const o = (i * 6 + v) * 4;
      S[o] = a; S[o + 1] = phase; S[o + 2] = speed; S[o + 3] = tint;
      Q[(i * 6 + v) * 2] = quad[v][0]; Q[(i * 6 + v) * 2 + 1] = quad[v][1];
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6 * 3), 3));
  g.setAttribute('aS', new THREE.BufferAttribute(S, 4));
  g.setAttribute('aQ', new THREE.BufferAttribute(Q, 2));
  const mat = new THREE.ShaderMaterial({
    vertexShader: EVERT, fragmentShader: EFRAG, transparent: true, depthTest: false, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uInt: { value: 0 }, uColor: { value: new THREE.Color('#ffe9a0') } },
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.visible = false;
  scene.add(mesh);
  let cur = 0, share = 1;
  return {
    setTheme(day) { mat.uniforms.uColor.value.set(day ? '#ffd45a' : '#9fd0ff'); },
    setShare(f) { share = f; g.setDrawRange(0, Math.max(6, Math.round(N * f)) * 6); },
    // strength 0..1, eased here so the streaks fade in and out softly.
    update(strength, t, dt) {
      cur += (strength * share - cur) * Math.min(1, dt * (strength > cur ? 9 : 4));
      mesh.visible = cur > 0.02;
      mat.uniforms.uInt.value = cur;
      mat.uniforms.uTime.value = t;
    },
    get level() { return cur; },
    dispose() { scene.remove(mesh); g.dispose(); mat.dispose(); },
  };
}

// ------------------------------------------------------------ boost stripe on the road
// An instanced strip per boosting kart: bright at the kart, fading behind. Width eases in and out.
export function makeGroundMarks(scene, cap = 12) {
  const map = tex.canvasTexture(32, 128, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { // y 0 is the kart end; the strip narrows and fades to the tail
      const along = y / (h - 1), across = Math.abs((x + 0.5) / w * 2 - 1) / (1 - 0.55 * along);
      const a = Math.max(0, 1 - across ** 2) ** 1.5 * (1 - along) ** 1.2, o = (y * w + x) * 4;
      img.data.set([255, 255, 255, Math.round(255 * Math.min(1, a * 1.15))], o);
    }
    g.putImageData(img, 0, 0);
  });
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5); // starts at the kart, runs back along -z
  const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, fog: false });
  const mesh = new THREE.InstancedMesh(geo, mat, cap);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.renderOrder = 3;
  scene.add(mesh);
  const o = new THREE.Object3D(), col = new THREE.Color();
  let n = 0;
  return {
    setTheme(day) {
      mat.opacity = day ? 0.85 : 0.8;
      mat.needsUpdate = true;
    },
    begin() { n = 0; },
    // x,z position, yaw, width 0..1 (eased by the caller), length metres, colour
    add(x, z, yaw, width, length, color) {
      if (n >= cap || width < 0.02) return;
      o.position.set(x, 0.08, z);
      o.rotation.set(0, yaw, 0);
      o.scale.set(2.1 * width, 1, length);
      o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      mesh.setColorAt(n, col.set(color));
      n++;
    },
    end() {
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
    dispose() { scene.remove(mesh); mesh.dispose(); geo.dispose(); mat.dispose(); },
  };
}
