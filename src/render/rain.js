// Falling rain for the 'rain' sky: thin slanted streaks in a box that follows the camera.
// One LineSegments mesh; the fall is done in the vertex shader, so the cost is the draw only.
import * as THREE from 'three';

const COUNT = { high: 700, medium: 420, low: 200 }, W = 46, H = 26;

export function makeRain(scene) {
  const n = COUNT.high, seed = new Float32Array(n * 2 * 3), end = new Float32Array(n * 2), pos = new Float32Array(n * 2 * 3);
  let a = 12345;
  const rnd = () => ((a = (Math.imul(a, 1664525) + 1013904223) | 0) >>> 0) / 4294967296;
  for (let i = 0; i < n; i++) {
    const x = rnd(), y = rnd(), z = rnd();
    for (let v = 0; v < 2; v++) { seed.set([x, y, z], (i * 2 + v) * 3); end[i * 2 + v] = v; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); // unused; the shader places every vertex
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
  g.setAttribute('end', new THREE.BufferAttribute(end, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { cam: { value: new THREE.Vector3() }, time: { value: 0 }, color: { value: new THREE.Color('#dbe8f5') }, alpha: { value: 0.5 } },
    vertexShader: `
      attribute vec3 seed; attribute float end;
      uniform vec3 cam; uniform float time; varying float vA;
      void main() {
        vec2 xz = (fract(seed.xz - cam.xz / ${W.toFixed(1)} + 0.5) - 0.5) * ${W.toFixed(1)};
        float y = fract(seed.y - time * (${(28 / H).toFixed(3)} + seed.z * 0.25)) * ${H.toFixed(1)};
        vec3 p = vec3(cam.x + xz.x, y, cam.z + xz.y) + end * vec3(0.35, 1.5, 0.15);
        vA = 1.0 - end * 0.7;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec3 color; uniform float alpha; varying float vA; void main() { gl_FragColor = vec4(color, alpha * vA); }`,
  });
  const lines = new THREE.LineSegments(g, mat);
  lines.frustumCulled = false;
  lines.visible = false;
  lines.renderOrder = 5;
  scene.add(lines);
  let level = 'high', on = false;
  const show = () => { lines.visible = on; g.setDrawRange(0, COUNT[level] * 2); };
  return {
    // day: rain over a night track needs a brighter streak than over a day one.
    setOn(v, day = true) { on = !!v; mat.uniforms.color.value.set(day ? '#dbe8f5' : '#aab6e8'); show(); },
    setQuality(l) { level = COUNT[l] ? l : 'high'; show(); },
    update(camPos, time) { if (!on) return; mat.uniforms.cam.value.copy(camPos); mat.uniforms.time.value = time; },
    dispose() { scene.remove(lines); g.dispose(); mat.dispose(); },
  };
}
